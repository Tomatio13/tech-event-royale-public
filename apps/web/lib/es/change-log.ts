import { getEsClient } from "./client";
import { ensureIndices, INDEX } from "./indices";

/**
 * POC15: change_log（Skill 配信履歴）への書込と読込。
 *
 * skill-workflow の finalize で書き込まれ、
 * /ops や監査で「いつ・どの要望で・どの Skill を配信したか」を追跡可能にする。
 * architecture.md §3.2.2 原案・これまで未実装だった change_log を具現化。
 */

export type ChangeLogDoc = {
  change_id: string; // PR 番号等の一意 ID
  triggered_by_request: string; // ask_logs 高頻度カテゴリ 等
  summary: string;
  target: "poc-app" | "poc-connect";
  skill_name: string;
  pr_url: string;
  merged_at: string | null; // ISO・承認前は null
  deployed_at: string | null; // skillFlags 反映時刻・今回は merged と同時扱い
};

/**
 * change_log に1件書き込む。
 * Workflow finalize から呼ばれる。失敗しても Workflow は止めない（監査ログ欠損は致命的でない）。
 */
export async function recordChangeLog(doc: ChangeLogDoc): Promise<void> {
  try {
    const client = getEsClient();
    await ensureIndices();
    await client.index({
      index: INDEX.changeLog,
      document: doc,
      refresh: "wait_for",
    });
  } catch {
    // 監査ログ書込失敗は Workflow の成功を覆さない
  }
}

/**
 * change_log の直近 N 件を取得する。/ops の「配信履歴」表示用。
 */
export async function readRecentChangeLogs(limit = 10): Promise<ChangeLogDoc[]> {
  const client = getEsClient();
  const result = await client.search<ChangeLogDoc>({
    index: INDEX.changeLog,
    size: limit,
    sort: [{ merged_at: { order: "desc" } }],
    query: { match_all: {} },
  });
  return (result.hits?.hits ?? [])
    .map((hit) => hit._source)
    .filter((doc): doc is ChangeLogDoc => Boolean(doc));
}
