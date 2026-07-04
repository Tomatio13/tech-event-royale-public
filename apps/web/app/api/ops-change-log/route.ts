import { NextResponse } from "next/server";
import { isEsReachable } from "@/lib/es/client";
import { readRecentChangeLogs } from "@/lib/es/change-log";

function isMissingEsIndexError(error: unknown) {
  return error instanceof Error && error.message.includes("index_not_found_exception");
}

/**
 * POC15: /ops 画面の「配信履歴」用エンドポイント。
 *
 * skill-workflow の finalize が ES change_log に書き込んだ
 * Skill 配信履歴の直近 N 件を返す。
 * 「いつ・どの要望で・どの Agent に・どの Skill を配信したか」の監査表示。
 * DevOps ループの閉鎖を画面で担保する。
 */
export async function GET() {
  const reachable = await isEsReachable();
  if (!reachable) {
    return NextResponse.json(
      { entries: [], warning: "ES に到達できません。" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const entries = await readRecentChangeLogs(10);
    return NextResponse.json({ entries }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    // change_log インデックス未作成の可能性（初回・まだ配信履歴なし）
    return NextResponse.json(
      {
        entries: [],
        warning:
          isMissingEsIndexError(error)
            ? "change_log はまだ未作成です。配信履歴がまだありません。"
            : error instanceof Error
              ? error.message
              : "change_log の取得に失敗しました（まだ配信履歴がない可能性）",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
