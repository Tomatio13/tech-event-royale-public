import { NextResponse } from "next/server";
import { isEsReachable } from "@/lib/es/client";
import { readLatestSyncLog, readLatestSnapshotAt } from "@/lib/es/snapshot";
import type { SyncStatus } from "@/lib/ops/types";

function isMissingEsIndexError(error: unknown) {
  return error instanceof Error && error.message.includes("index_not_found_exception");
}

/**
 * POC15: /ops 画面の「データ鮮度カード」用エンドポイント。
 *
 * discovery_sync_log の最新1件 + discovery_events_snapshot の件数 を統合して返す。
 * ES が到達不能・未同期なら status: "unknown" を返す（エラーにしない）。
 */
export async function GET() {
  const reachable = await isEsReachable();
  if (!reachable) {
    const status: SyncStatus = {
      syncedAt: null,
      status: "unknown",
      eventCount: 0,
      durationMs: null,
      warning: "ES に到達できません。",
    };
    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const [syncLog, snapshot] = await Promise.all([
      readLatestSyncLog(),
      readLatestSnapshotAt(),
    ]);

    const status: SyncStatus = {
      syncedAt: syncLog ? new Date(syncLog.synced_at).getTime() : snapshot.snapshotAt,
      status: syncLog?.status ?? (snapshot.count > 0 ? "success" : "unknown"),
      eventCount: snapshot.count,
      durationMs: syncLog?.duration_ms ?? null,
      error: syncLog?.status === "failure" ? syncLog.error ?? null : null,
    };

    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const status: SyncStatus = {
      syncedAt: null,
      status: "unknown",
      eventCount: 0,
      durationMs: null,
      warning:
        isMissingEsIndexError(error)
          ? "discovery snapshot が未作成です。connpass sync をまだ実行していない可能性があります。"
          : error instanceof Error
            ? error.message
            : "同期状態の取得に失敗しました。",
    };
    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  }
}
