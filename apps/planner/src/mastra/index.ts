import { Mastra } from '@mastra/core/mastra'
import { LibSQLStore } from '@mastra/libsql'
import { LangfuseExporter } from '@mastra/langfuse'
import { Observability } from '@mastra/observability'
import { discoveryAskAgent } from './agents/discovery-ask'
import { taskPlanner } from './agents/task-planner'
import { skillWorkflow } from './workflows/skill-workflow'
import { plannerWorkspace } from './workspace'

/**
 * Mastra インスタンス（PoC 第4段・Workflow + storage + Workspace Skills 搭載）
 *
 * architecture.md §3.3.0/§3.3.2/§1 + POC7 Step5
 *   - skillWorkflow: 要望 → SKILL.md 生成 → PR(suspend) → 人間承認(resume)
 *   - storage: LibSQL（suspend/resume の状態永続化に必須）
 *   - workspace: Skills ディスカバリ（skill/skill_search Tool が継承される）
 *
 * ⚠️ suspend/resume を使う場合、storage が必須（embedded docs 準拠）。
 *    未設定だと「in-memory fallback」になり suspend 状態が消える。
 */
const storage =
  process.env.MASTRA_DISABLE_STORAGE === 'true'
    ? undefined
    : new LibSQLStore({
        id: 'poc-planner-storage', // 識別子（必須）
        url: process.env.MASTRA_DB_URL ?? 'file:/tmp/mastra.db',
      })

export const mastra = new Mastra({
  agents: { 'task-planner': taskPlanner, 'discovery-ask': discoveryAskAgent },
  workflows: { 'skill-workflow': skillWorkflow },
  workspace: plannerWorkspace,
  ...(storage ? { storage } : {}),
  // Observability: Langfuse（POC9・コスト/ルーティング定量計測用）
  // 環境変数 LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY が未設定なら無効化（安全策）
  // ※ @mastra/core は Observability インスタンスを要求する（configs 直渡し不可）
  ...(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY
    ? {
        observability: new Observability({
          configs: {
            langfuse: {
              serviceName: 'planner-router',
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
