import { NextRequest, NextResponse } from "next/server";
import { aggregateAgentMetrics } from "@/lib/es/agent-metrics";
import {
  isEsHostUnreachableError,
  isMissingEsIndexError,
} from "@/lib/es/es-errors";

const EMPTY_TOTALS = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  estCostUsd: 0,
  avgDurationMs: null,
};

/**
 * /ops 画面の FinOps セクション用エンドポイント。
 *
 * /api/chat・/api/discovery-ask が agent_metrics に記録した
 * トークン量・所要時間・使用 Skill を日次集計して返す。
 * 「AI エージェント運用のトークン・コスト・生産性の可視化」を担う。
 */
export async function GET(req: NextRequest) {
  const daysParam = Number(req.nextUrl.searchParams.get("days") ?? 7);
  const days = Number.isFinite(daysParam)
    ? Math.max(1, Math.min(31, Math.floor(daysParam)))
    : 7;

  const emptyReport = {
    days,
    generatedAt: Date.now(),
    totals: EMPTY_TOTALS,
    daily: [],
    byModel: [],
    skills: [],
  };

  try {
    const report = await aggregateAgentMetrics(days);
    return NextResponse.json(report, {
      // FinOps は秒単位のリアルタイム性不要。短いキャッシュで Ops 再読込を軽くする。
      headers: { "Cache-Control": "private, max-age=30" },
    });
  } catch (error) {
    console.error("[api/ops-finops] aggregation failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      {
        ...emptyReport,
        warning: isMissingEsIndexError(error)
          ? "agent_metrics はまだ未作成です。チャット利用後に蓄積されます。"
          : isEsHostUnreachableError(error)
            ? "ES に到達できません。"
            : "FinOps 集計に失敗しました。",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
