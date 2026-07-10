import { existsSync, readFileSync } from "node:fs";

const TITLE_SOURCE_PATH =
  process.env.DEMO_TITLE_FILE?.trim() || "/tmp/dummy_title.md";

const TITLE_PREFIXES = [
  "Tech Frontier",
  "Future Makers",
  "Cloud Shift",
  "Builder Sprint",
  "Next Platform",
  "Digital Nexus",
  "Product Forge",
  "Creative Compute",
];

const TITLE_SUFFIXES = [
  "Meetup",
  "Summit",
  "Forum",
  "Lab",
  "Conference",
  "Session",
  "Studio",
  "Day",
];

const ORGANIZER_PREFIXES = [
  "Open",
  "Next",
  "Modern",
  "Urban",
  "Frontier",
  "Core",
  "Catalyst",
  "Signal",
];

const ORGANIZER_SUFFIXES = [
  "Collective",
  "Guild",
  "Community",
  "Network",
  "Lab",
  "Works",
  "Base",
  "Circle",
];

const TAG_LABELS = {
  AI: "AI",
  DevOps: "Platform",
  Cloud: "Cloud",
  Hackathon: "Hackathon",
  Community: "Community",
};

function hashText(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pick(list, seed, offset = 0) {
  return list[(seed + offset) % list.length];
}

function loadExternalTitles() {
  if (!existsSync(TITLE_SOURCE_PATH)) return [];
  const raw = readFileSync(TITLE_SOURCE_PATH, "utf8");
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^\d+\.\s+/.test(line))
    .map((line) => line.replace(/^\d+\.\s+/, "").trim())
    .filter(Boolean);
}

const EXTERNAL_TITLES = loadExternalTitles();

function compactVenueLabel(place) {
  if (!place) return "Venue";
  return place
    .replace(/\s+/g, " ")
    .replace(/株式会社/g, "")
    .replace(/[(（].*?[)）]/g, "")
    .trim()
    .slice(0, 18) || "Venue";
}

function buildDateLabel(startedAt) {
  if (!startedAt) return "TBD";
  const parsed = new Date(startedAt);
  if (Number.isNaN(parsed.getTime())) return "TBD";
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const date = String(parsed.getDate()).padStart(2, "0");
  return `${month}/${date}`;
}

function buildDemoTitle(doc, seed) {
  if (EXTERNAL_TITLES.length > 0) {
    const baseTitle = pick(EXTERNAL_TITLES, seed);
    return `${baseTitle} - ${compactVenueLabel(doc.place)}`;
  }
  const area = doc.area && doc.area !== "未設定" ? doc.area : "Tokyo";
  const primaryTag = doc.tags_inferred?.[0] ?? "Community";
  const tagLabel = TAG_LABELS[primaryTag] ?? "Tech";
  const dateLabel = buildDateLabel(doc.started_at);
  const venueLabel = compactVenueLabel(doc.place);
  const serial = seed.toString(16).slice(-4).toUpperCase();
  return `${pick(TITLE_PREFIXES, seed)} ${area} ${tagLabel} ${pick(TITLE_SUFFIXES, seed, 3)} ${dateLabel} ${venueLabel} ${serial}`;
}

function buildDemoOrganizer(doc, seed) {
  const area = doc.area && doc.area !== "未設定" ? doc.area : "Tech";
  return `${area} ${pick(ORGANIZER_PREFIXES, seed, 1)} ${pick(ORGANIZER_SUFFIXES, seed, 5)}`;
}

function buildDemoCatchCopy(doc) {
  const area = doc.area ?? "全国";
  const tagText = doc.tags_inferred?.length ? doc.tags_inferred.join(" / ") : "Tech";
  return `${area}エリアの参加者に向けた撮影用ダミーイベントです。テーマは ${tagText} を想定しています。`;
}

function buildDemoDescription(doc, title, organizer) {
  const area = doc.area ?? "オンライン";
  const place = doc.place?.trim() || (area === "オンライン" ? "オンライン会場" : `${area}エリアの会場`);
  return [
    `${title} は ${organizer} が企画したデモ用イベントです。`,
    `収録・画面確認のために作成した架空データで、元イベント本文は保持していません。`,
    `${place} での開催を前提に、比較UIの表示確認に必要な最小情報だけを残しています。`,
  ].join(" ");
}

export function toDemoSnapshot(doc, { snapshotAt } = {}) {
  const seed = hashText(doc.event_id);
  const demoId = `demo-${seed.toString(16).padStart(8, "0")}`;
  const title = buildDemoTitle(doc, seed);
  const organizer = buildDemoOrganizer(doc, seed);

  return {
    ...doc,
    event_id: demoId,
    title,
    url: `https://example.com/demo-events/${demoId}`,
    catch_copy: buildDemoCatchCopy(doc),
    description_plain: buildDemoDescription(doc, title, organizer),
    organizer,
    snapshot_at: snapshotAt ?? doc.snapshot_at,
  };
}

export function buildDemoSyncLog({ eventCount, syncedAt, durationMs = 0 }) {
  return {
    synced_at: syncedAt,
    status: "success",
    event_count: eventCount,
    duration_ms: durationMs,
    error: undefined,
  };
}
