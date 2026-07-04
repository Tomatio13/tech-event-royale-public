import { getEsClient } from "./client";
import { ensureIndices, INDEX } from "./indices";

/**
 * POC15: ask_logs への書込と、頻度集計。
 *
 * Discovery の Ask AI 入力を蓄積し、
 * 「どのカテゴリの質問が多いか」を集計する。
 * この集計結果が DevOps ループの要望入力になる（density 系が多い → density-map Skill 配信）。
 */

export type AskCategory =
  | "density"
  | "trend"
  | "conflict"
  | "location"
  | "search"
  | "recommendation"
  | "other";

export type AskLogDoc = {
  query: string;
  category: AskCategory;
  timestamp: string; // ISO
  session_id?: string;
};

export type AskFrequency = {
  category: AskCategory;
  count: number;
  /** 直近 windowMs ミリ秒以内のシェア（全体に対する比）。0〜1。 */
  ratio: number;
  /** そのカテゴリの直近サンプル質問（UI 表示用）。 */
  sampleQuery: string | null;
};

export type AskFrequencyReport = {
  windowMs: number;
  total: number;
  generatedAt: number;
  entries: AskFrequency[];
  topCategory: AskCategory | null;
};

// ============================================================
// カテゴリ分類（キーワードベース・確実）
// POC15 §15 リスク対策: LLM 分類は品質がブレるのでキーワードベースを主軸。
// ============================================================

const DENSITY_KEYWORDS = [
  "密度", "密集", "過密", "混み", "多い", "少ない", "ヒートマップ",
  "どこが", "どの地域", "エリア別", "地域別", "密度マップ", "俯瞰",
];

const TREND_KEYWORDS = [
  "トレンド", "推移", "増加", "伸び", "増え", "人気", "上昇", "変化",
  "過去", "履歴", "時系列", "傾向",
];

const CONFLICT_KEYWORDS = [
  "重なり", "衝突", "被り", "かぶり", "バッティング", "同時間",
  "同日", "両立",
];

const LOCATION_KEYWORDS = [
  "どこ", "どちら", "場所", "会場", "開催", "現地", "オンライン",
  "オフライン", "どこで", "どこ開催", "開催地",
];

const SEARCH_KEYWORDS = [
  "イベントを教えて", "イベント教えて", "探して", "検索", "一覧",
  "見せて", "ある？", "ある?", "あるイベント", "地域のイベント",
];

const RECOMMENDATION_KEYWORDS = [
  "おすすめ", "注目", "いま注目", "今注目", "良さそう", "行くべき",
  "何を見る", "次に見る", "次に足す", "絞り込み", "検索語",
];

const CATEGORY_RULES: Array<{ category: AskCategory; keywords: string[] }> = [
  { category: "density", keywords: DENSITY_KEYWORDS },
  { category: "conflict", keywords: CONFLICT_KEYWORDS },
  { category: "trend", keywords: TREND_KEYWORDS },
  { category: "location", keywords: LOCATION_KEYWORDS },
  { category: "search", keywords: SEARCH_KEYWORDS },
  { category: "recommendation", keywords: RECOMMENDATION_KEYWORDS },
];

/**
 * 質問文からカテゴリを推定する。複数マッチする場合は定義順（density 優先）。
 * どれにも該当しなければ other。
 */
export function classifyAskCategory(query: string): AskCategory {
  const haystack = query.toLowerCase();
  for (const { category, keywords } of CATEGORY_RULES) {
    if (keywords.some((k) => haystack.includes(k.toLowerCase()))) {
      return category;
    }
  }
  return "other";
}

// ============================================================
// 書込
// ============================================================

/**
 * ask_logs に1件書き込む。
 * ES が到達不能でも呼び出し元（Ask AI）は失敗させたくないので、
 * 内部で例外を握りつぶす。ログだけ残す。
 */
export async function recordAskLog(
  query: string,
  options?: { sessionId?: string },
): Promise<void> {
  const trimmed = query.trim();
  if (!trimmed) return;

  const doc: AskLogDoc = {
    query: trimmed,
    category: classifyAskCategory(trimmed),
    timestamp: new Date().toISOString(),
    session_id: options?.sessionId,
  };

  try {
    const client = getEsClient();
    await ensureIndices();
    await client.index({
      index: INDEX.askLogs,
      document: doc,
      refresh: false, // 即時検索不要。バルク的に書き捨て
    });
  } catch {
    // Ask AI の応答を止めない。蓄積失敗は致命的ではない。
  }
}

// ============================================================
// 頻度集計
// ============================================================

/**
 * 直近 windowMs（既定24時間）の ask_logs を集計し、カテゴリ別頻度を返す。
 * DevOps ループの「何を Skill 化するか」の判断材料。
 */
export async function aggregateAskFrequency(
  windowMs: number = 24 * 60 * 60 * 1000,
): Promise<AskFrequencyReport> {
  const client = getEsClient();
  const now = Date.now();
  const from = now - windowMs;
  const categories: AskCategory[] = [
    "density",
    "conflict",
    "trend",
    "location",
    "search",
    "recommendation",
    "other",
  ];
  const counts = new Map<AskCategory, number>(
    categories.map((category) => [category, 0]),
  );
  const samples = new Map<AskCategory, string | null>(
    categories.map((category) => [category, null]),
  );
  const pageSize = 1000;
  let total = 0;
  let searchAfter: Array<string | number> | undefined;

  while (true) {
    const result = await client.search<AskLogDoc>({
      index: INDEX.askLogs,
      size: pageSize,
      sort: [{ timestamp: { order: "desc" } }],
      search_after: searchAfter,
      query: {
        range: {
          timestamp: {
            gte: new Date(from).toISOString(),
            lte: new Date(now).toISOString(),
          },
        },
      },
    });

    const hits = result.hits?.hits ?? [];
    for (const hit of hits) {
      const doc = hit._source;
      if (!doc?.query) continue;
      const category = classifyAskCategory(doc.query);
      counts.set(category, (counts.get(category) ?? 0) + 1);
      if (!samples.get(category)) {
        samples.set(category, doc.query);
      }
      total += 1;
    }

    if (hits.length < pageSize) {
      break;
    }

    const lastSort = hits[hits.length - 1]?.sort;
    if (!lastSort || lastSort.length === 0) {
      break;
    }
    searchAfter = lastSort as Array<string | number>;
  }

  const entries: AskFrequency[] = categories.map((category) => {
    const count = counts.get(category) ?? 0;
    return {
      category,
      count,
      ratio: total > 0 ? count / total : 0,
      sampleQuery: samples.get(category) ?? null,
    };
  });

  // count 降順でトップカテゴリ
  const sorted = [...entries].sort((a, b) => b.count - a.count);
  const topCategory = sorted[0] && sorted[0].count > 0 ? sorted[0].category : null;

  return {
    windowMs,
    total,
    generatedAt: now,
    entries,
    topCategory,
  };
}
