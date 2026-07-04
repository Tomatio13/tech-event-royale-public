import { Mastra } from '@mastra/core/mastra'
import { MCPClient } from '@mastra/mcp'
import { LibSQLStore } from '@mastra/libsql'
import { LangfuseExporter } from '@mastra/langfuse'
import { Observability } from '@mastra/observability'
import { connectAgentFactory } from './agents/connect-agent'
import { readCompactEnv } from './env'
import { fetchWithGoogleIdToken } from './gcp/id-token-fetch'
import { skillFlagsRoutes } from './skill-flags-routes'

/**
 * Mastra インスタンス（PoC 第9段・connpass MCP のみ・Skill なし）
 *
 * architecture.md §3.1/§3.4.2 + POC7 Step5 + POC9
 *   - connpass MCP: 実際の connpass イベントを API 経由で取得（実データ連携）
 *
 * ⚠️ POC9（訂正）: poc-app（ES Agent）から分離した「リアルタイム取得」専業プロセス。
 *   ES MCP は poc-app 側が担う。本プロセスは connpass 取得・整形に特化。
 *   predict-attendance / detect-conflict は ES 蓄積データ依存のため ES Agent 側へ移動
 *   （当初 Connect に置いたのは誤り）。
 *
 * Workspace は Mastra インスタンスレベルで設定（グローバル）。
 * Agent 個別の workspace 設定だけでは skill/execute_command 等が tools に
 * 乗らないため、Mastra.workspace で継承させる。
 */

const CONNPASS_MCP_URL = readCompactEnv(
  'CONNPASS_MCP_URL',
  'http://localhost:3010/mcp',
)

const mcp = new MCPClient({
  servers: {
    connpass: {
      url: new URL(CONNPASS_MCP_URL),
      timeout: 30000,
      fetch: fetchWithGoogleIdToken,
    },
  },
})

// MCP サーバからツール一覧を取得（起動時に1回）
const toolsets = await mcp.listTools()

const connectAgent = connectAgentFactory(toolsets)

const storage =
  process.env.MASTRA_DISABLE_STORAGE === 'true'
    ? undefined
    : new LibSQLStore({
        id: 'poc-connect-storage',
        url: process.env.MASTRA_DB_URL ?? 'file:/tmp/mastra.db',
      })

export const mastra = new Mastra({
  agents: { 'connect-agent': connectAgent },
  // storage 必須: Workspace Skills の登録状態を永続化（demo 準拠）
  // これがないと skills フィールドが空になる現象があった
  ...(storage ? { storage } : {}),
  // Skill ON/OFF 切替 API（POC7 Step6・O7）
  // predict-attendance / detect-conflict を本プロセスで管理（connpass データ依存のため）
  // ※ apiRoutes は server プロパティ配下に置く（demo 準拠）
  //    /api/... ではなくルート直下（/skill-flags）にマウントされる
  server: {
    apiRoutes: skillFlagsRoutes,
  },
  // Observability: Langfuse（POC9・コスト/ルーティング定量計測用）
  // 環境変数 LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY が未設定なら無効化（安全策）
  // ※ @mastra/core は Observability インスタンスを要求する（configs 直渡し不可）
  ...(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY
    ? {
        observability: new Observability({
          configs: {
            langfuse: {
              serviceName: 'connect-agent',
              exporters: [
                new LangfuseExporter({
                  publicKey: process.env.LANGFUSE_PUBLIC_KEY,
                  secretKey: process.env.LANGFUSE_SECRET_KEY,
                  ...(process.env.LANGFUSE_BASEURL
                    ? { baseUrl: process.env.LANGFUSE_BASEURL }
                    : {}),
                }),
              ],
            },
          },
        }),
      }
    : {}),
})
