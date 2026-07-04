import { getEsClient } from "./client";
import { ensureIndices, INDEX } from "./indices";

/**
 * agent_metrics: エージェント呼び出しごとの FinOps 計測。
 *
 * /api/chat・/api/discovery-ask がリクエスト単位で1件書き込み、
 * /ops の FinOps セクション（/api/ops-finops）が日次集計して表示する。
 * 「AI 利用のトークン量・コスト・生産性を可視化する」ための最小データ基盤。
 */

export type AgentMetricSource = "chat" | "discovery-ask" | "chat-direct-skill";

export type AgentMetricDoc = {
  timestamp: string; // ISO
  source: AgentMetricSource;
  model: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  duration_ms: number;
  skills: string[];
  status: "ok" | "fallback" | "error";
};

export type FinOpsDailyBucket = {
  date: string; // YYYY-MM-DD (JST)
  calls: number;
  inputTokens: number;
  outputTokens: number;
};

export type FinOpsModelEntry = {
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  estCostUsd: number;
};

export type FinOpsSkillEntry = {
  name: string;
  count: number;
  lastUsed: string | null;
};

export type FinOpsReport = {
  days: number;
  generatedAt: number;
  totals: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estCostUsd: number;
    avgDurationMs: number | null;
  };
  daily: FinOpsDailyBucket[];
  byModel: FinOpsModelEntry[];
  skills: FinOpsSkillEntry[];
  warning?: string | null;
};

/**
 * 100万トークンあたりの推定単価（USD）。
 * 正確な請求額は Cloud Billing が正であり、ここは「傾向を掴む推定値」。
 * モデル追加時はここに1行足すだけでよい。
 */
const PRICE_PER_MTOK_USD: Record<string, { input: number; output: number }> = {
  "gemini-3.5-flash": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.1, output: 0.4 },
};

const DEFAULT_PRICE = { input: 0.1, output: 0.4 };

export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const price = PRICE_PER_MTOK_USD[model] ?? DEFAULT_PRICE;
  return (
    (inputTokens / 1_000_000) * price.input +
    (outputTokens / 1_000_000) * price.output
  );
}

/**
 * agent_metrics に1件書き込む。
 * 計測失敗でチャット応答を止めないため、内部で例外を握りつぶす。
 */
export async function recordAgentMetric(
  metric: Omit<AgentMetricDoc, "timestamp">,
): Promise<void> {
  const doc: AgentMetricDoc = {
    ...metric,
    timestamp: new Date().toISOString(),
  };

  try {
    const client = getEsClient();
    await ensureIndices();
    await client.index({
      index: INDEX.agentMetrics,
      document: doc,
      refresh: false,
    });
  } catch {
    // FinOps 計測の欠損は致命的でない
  }
}

type EsAggBucket = {
  key: number | string;
  key_as_string?: string;
  doc_count: number;
  input?: { value: number | null };
  output?: { value: number | null };
  duration?: { value: number | null };
  last_used?: { value_as_string?: string | null };
};

function num(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * 直近 days 日分の agent_metrics を ES 集計で FinOps レポート化する。
 */
export async function aggregateAgentMetrics(days = 7): Promise<FinOpsReport> {
  const client = getEsClient();
  await ensureIndices();
  const now = Date.now();
  const from = new Date(now - days * 24 * 60 * 60 * 1000).toISOString();

  const result = await client.search({
    index: INDEX.agentMetrics,
    size: 0,
    query: { range: { timestamp: { gte: from } } },
    aggs: {
      daily: {
        date_histogram: {
          field: "timestamp",
          calendar_interval: "day",
          time_zone: "Asia/Tokyo",
          format: "yyyy-MM-dd",
        },
        aggs: {
          input: { sum: { field: "input_tokens" } },
          output: { sum: { field: "output_tokens" } },
        },
      },
      by_model: {
        terms: { field: "model", size: 10 },
        aggs: {
          input: { sum: { field: "input_tokens" } },
          output: { sum: { field: "output_tokens" } },
        },
      },
      by_skill: {
        terms: { field: "skills", size: 20 },
        aggs: {
          last_used: { max: { field: "timestamp" } },
        },
      },
      total_input: { sum: { field: "input_tokens" } },
      total_output: { sum: { field: "output_tokens" } },
      avg_duration: { avg: { field: "duration_ms" } },
    },
  });

  const aggs = result.aggregations as
    | {
        daily?: { buckets: EsAggBucket[] };
        by_model?: { buckets: EsAggBucket[] };
        by_skill?: { buckets: EsAggBucket[] };
        total_input?: { value: number | null };
        total_output?: { value: number | null };
        avg_duration?: { value: number | null };
      }
    | undefined;

  const calls =
    typeof result.hits?.total === "number"
      ? result.hits.total
      : (result.hits?.total?.value ?? 0);

  const daily: FinOpsDailyBucket[] = (aggs?.daily?.buckets ?? []).map(
    (bucket) => ({
      date: bucket.key_as_string ?? String(bucket.key),
      calls: bucket.doc_count,
      inputTokens: num(bucket.input?.value),
      outputTokens: num(bucket.output?.value),
    }),
  );

  const byModel: FinOpsModelEntry[] = (aggs?.by_model?.buckets ?? []).map(
    (bucket) => {
      const inputTokens = num(bucket.input?.value);
      const outputTokens = num(bucket.output?.value);
      return {
        model: String(bucket.key),
        calls: bucket.doc_count,
        inputTokens,
        outputTokens,
        estCostUsd: estimateCostUsd(
          String(bucket.key),
          inputTokens,
          outputTokens,
        ),
      };
    },
  );

  const skills: FinOpsSkillEntry[] = (aggs?.by_skill?.buckets ?? []).map(
    (bucket) => ({
      name: String(bucket.key),
      count: bucket.doc_count,
      lastUsed: bucket.last_used?.value_as_string ?? null,
    }),
  );

  const inputTokens = num(aggs?.total_input?.value);
  const outputTokens = num(aggs?.total_output?.value);
  const estCostUsd = byModel.reduce((sum, entry) => sum + entry.estCostUsd, 0);

  return {
    days,
    generatedAt: now,
    totals: {
      calls,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      estCostUsd,
      avgDurationMs:
        aggs?.avg_duration?.value != null
          ? Math.round(aggs.avg_duration.value)
          : null,
    },
    daily,
    byModel,
    skills,
  };
}
