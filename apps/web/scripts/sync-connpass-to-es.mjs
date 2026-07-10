#!/usr/bin/env node
/**
 * POC15: connpass → ES discovery_events_snapshot 同期ジョブ。
 *
 * 30分周期での実行を想定（cron / 手動）。
 *  - connpass API v2 から今月・来月のイベントを全件取得
 *  - discovery_events_snapshot へ bulk upsert
 *  - discovery_sync_log に結果（成功/失敗・件数・所要時間）を記録
 *
 * 既存の poc/scripts/fetch_connpass.py（events/participant_history 用）とは別系統。
 * こちらは discovery 表示と /ops 鮮度表示に特化。
 *
 * 実行:
 *   node scripts/sync-connpass-to-es.mjs
 *
 * 環境変数:
 *   CONNPASS_API_KEY  : connpass API v2 キー（必須）
 *   ES_NODE           : ES エンドポイント（優先）
 *   ES_URL            : ES エンドポイント（後方互換）
 */
import { Client } from "@elastic/elasticsearch";

const CONNPASS_API_URL = "https://connpass.com/api/v2/events/";
const MONTHS_AHEAD = 2;
const PAGE_SIZE = 100;
const REQUEST_INTERVAL_MS = 1100;
const SNAPSHOT_INDEX =
  process.env.DISCOVERY_EVENTS_INDEX?.trim() || "discovery_events_snapshot";
const SYNC_LOG_INDEX =
  process.env.DISCOVERY_SYNC_LOG_INDEX?.trim() || "discovery_sync_log";

const ES_NODE =
  process.env.ES_NODE ??
  process.env.ES_URL ??
  "http://localhost:9200";
const ES_API_KEY = process.env.ES_API_KEY;

// snapshot mapping（lib/es/indices.ts と同一）
const EVENTS_SNAPSHOT_MAPPING = {
  properties: {
    event_id: { type: "keyword" },
    title: { type: "text", fields: { keyword: { type: "keyword" } } },
    url: { type: "keyword" },
    catch_copy: { type: "text" },
    description_plain: { type: "text" },
    organizer: { type: "keyword" },
    place: { type: "text", fields: { keyword: { type: "keyword" } } },
    address: { type: "text" },
    prefecture: { type: "keyword" },
    area: { type: "keyword" },
    started_at: { type: "date" },
    updated_at: { type: "date" },
    accepted: { type: "integer" },
    waiting: { type: "integer" },
    limit: { type: "integer" },
    lat: { type: "double" },
    lon: { type: "double" },
    tags_inferred: { type: "keyword" },
    snapshot_at: { type: "date" },
  },
};

const SYNC_LOG_MAPPING = {
  properties: {
    synced_at: { type: "date" },
    status: { type: "keyword" },
    event_count: { type: "integer" },
    duration_ms: { type: "integer" },
    error: { type: "text" },
  },
};

// ============================================================
// 正規化（lib/es/connpass-to-snapshot.ts と等価ロジック）
// ============================================================
const ONLINE_KEYWORDS = ["オンライン", "online", "zoom", "discord", "youtube", "meet", "teams"];
const PREFECTURE_NAME_TO_AREA = [
  ["東京都", "東京"], ["大阪府", "大阪"], ["京都府", "京都"],
  ["神奈川県", "神奈川"], ["千葉県", "千葉"], ["埼玉県", "埼玉"],
  ["愛知県", "愛知"], ["福岡県", "福岡"], ["北海道", "北海道"],
];

