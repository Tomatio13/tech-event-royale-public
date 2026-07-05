import { Workspace, LocalFilesystem, LocalSandbox } from '@mastra/core/workspace'
import { WORKSPACE_TOOLS } from '@mastra/core/workspace'
import { isAllowedWorkspaceCommand } from './commandPolicy'
import { resolveDynamicSkillPaths } from './skill-flags'
import { resolveActiveSkillsRoot } from './skills-root'

/**
 * ES Agent 用 Workspace（Skills 実行環境・蓄積分析系）
 *
 * architecture.md §3.6.11（Skills 運用モード）+ POC7.md Step5 + POC9 準拠。
 *
 * POC9 で Insight をデータソース別に分割。本 Workspace は ES Agent 専用。
 * predict-attendance / detect-conflict は **ES の events インデックス（過去実績）**
 * を主データソースとするため本プロセスに配置（connpass API は使わない）。
 * 蓄積分析系 Skill（トレンド/移動平均/異常検知 等）の追加環境も保持。
 *
 * 3つの役割:
 *   1. skills: predict-attendance / detect-conflict（+ 今後追加の蓄積分析系）の
 *      SKILL.md をディスカバリ → LLM が skill / skill_read / skill_search Tool で参照
 *   2. sandbox: LocalSandbox で predict.py / detect.py を直接実行
 *      → LLM が execute_command で起動
 *   3. filesystem: Skill ディレクトリを読み取り可能にする
 */

// SKILLS_ROOT は環境変数で絶対パス指定（.env に書く）。
// mastra dev は .mastra/output 配下でビルド実行するため、process.cwd() も
// import.meta.url も基準がずれて相対解決が安定しない。絶対パスなら確実。
// .env 例: SKILLS_ROOT=/absolute/path/to/skills-repo
const ACTIVE_SKILLS_ROOT = resolveActiveSkillsRoot()

const ALLOW_UNSAFE_WORKSPACE_COMMANDS =
  process.env.ALLOW_UNSAFE_WORKSPACE_COMMANDS === 'true'

export const esWorkspace = new Workspace({
  id: 'es-workspace',
  name: 'ES Agent Skills Workspace',
  // basePath と workingDirectory を同一にする（demo 検証済みパターン）
  // これにより cwd が workspace ルートに固定され、execute_command が
  // workspace ルート基準の相対パスで動く
  filesystem: new LocalFilesystem({ basePath: ACTIVE_SKILLS_ROOT }),
  sandbox: new LocalSandbox({ workingDirectory: ACTIVE_SKILLS_ROOT }),
  // 動的スキルパス（POC7 Step6・O7）: skillFlags で ON の Skill のみ公開。
  // POC9 訂正: predict-attendance / detect-conflict は ES 蓄積データ依存のため
  // 本プロセスに配置。ダッシュボードで OFF にした Skill は skill Tool で
  // 「見つからない」になる。詳細: POC7.md Appendix B / POC9.md §4 設計判断②
  skills: (ctx) => resolveDynamicSkillPaths(ctx),
  bm25: true,
  autoIndexPaths: ['skills'],
  tools: {
    // 許可した Skill スクリプト以外は承認必須にし、想定外コマンドの実行を止める。
    [WORKSPACE_TOOLS.SANDBOX.EXECUTE_COMMAND]: {
      requireApproval: async ({ args }) => {
        if (ALLOW_UNSAFE_WORKSPACE_COMMANDS) return false
        return !isAllowedWorkspaceCommand(args)
      },
    },
  },
})
// ※ init() は呼ばない（demo 準拠）。Mastra 起動時に自動 init される。
//    手動 init() すると Skill 登録が空になる現象があった。

export async function refreshWorkspaceSkills(): Promise<void> {
  await esWorkspace.skills?.refresh()
}
