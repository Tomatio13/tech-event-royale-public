const AREA_CENTERS = {
  "オンライン": { lat: null, lon: null, prefecture: "オンライン" },
  "東京": { lat: 35.681236, lon: 139.767125, prefecture: "東京都" },
  "大阪": { lat: 34.702485, lon: 135.495951, prefecture: "大阪府" },
  "京都": { lat: 35.011636, lon: 135.768029, prefecture: "京都府" },
  "神奈川": { lat: 35.465, lon: 139.622, prefecture: "神奈川県" },
  "千葉": { lat: 35.607266, lon: 140.106324, prefecture: "千葉県" },
  "埼玉": { lat: 35.861729, lon: 139.645482, prefecture: "埼玉県" },
  "愛知": { lat: 35.170915, lon: 136.881537, prefecture: "愛知県" },
  "福岡": { lat: 33.590355, lon: 130.401716, prefecture: "福岡県" },
  "北海道": { lat: 43.06866, lon: 141.350755, prefecture: "北海道" },
  "未設定": { lat: 35.681236, lon: 139.767125, prefecture: "東京都" },
};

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

function buildDemoTitle(doc, seed) {
  const area = doc.area && doc.area !== "未設定" ? doc.area : "Tokyo";
  const primaryTag = doc.tags_inferred?.[0] ?? "Community";
  const tagLabel = TAG_LABELS[primaryTag] ?? "Tech";
  return `${pick(TITLE_PREFIXES, seed)} ${area} ${tagLabel} ${pick(TITLE_SUFFIXES, seed, 3)}`;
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
  const place = area === "オンライン" ? "オンライン会場" : `${area}エリアのサンプル会場`;
  return [
    `${title} は ${organizer} が企画したデモ用イベントです。`,
    `収録・画面確認のために作成した架空データで、元イベント本文は保持していません。`,
    `${place} での開催を想定し、比較UIの表示確認に必要な最小情報だけを残しています。`,
  ].join(" ");
}

function buildDemoVenue(doc, seed) {
  const area = doc.area ?? "未設定";
  if (area === "オンライン") {
    return { place: "オンライン配信", address: "オンライン開催", lat: null, lon: null };
  }

  const center = AREA_CENTERS[area] ?? AREA_CENTERS["未設定"];
  const latOffset = ((seed % 11) - 5) * 0.004;
  const lonOffset = (((seed >> 4) % 11) - 5) * 0.004;

  return {
    place: `${area} イノベーションホール`,
    address: `${center.prefecture}内 サンプル会場`,
    lat: center.lat == null ? null : Number((center.lat + latOffset).toFixed(6)),
    lon: center.lon == null ? null : Number((center.lon + lonOffset).toFixed(6)),
  };
}

export function toDemoSnapshot(doc, { snapshotAt } = {}) {
  const seed = hashText(doc.event_id);
  const demoId = `demo-${seed.toString(16).padStart(8, "0")}`;
  const title = buildDemoTitle(doc, seed);
  const organizer = buildDemoOrganizer(doc, seed);
  const venue = buildDemoVenue(doc, seed);

  return {
    ...doc,
    event_id: demoId,
    title,
    url: `https://example.com/demo-events/${demoId}`,
    catch_copy: buildDemoCatchCopy(doc),
    description_plain: buildDemoDescription(doc, title, organizer),
    organizer,
    place: venue.place,
    address: venue.address,
    lat: venue.lat,
    lon: venue.lon,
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
