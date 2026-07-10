import { getEsClient } from "./client";
import { ensureIndices, INDEX } from "./indices";
import type { DiscoveryEvent } from "@/lib/discovery/types";

/**
 * POC15: discovery_events_snapshot の読み書きヘルパ。
 *
 * snapshot ドキュメントは connpass 生イベントに近い shape（id/title/group/place 等）
 * を持ち、正規化フィールド（prefecture/area/tags_inferred）を併せ持つ。
 * これにより discovery-events route の既存 toDiscoveryEvent ロジックを
 * そのまま再利用できる。
 */

// connpass 生イベント + 正規化フィールドの合成 shape
export type SnapshotDoc = {
  event_id: string;
  title: string;
  url?: string;
  catch_copy?: string | null;
  description_plain?: string | null;
  organizer?: string | null;
  place?: string | null;
  address?: string | null;
  prefecture?: string | null;
  area?: string | null;
  started_at?: string | null;
  updated_at?: string | null;
  accepted?: number | null;
  waiting?: number | null;
  limit?: number | null;
  lat?: number | null;
  lon?: number | null;
  tags_inferred?: string[];
  snapshot_at?: string;
};

export type SyncLogDoc = {
  synced_at: string;
  status: "success" | "failure";
  event_count: number;
  duration_ms: number;
  error?: string;
};

/**
 * snapshot インデックスから全イベントを読み、DiscoveryEvent[] に変換する。
 * snapshot_at 降順ではなく started_at 等で整列させたい場合は呼び出し側で並び替える。
 *
 * ES が空（0件）の場合は空配列を返す（例外は投げない）。
 * 呼び出し側は空配列を connpass fallback のトリガにする。
 */
export async function readSnapshotEvents(
  indexName = INDEX.eventsSnapshot,
): Promise<DiscoveryEvent[]> {
  const client = getEsClient();
  const pageSize = 1000;
  const docs: SnapshotDoc[] = [];
  let searchAfter: Array<string | number> | undefined;

  while (true) {
    const result = await client.search<SnapshotDoc>({
      index: indexName,
      size: pageSize,
      sort: [
        { started_at: { order: "asc" } },
        { event_id: { order: "asc" } },
      ],
      search_after: searchAfter,
      query: { match_all: {} },
    });

    const hits = result.hits?.hits ?? [];
    docs.push(
      ...hits
        .map((hit) => hit._source)
        .filter((doc): doc is SnapshotDoc => Boolean(doc)),
    );

    if (hits.length < pageSize) {
      break;
    }

    const lastSort = hits[hits.length - 1]?.sort;
    if (!lastSort || lastSort.length === 0) {
      break;
    }
    searchAfter = lastSort as Array<string | number>;
  }

  return docs.map(snapshotToDiscoveryEvent);
}

/**
 * discovery_events_snapshot の最新1件の snapshot_at を返す。
 * /ops の「最終同期時刻」表示と、空判定に使う。
 */
export async function readLatestSnapshotAt(): Promise<{
  snapshotAt: number | null;
  count: number;
}> {
  return readLatestSnapshotAtForIndex(INDEX.eventsSnapshot);
}

export async function readLatestSnapshotAtForIndex(indexName: string): Promise<{
  snapshotAt: number | null;
  count: number;
}> {
  const client = getEsClient();
  const countResp = await client.count({ index: indexName });
  const count = typeof countResp.count === "number" ? countResp.count : 0;
  if (count === 0) return { snapshotAt: null, count: 0 };

  const result = await client.search<SnapshotDoc>({
    index: indexName,
    size: 1,
    sort: [{ snapshot_at: { order: "desc" } }],
    _source: ["snapshot_at"],
    query: { match_all: {} },
  });
  const at = result.hits?.hits?.[0]?._source?.snapshot_at;
  return {
    snapshotAt: at ? new Date(at).getTime() : null,
    count,
  };
}

/**
 * sync_log の最新1件を取得する。/ops の「データ鮮度カード」用。
 */
export async function readLatestSyncLog(
  indexName = INDEX.syncLog,
): Promise<SyncLogDoc | null> {
  const client = getEsClient();
  const result = await client.search<SyncLogDoc>({
    index: indexName,
    size: 1,
    sort: [{ synced_at: { order: "desc" } }],
    query: { match_all: {} },
  });
  return result.hits?.hits?.[0]?._source ?? null;
}

// ============================================================
// snapshot → DiscoveryEvent 変換
// discovery-events route の既存ロジックと等価。
// （route の toDiscoveryEvent が connpass 生 shape を前提にしているため、
//   snapshot にも同じ shape を持たせている）
// ============================================================

const ONLINE_KEYWORDS = [
  "オンライン",
  "online",
  "zoom",
  "discord",
  "youtube",
  "meet",
  "teams",
] as const;

