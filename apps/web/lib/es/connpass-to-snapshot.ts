import type { DiscoveryEvent } from "@/lib/discovery/types";
import type { SnapshotDoc } from "./snapshot";

/**
 * POC15: connpass 生イベント → snapshot ドキュメントへの正規化。
 *
 * discovery-events route.ts に既存の connpass 型・推定ロジックと等価だが、
 * snapshot は「connpass 生 shape」を保ちつつ正規化フィールドを付与する。
 * これにより readSnapshotEvents() → snapshotToDiscoveryEvent() で
 * 元の DiscoveryEvent にラウンドトリップできる。
 */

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

export type ConnpassEvent = {
  id?: number;
  title?: string;
  url?: string;
  catch?: string | null;
  description?: string | null;
  started_at?: string;
  updated_at?: string;
  place?: string | null;
  address?: string | null;
  lat?: string | null;
  lon?: string | null;
  accepted?: number | null;
  waiting?: number | null;
  limit?: number | null;
  owner_nickname?: string | null;
  group?: {
    title?: string | null;
  } | null;
};

function stripHtml(value?: string | null): string {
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

/**
 * connpass 生イベント 1件 → snapshot ドキュメント。
 * event_id / title が取れないものは null を返す（呼び出し側で弁く）。
 */
export function connpassToSnapshot(
  raw: ConnpassEvent,
  snapshotAt: string,
): SnapshotDoc | null {
  const eventId = raw.id;
  const title = raw.title?.trim();
  if (!eventId || !title) return null;

  const organizer =
    raw.group?.title?.trim() || raw.owner_nickname?.trim() || "connpass";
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

/**
 * bulk index 用に action/source の NDJSON 行ペアを作る。
 */
export function toBulkLines(
  docs: SnapshotDoc[],
  indexName: string,
): string[] {
  const lines: string[] = [];
  for (const doc of docs) {
    lines.push(JSON.stringify({ index: { _index: indexName, _id: doc.event_id } }));
    lines.push(JSON.stringify(doc));
  }
  return lines;
}

/**
 * （参考）DiscoveryEvent を再構築せずとも、snapshot が正しく変換できているかの
 * 型チェック用。実行時には使わない。
 */
export type { DiscoveryEvent };
