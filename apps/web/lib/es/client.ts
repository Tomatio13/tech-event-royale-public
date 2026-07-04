import { Client } from "@elastic/elasticsearch";

/**
 * POC15: Discovery 基盤用 Elasticsearch クライアント（シングルトン）。
 *
 * Route Handler から ES を直叩きするための薄いラッパ。
 * 既存の ES MCP（poc-app 経由）とは別系統で、
 * poc-web-openui プロセス内からのみ使われる。
 *
 * 接続先は環境変数 ES_NODE（既定 http://localhost:9200）。
 */

const ES_NODE = process.env.ES_NODE ?? "http://localhost:9200";
const ES_API_KEY = process.env.ES_API_KEY;

let cachedClient: Client | null = null;

export function getEsClient(): Client {
  if (cachedClient) return cachedClient;
  cachedClient = new Client({
    node: ES_NODE,
    ...(ES_API_KEY ? { auth: { apiKey: ES_API_KEY } } : {}),
  });
  return cachedClient;
}

/**
 * ES に到達可能か。同期ジョブが未実行や ES ダウン時の
 * fallback 判定に使う。例外は投げず boolean を返す。
 *
 * リモート ES や到達不能時に Ops 画面全体が長時間ブロックされないよう
 * タイムアウトを短めに設定する。
 */
export async function isEsReachable(timeoutMs = 10_000): Promise<boolean> {
  try {
    await getEsClient().info({}, { requestTimeout: timeoutMs });
    return true;
  } catch {
    return false;
  }
}
