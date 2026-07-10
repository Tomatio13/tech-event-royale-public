import { NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { discoveryEvents } from "@/lib/discovery/mockData";
import type { DiscoveryEvent } from "@/lib/discovery/types";
import { isEsReachable } from "@/lib/es/client";
import { INDEX } from "@/lib/es/indices";
import { toPrimaryIndexName } from "@/lib/es/index-name";
import {
  readLatestSnapshotAt,
  readLatestSnapshotAtForIndex,
  readSnapshotEvents,
} from "@/lib/es/snapshot";

const CONNPASS_API_URL = "https://connpass.com/api/v2/events/";
const DEFAULT_COUNT = 100;
const MONTHS_AHEAD = 2;
const CACHE_TTL_MS = 30 * 60 * 1000;
const REQUEST_INTERVAL_MS = 1100;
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

type ConnpassEvent = {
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

type DiscoveryEventsResponse = {
  events: DiscoveryEvent[];
  source: "es" | "connpass" | "mock";
  warning: string | null;
};

type CachedEsResponse = {
  response: DiscoveryEventsResponse;
  fetchedAt: number;
};

type BundledDemoSnapshot = {
  source: "es";
  warning: string | null;
  fetchedAt: number;
  events: DiscoveryEvent[];
};

function isMissingEsIndexError(error: unknown) {
  if (!(error instanceof Error)) return false;
  return error.message.includes("index_not_found_exception");
}

let cachedConnpassResponse: DiscoveryEventsResponse | null = null;
let cachedConnpassAt = 0;
let inflightRefresh: Promise<DiscoveryEventsResponse> | null = null;
let cachedEsResponse: CachedEsResponse | null = null;
let bundledDemoSnapshotPromise: Promise<BundledDemoSnapshot | null> | null = null;

function isDemoModeEnabled() {
  const snapshotIndex = process.env.DISCOVERY_EVENTS_INDEX?.trim() ?? "";
  const syncLogIndex = process.env.DISCOVERY_SYNC_LOG_INDEX?.trim() ?? "";
  return (
    snapshotIndex.endsWith("_demo") ||
    syncLogIndex.endsWith("_demo")
  );
}

async function readBundledDemoSnapshot(): Promise<BundledDemoSnapshot | null> {
  if (!bundledDemoSnapshotPromise) {
    const candidates = [
      path.join(process.cwd(), "lib/discovery/bundled-demo-snapshot.json"),
      path.join(process.cwd(), "cache/demo-discovery-events.json"),
    ];

    bundledDemoSnapshotPromise = (async () => {
      for (const filePath of candidates) {
        try {
          const raw = await readFile(filePath, "utf8");
          return JSON.parse(raw) as BundledDemoSnapshot;
        } catch {
          // try next path
        }
      }
      return null;
    })();
  }
  return bundledDemoSnapshotPromise;
}

function monthListFromNow() {
  const now = new Date();
  const months: string[] = [];
  for (let index = 0; index < MONTHS_AHEAD; index += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() + index, 1);
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, "0");
    months.push(`${year}${month}`);
  }
  return months;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function inferTags(title: string) {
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

function inferArea(place?: string | null, address?: string | null) {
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

function formatMonth(startedAt?: string) {
  if (!startedAt) return "";
  const parsed = new Date(startedAt);
  if (Number.isNaN(parsed.getTime())) return "";
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  return `${parsed.getFullYear()}-${month}`;
}

function formatDate(startedAt?: string) {
  if (!startedAt) return "日付未設定";
  const parsed = new Date(startedAt);
  if (Number.isNaN(parsed.getTime())) return startedAt;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(parsed.getDate()).padStart(2, "0")}`;
}

function formatDateTime(value?: string) {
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

function timestamp(value?: string) {
  if (!value) return 0;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function numericCoordinate(value?: string | null) {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function buildSyntheticTrend(accepted: number) {
  const baseline = Math.max(Math.floor(accepted * 0.58), 1);
  const values = [0.62, 0.71, 0.79, 0.86, 0.92, 0.97, 1].map((ratio) =>
    Math.max(Math.round(baseline * ratio), 1),
  );
  values[values.length - 1] = Math.max(accepted, 1);
  return values;
}

function stripHtml(value?: string | null) {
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

function summarizeEvent(raw: ConnpassEvent, organizer: string, area: string) {
  const catchText = stripHtml(raw.catch);
  if (catchText) {
    return catchText.slice(0, 120);
  }

  const descriptionText = stripHtml(raw.description);
  if (descriptionText) {
    return descriptionText.slice(0, 140);
  }

  return `${organizer} 主催。${area} で開催予定です。`;
}

function toDiscoveryEvent(raw: ConnpassEvent, query: string): DiscoveryEvent | null {
  const eventId = raw.id;
  const title = raw.title?.trim();
  if (!eventId || !title) return null;

  const accepted = raw.accepted ?? 0;
  const waitlist = raw.waiting ?? 0;
  const capacity = Math.max(raw.limit ?? 0, accepted + waitlist, accepted, 1);
  const organizer =
    raw.group?.title?.trim() || raw.owner_nickname?.trim() || "connpass";
  const area = inferArea(raw.place, raw.address);
  const scoreBoost =
    query.trim().length > 0 &&
    title.toLowerCase().includes(query.trim().toLowerCase())
      ? 12
      : 0;

  return {
    id: String(eventId),
    title,
    url: raw.url?.trim() || `https://connpass.com/event/${eventId}/`,
    organizer,
    place: raw.place?.trim() || undefined,
    address: raw.address?.trim() || undefined,
    tags: inferTags(title),
    area,
    month: formatMonth(raw.started_at),
    startDate: formatDate(raw.started_at),
    accepted,
    capacity,
    waitlist,
    delta30m: Math.max(Math.min(Math.round(accepted * 0.06), 24), 1),
    score: accepted + Math.min(waitlist, 8) + scoreBoost,
    summary: summarizeEvent(raw, organizer, area),
    trend: buildSyntheticTrend(accepted),
    updatedAt: formatDateTime(raw.updated_at),
    updatedAtSortKey: timestamp(raw.updated_at),
    lat: numericCoordinate(raw.lat),
    lon: numericCoordinate(raw.lon),
  };
}

async function fetchConnpassEvents({
  query,
}: {
  query: string;
}) {
  const apiKey = process.env.CONNPASS_API_KEY;
  if (!apiKey) {
    return {
      events: discoveryEvents,
      source: "mock" as const,
      warning: "CONNPASS_API_KEY が未設定のためモックを返しました。",
    };
  }

  const months = monthListFromNow();
  const keywordSet = new Set<string>();
  if (query.trim()) keywordSet.add(query.trim());

  const collected: DiscoveryEvent[] = [];
  const seen = new Set<string>();

  for (const ym of months) {
    let start = 1;
    let resultsAvailable = Number.POSITIVE_INFINITY;

    while (start <= resultsAvailable) {
      const params = new URLSearchParams({
        ym,
        count: String(DEFAULT_COUNT),
        order: "2",
        start: String(start),
      });
      if (keywordSet.size > 0) {
        for (const keyword of keywordSet) {
          params.append("keyword_or", keyword);
        }
      }

      const response = await fetch(`${CONNPASS_API_URL}?${params.toString()}`, {
        headers: {
          Accept: "application/json",
          "User-Agent":
            "tech-event-royale-discovery/0.1 (+https://connpass.com/about/api/v2/)",
          "X-API-Key": apiKey,
        },
        cache: "no-store",
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(
          `connpass API ${response.status}: ${detail.slice(0, 160)}`,
        );
      }

      const payload = (await response.json()) as {
        events?: ConnpassEvent[];
        results_returned?: number;
        results_available?: number;
      };
      const items = Array.isArray(payload.events) ? payload.events : [];
      resultsAvailable = payload.results_available ?? 0;

      for (const item of items) {
        const event = toDiscoveryEvent(item, query);
        if (!event || seen.has(event.id)) continue;
        seen.add(event.id);
        collected.push(event);
      }

      const returned = payload.results_returned ?? items.length;
      if (returned <= 0 || items.length === 0) {
        break;
      }

      start += returned;
      if (start <= resultsAvailable) {
        await sleep(REQUEST_INTERVAL_MS);
      }
    }

    await sleep(REQUEST_INTERVAL_MS);
  }

  return {
    events: collected,
    source: "connpass" as const,
    warning: null,
  };
}

// ============================================================
// POC15: ES 読み優先。ES が到達不能 or 空なら connpass 直叩きへ fallback。
// ============================================================
async function getDiscoveryEventsFromEs(
  indexName = INDEX.eventsSnapshot,
): Promise<DiscoveryEventsResponse | null> {
  const reachable = await isEsReachable();
  if (!reachable) return null;

  try {
    const { count } = await readLatestSnapshotAtForIndex(indexName);
    if (count === 0) return null;

    const events = await readSnapshotEvents(indexName);
    if (events.length === 0) return null;

    return {
      events,
      source: "es",
      warning: null,
    };
  } catch (error) {
    if (isMissingEsIndexError(error)) {
      return null;
    }
    throw error;
  }
}

async function getCachedDiscoveryEvents(): Promise<DiscoveryEventsResponse> {
  const now = Date.now();
  if (cachedConnpassResponse && now - cachedConnpassAt < CACHE_TTL_MS) {
    return cachedConnpassResponse;
  }

  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = fetchConnpassEvents({ query: "" })
    .then((response) => {
      cachedConnpassResponse = response;
      cachedConnpassAt = Date.now();
      return response;
    })
    .finally(() => {
      inflightRefresh = null;
    });

  return inflightRefresh;
}

export async function GET() {
  try {
    const demoMode = isDemoModeEnabled();
    const primarySnapshotIndex = toPrimaryIndexName(INDEX.eventsSnapshot);

    // POC15: ES 優先。通常時のみ connpass fallback を許可する。
    let result = await getDiscoveryEventsFromEs();
    let fetchedAt = cachedConnpassAt || Date.now();

    if (result) {
      const latest = await readLatestSnapshotAt();
      if (latest.snapshotAt) fetchedAt = latest.snapshotAt;
      cachedEsResponse = {
        response: result,
        fetchedAt,
      };
    }

    if (!result && demoMode && primarySnapshotIndex) {
      const primaryResult = await getDiscoveryEventsFromEs(primarySnapshotIndex);
      if (primaryResult) {
        const latest = await readLatestSnapshotAtForIndex(primarySnapshotIndex);
        result = {
          ...primaryResult,
          warning:
            "demo snapshot が未同期のため、通常の Elasticsearch snapshot を表示しています。",
        };
        if (latest.snapshotAt) fetchedAt = latest.snapshotAt;
      }
    }

    if (!result && demoMode && cachedEsResponse) {
      result = {
        ...cachedEsResponse.response,
        warning:
          "Elasticsearch の応答が不安定なため、直前の demo snapshot を継続表示しています。",
      };
      fetchedAt = cachedEsResponse.fetchedAt;
    } else if (!result && demoMode) {
      const bundled = await readBundledDemoSnapshot();
      if (bundled) {
        result = {
          events: bundled.events,
          source: "es",
          warning:
            "Elasticsearch の応答が不安定なため、image に固定した demo snapshot を表示しています。",
        };
        fetchedAt = bundled.fetchedAt;
      } else {
        result = {
          events: discoveryEvents,
          source: "mock",
          warning:
            "Elasticsearch の応答が不安定で、固定 demo snapshot も読めないためモックを表示しています。",
        };
      }
    } else if (!result && !demoMode) {
      result = await getCachedDiscoveryEvents();
    }

    if (!result) {
      throw new Error("discovery events result was empty");
    }

    return NextResponse.json(
      {
        events: result.events,
        source: result.source,
        warning: result.warning,
        fetchedAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "connpass 取得に失敗しました。",
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
