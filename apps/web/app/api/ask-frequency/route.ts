import { NextRequest, NextResponse } from "next/server";
import { isEsReachable } from "@/lib/es/client";
import { aggregateAskFrequency } from "@/lib/es/ask-logs";

function isMissingEsIndexError(error: unknown) {
  return error instanceof Error && error.message.includes("index_not_found_exception");
}

/**
 * POC15: ask_logs のカテゴリ別頻度を集計して返す。
 *
 * - /ops 画面の「需要サマリ」表示
 * - skill-workflow 起動の判断材料（高頻度カテゴリ = Skill 化候補）
 *
 * クエリパラメータ:
 *   windowMs : 集計窓（ミリ秒）。既定 24時間。
 *
 * ES が到達不能・空なら total=0 のレポートを返す（エラーにしない）。
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const windowParam = url.searchParams.get("windowMs");
  const windowMs = windowParam ? Number(windowParam) : 24 * 60 * 60 * 1000;
  const normalizedWindowMs =
    Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 24 * 60 * 60 * 1000;

  const emptyReport = (warning: string) => ({
    windowMs: normalizedWindowMs,
    total: 0,
    generatedAt: Date.now(),
    entries: [],
    topCategory: null,
    warning,
  });

  const reachable = await isEsReachable();
  if (!reachable) {
    return NextResponse.json(
      emptyReport("ES に到達できません。"),
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const report = await aggregateAskFrequency(normalizedWindowMs);
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      emptyReport(
        isMissingEsIndexError(error)
          ? "ask_logs はまだ未作成です。Ask AI の利用履歴がまだありません。"
          : error instanceof Error
            ? error.message
            : "ask_logs 集計に失敗しました。",
      ),
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
