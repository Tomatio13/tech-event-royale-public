/**
 * POC15: skill-workflow から ES change_log へ配信履歴を書き込む。
 *
 * poc-planner は @elastic/elasticsearch クライアントを使わず、
 * fetch で ES の _doc API を直叩きする軽量実装（依存を増やさない）。
 * 失敗しても Workflow は止めない（監査ログ欠損は致命的でない）。
 *
 * ES_NODE は環境変数（既定 http://localhost:9200）。
 */

export type ChangeLogEntry = {
  change_id: string
  triggered_by_request: string
  summary: string
  target: 'poc-app' | 'poc-connect'
  skill_name: string
  pr_url: string
  merged_at: string | null
  deployed_at: string | null
}

const ES_NODE = process.env.ES_NODE ?? 'http://localhost:9200'
const ES_API_KEY = process.env.ES_API_KEY
const INDEX = 'change_log'

export async function recordChangeLog(entry: ChangeLogEntry): Promise<void> {
  try {
    const res = await fetch(`${ES_NODE}/${INDEX}/_doc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(ES_API_KEY ? { Authorization: `ApiKey ${ES_API_KEY}` } : {}),
      },
      body: JSON.stringify(entry),
    })
    if (!res.ok) {
      // インデックス未作成の可能性 → mapping は動的推定に任せる（PoC）
    }
  } catch {
    // 監査ログ書込失敗は Workflow を止めない
  }
}
