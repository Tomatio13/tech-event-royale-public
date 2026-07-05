import { Workspace, LocalFilesystem, LocalSandbox } from '@mastra/core/workspace'
import { WORKSPACE_TOOLS } from '@mastra/core/workspace'
import { isAllowedWorkspaceCommand } from './commandPolicy'
import { resolveDynamicSkillPaths } from './skill-flags'
import { resolveActiveSkillsRoot } from './skills-root'

/**
 * Connect Agent 用 Workspace（Skills 実行環境・connpass 依存系）
 *
 * architecture.md §3.6.11（Skills 運用モード）+ POC7.md Step5 + POC9 準拠。
 *
 * POC9 で Insight をデータソース別に分割し、本 Workspace は Connect Agent 専用。
 * connpass 取得専業。predict-attendance / detect-conflict は ES 蓄積データ依存のため
 * poc-app（ES Agent）側へ移動した（当初 Connect に置いたのは誤り・訂正済み）。
 * workspace は将来の connpass 依存 Skill 追加に備えて sandbox を保持するが、
 * 現状の skillFlags は空（Skill を1つも公開しない）。
 *
 * 3つの役割:
 *   1. skills: 現状は空（connpass 依存 Skill が追加されたら skillFlags に載せる）
 *   2. sandbox: 将来 Skill 用に保持（現状は未使用）
 *   3. filesystem: Skill ディレクトリを読み取り可能にする（将来用）
 */

// SKILLS_ROOT は環境変数で絶対パス指定（.env に書く）。
// mastra dev は .mastra/output 配下でビルド実行するため、process.cwd() も
// import.meta.url も基準がずれて相対解決が安定しない。絶対パスなら確実。
// .env 例: SKILLS_ROOT=/absolute/path/to/skills-repo
const ACTIVE_SKILLS_ROOT = resolveActiveSkillsRoot()

const ALLOW_UNSAFE_WORKSPACE_COMMANDS =
  process.env.ALLOW_UNSAFE_WORKSPACE_COMMANDS === 'true'

export const connectWorkspace = new Workspace({
  id: 'connect-workspace',
  name: 'Connect Agent Skills Workspace',
  // basePath と workingDirectory を同一にする（demo 検証済みパターン）
  // これにより cwd が workspace ルートに固定され、execute_command が
  // "skills/predict-attendance/scripts/predict.py" の workspace ルート基準の
  // 相対パスで動く（cwd を Skill ルートに変えない）
  filesystem: new LocalFilesystem({ basePath: ACTIVE_SKILLS_ROOT }),
  sandbox: new LocalSandbox({ workingDirectory: ACTIVE_SKILLS_ROOT }),
  // 動的スキルパス（POC7 Step6・O7）: skillFlags で ON の Skill のみ公開。
  // ダッシュボードで OFF にした Skill は skill Tool で「見つからない」になる。
  // 詳細: POC7.md Appendix B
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
  await connectWorkspace.skills?.refresh()
}