function stripHtml(value) {
  if (!value) return "";
  return value
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function inferTags(title) {
  const haystack = title.toLowerCase();
  const tags = new Set();
  if (haystack.includes("ai") || haystack.includes("llm")) tags.add("AI");
  if (haystack.includes("devops") || haystack.includes("sre") || haystack.includes("platform")) tags.add("DevOps");
  if (haystack.includes("cloud") || haystack.includes("kubernetes")) tags.add("Cloud");
  if (haystack.includes("hackathon")) tags.add("Hackathon");
  if (tags.size === 0) tags.add("Community");
  return [...tags];
}

function inferArea(place, address) {
  const joined = `${place ?? ""} ${address ?? ""}`;
  const normalized = joined.toLowerCase();
  if (ONLINE_KEYWORDS.some((k) => normalized.includes(k))) return "オンライン";
  for (const [needle, area] of PREFECTURE_NAME_TO_AREA) {
    if (joined.includes(needle)) return area;
  }
  return (place?.trim()) || (address?.trim()) || "未設定";
}

function connpassToSnapshot(raw, snapshotAt) {
  const eventId = raw.id;
  const title = raw.title?.trim();
  if (!eventId || !title) return null;
  const organizer = raw.group?.title?.trim() || raw.owner_nickname?.trim() || "connpass";
  const latNum = raw.lat ? Number(raw.lat) : null;
  const lonNum = raw.lon ? Number(raw.lon) : null;
  return {
    event_id: String(eventId),
    title,
    url: raw.url?.trim() || `https://connpass.com/event/${eventId}/`,
    catch_copy: stripHtml(raw.catch),
    description_plain: stripHtml(raw.description),
    organizer,
    place: raw.place?.trim() || null,
    address: raw.address?.trim() || null,
    area: inferArea(raw.place, raw.address),
    started_at: raw.started_at ?? null,
    updated_at: raw.updated_at ?? null,
    accepted: raw.accepted ?? 0,
    waiting: raw.waiting ?? 0,
    limit: raw.limit ?? 0,
    lat: latNum != null && Number.isFinite(latNum) ? latNum : null,
    lon: lonNum != null && Number.isFinite(lonNum) ? lonNum : null,
    tags_inferred: inferTags(title),
    snapshot_at: snapshotAt,
  };
}

// ============================================================
// connpass 取得
// ============================================================
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function monthListFromNow() {
  const now = new Date();
  const months = [];
  for (let i = 0; i < MONTHS_AHEAD; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const y = String(d.getFullYear());
    const m = String(d.getMonth() + 1).padStart(2, "0");
    months.push(`${y}${m}`);
  }
  return months;
}

async function fetchConnpassEvents(apiKey) {
  const months = monthListFromNow();
  const collected = [];
  const seen = new Set();

  for (const ym of months) {
    let start = 1;
    let resultsAvailable = Infinity;
    while (start <= resultsAvailable) {
      const params = new URLSearchParams({ ym, count: String(PAGE_SIZE), order: "2", start: String(start) });
      const res = await fetch(`${CONNPASS_API_URL}?${params.toString()}`, {
        headers: {
          Accept: "application/json",
          "User-Agent": "tech-event-royale-sync/0.1 (+https://connpass.com/about/api/v2/)",
          "X-API-Key": apiKey,
        },
        cache: "no-store",
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(`connpass API ${res.status}: ${detail.slice(0, 160)}`);
      }
      const payload = await res.json();
      const items = Array.isArray(payload.events) ? payload.events : [];
      resultsAvailable = payload.results_available ?? 0;
      for (const item of items) {
        const snap = connpassToSnapshot(item, new Date().toISOString());
        if (!snap || seen.has(snap.event_id)) continue;
        seen.add(snap.event_id);
        collected.push(snap);
      }
      const returned = payload.results_returned ?? items.length;
      if (returned <= 0 || items.length === 0) break;
      start += returned;
      if (start <= resultsAvailable) await sleep(REQUEST_INTERVAL_MS);
    }
    await sleep(REQUEST_INTERVAL_MS);
  }
  return collected;
}

// ============================================================
// ES 書込
// ============================================================
async function ensureIndex(client, name, mappings) {
  const exists = await client.indices.exists({ index: name });
  if (!exists) await client.indices.create({ index: name, mappings });
}

async function bulkUpsertSnapshots(client, docs) {
  if (docs.length === 0) return;
  const body = docs.flatMap((doc) => [
    { index: { _index: SNAPSHOT_INDEX, _id: doc.event_id } },
    doc,
  ]);
  const refresh = process.argv.includes("--no-refresh") ? false : "wait_for";
  await client.bulk({ refresh, operations: body });
}

async function recordSyncLog(client, entry) {
  await client.index({ index: SYNC_LOG_INDEX, document: entry, refresh: "wait_for" });
}

// ============================================================
// main
// ============================================================
async function main() {
  const apiKey = process.env.CONNPASS_API_KEY;
  if (!apiKey) {
    console.error("CONNPASS_API_KEY が未設定です。");
    process.exit(2);
  }

  const client = new Client({
    node: ES_NODE,
    ...(ES_API_KEY ? { auth: { apiKey: ES_API_KEY } } : {}),
  });
  await ensureIndex(client, SNAPSHOT_INDEX, EVENTS_SNAPSHOT_MAPPING);
  await ensureIndex(client, SYNC_LOG_INDEX, SYNC_LOG_MAPPING);

  const startedAt = Date.now();
  const snapshotAt = new Date(startedAt).toISOString();
  console.error(
    `[sync] 開始 ${snapshotAt} (ES=${ES_NODE}, snapshot=${SNAPSHOT_INDEX}, sync_log=${SYNC_LOG_INDEX})`,
  );

  try {
    const docs = await fetchConnpassEvents(apiKey);
    await bulkUpsertSnapshots(client, docs);
    const durationMs = Date.now() - startedAt;
    await recordSyncLog(client, {
      synced_at: snapshotAt,
      status: "success",
      event_count: docs.length,
      duration_ms: durationMs,
    });
    console.error(`[sync] 成功 events=${docs.length} duration=${durationMs}ms`);
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : String(err);
    await recordSyncLog(client, {
      synced_at: snapshotAt,
      status: "failure",
      event_count: 0,
      duration_ms: durationMs,
      error: message,
    });
    console.error(`[sync] 失敗 duration=${durationMs}ms: ${message}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