const PREFECTURE_NAME_TO_AREA: Array<[string, string]> = [
  ["東京都", "東京"],
  ["大阪府", "大阪"],
  ["京都府", "京都"],
  ["神奈川県", "神奈川"],
  ["千葉県", "千葉"],
  ["埼玉県", "埼玉"],
  ["愛知県", "愛知"],
  ["福岡県", "福岡"],
  ["北海道", "北海道"],
] as const;

function inferTags(title: string): string[] {
  const haystack = title.toLowerCase();
  const tags = new Set<string>();
  if (haystack.includes("ai") || haystack.includes("llm")) tags.add("AI");
  if (
    haystack.includes("devops") ||
    haystack.includes("sre") ||
    haystack.includes("platform")
  ) {
    tags.add("DevOps");
  }
  if (haystack.includes("cloud") || haystack.includes("kubernetes")) {
    tags.add("Cloud");
  }
  if (haystack.includes("hackathon")) tags.add("Hackathon");
  if (tags.size === 0) tags.add("Community");
  return [...tags];
}

function inferArea(place?: string | null, address?: string | null): string {
  const joined = `${place ?? ""} ${address ?? ""}`;
  const normalized = joined.toLowerCase();
  if (ONLINE_KEYWORDS.some((keyword) => normalized.includes(keyword))) {
    return "オンライン";
  }
  for (const [needle, area] of PREFECTURE_NAME_TO_AREA) {
    if (joined.includes(needle)) return area;
  }
  return place?.trim() || address?.trim() || "未設定";
}

function formatMonth(startedAt?: string | null): string {
  if (!startedAt) return "";
  const parsed = new Date(startedAt);
  if (Number.isNaN(parsed.getTime())) return "";
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  return `${parsed.getFullYear()}-${month}`;
}

function formatDate(startedAt?: string | null): string {
  if (!startedAt) return "日付未設定";
  const parsed = new Date(startedAt);
  if (Number.isNaN(parsed.getTime())) return startedAt;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(parsed.getDate()).padStart(2, "0")}`;
}

function formatDateTime(value?: string | null): string {
  if (!value) return "不明";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(parsed.getDate()).padStart(2, "0")} ${String(
    parsed.getHours(),
  ).padStart(2, "0")}:${String(parsed.getMinutes()).padStart(2, "0")}`;
}

function timestamp(value?: string | null): number {
  if (!value) return 0;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function buildSyntheticTrend(accepted: number): number[] {
  const baseline = Math.max(Math.floor(accepted * 0.58), 1);
  const values = [0.62, 0.71, 0.79, 0.86, 0.92, 0.97, 1].map((ratio) =>
    Math.max(Math.round(baseline * ratio), 1),
  );
  values[values.length - 1] = Math.max(accepted, 1);
  return values;
}

function summarizeEvent(doc: SnapshotDoc): string {
  const catchText = doc.catch_copy?.trim();
  if (catchText) return catchText.slice(0, 120);
  const descriptionText = doc.description_plain?.trim();
  if (descriptionText) return descriptionText.slice(0, 140);
  const organizer = doc.organizer ?? "connpass";
  return `${organizer} 主催。${doc.area ?? "未設定"} で開催予定です。`;
}

function snapshotToDiscoveryEvent(doc: SnapshotDoc): DiscoveryEvent {
  const eventId = doc.event_id;
  const title = doc.title.trim();
  const accepted = doc.accepted ?? 0;
  const waitlist = doc.waiting ?? 0;
  const capacity = Math.max(doc.limit ?? 0, accepted + waitlist, accepted, 1);
  const organizer = doc.organizer?.trim() || "connpass";
  const area = doc.area ?? inferArea(doc.place, doc.address);
  const tags = doc.tags_inferred?.length ? doc.tags_inferred : inferTags(title);

  return {
    id: String(eventId),
    title,
    url: doc.url?.trim() || `https://connpass.com/event/${eventId}/`,
    organizer,
    place: doc.place?.trim() || undefined,
    address: doc.address?.trim() || undefined,
    tags,
    area,
    month: formatMonth(doc.started_at),
    startDate: formatDate(doc.started_at),
    accepted,
    capacity,
    waitlist,
    delta30m: Math.max(Math.min(Math.round(accepted * 0.06), 24), 1),
    score: accepted + Math.min(waitlist, 8),
    summary: summarizeEvent(doc),
    trend: buildSyntheticTrend(accepted),
    updatedAt: formatDateTime(doc.updated_at),
    updatedAtSortKey: timestamp(doc.updated_at),
    lat: doc.lat ?? undefined,
    lon: doc.lon ?? undefined,
  };
}

/**
 * インデックス初期化が必要なエントリポイントで明示的に呼ぶ。
 * （同期ジョブ / route の初回起動）
 */
export { ensureIndices };
