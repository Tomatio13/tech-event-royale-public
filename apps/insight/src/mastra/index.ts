import { Mastra } from '@mastra/core/mastra'
import { MCPClient } from '@mastra/mcp'
import { LibSQLStore } from '@mastra/libsql'
import { LangfuseExporter } from '@mastra/langfuse'
import { Observability } from '@mastra/observability'
import { esAgentFactory } from './agents/es-agent'
import { readCompactEnv } from './env'
import { getEnabledMcpServerNames } from './skill-flags'
import { skillFlagsRoutes } from './skill-flags-routes'
import { filterToolsByMcpServer } from './tool-gating'

/**
 * Mastra インスタンス（PoC 第9段・ES MCP のみ + 蓄積分析系 Skills 実行環境）
 *
 * architecture.md §3.1/§3.4.2 + POC7 Step5 + POC9
 *   - ES MCP: events/participant_history/component_registry を検索（蓄積データ）
 *   - Workspace: 蓄積分析系 Skill の実行環境（枠のみ・後日追加）
 *
 * ⚠️ POC9 改訂: connpass MCP 接続を除去。connpass 取得は poc-connect 側へ分離。
 *   predict-attendance / detect-conflict は ES 蓄積データ依存のため本プロセス（ES Agent）が担当
 *   （当初 Connect 側に置いたのは誤り・訂正済み）。本プロセスは「過去/蓄積データ分析」専業（POC9.md §3 構成表）。
 *
 * Workspace は Mastra インスタンスレベルで設定（グローバル）。
 * Agent 個別の workspace 設定だけでは skill/execute_command 等が tools に
 * 乗らないため、Mastra.workspace で継承させる。
 */

const ES_MCP_URL = readCompactEnv('ES_MCP_URL', 'http://localhost:8080/mcp')
const TRANSIT_MCP_URL = readCompactEnv(
  'TRANSIT_MCP_URL',
  'https://api.transit.ls8h.com/mcp',
)

const mcp = new MCPClient({
  servers: {
    elasticsearch: {
      url: new URL(ES_MCP_URL),
      timeout: 30000,
    },
    transit: {
      url: new URL(TRANSIT_MCP_URL),
      timeout: 30000,
    },
  },
})

// MCP サーバからツール一覧を取得（起動時に1回）
const toolsets = await mcp.listTools()

const esAgent = esAgentFactory(() =>
  filterToolsByMcpServer(toolsets, {
    alwaysEnabledServers: ['elasticsearch'],
    enabledOptionalServers: getEnabledMcpServerNames(),
  }),
)

const storage =
  process.env.MASTRA_DISABLE_STORAGE === 'true'
    ? undefined
    : new LibSQLStore({
        id: 'poc-app-storage',
        url: process.env.MASTRA_DB_URL ?? 'file:/tmp/mastra.db',
      })

export const mastra = new Mastra({
  agents: { 'es-agent': esAgent },
  // storage 必須: Workspace Skills の登録状態を永続化（demo 準拠）
  // これがないと skills フィールドが空になる現象があった
  ...(storage ? { storage } : {}),
  // Skill ON/OFF 切替 API（POC7 Step6・O7）
  // POC9 では skillFlags が空のため、現状は0件を返す（蓄積分析系追加時に有効化）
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
              serviceName: 'es-agent',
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
