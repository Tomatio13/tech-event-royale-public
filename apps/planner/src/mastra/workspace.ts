import { Workspace, LocalFilesystem } from '@mastra/core/workspace'
import { resolve } from 'path'

/**
 * Task Planner 用 Workspace（Skills ディスカバリのみ・実行なし）
 *
 * architecture.md §3.6.11（Skills 運用モード）+ POC7.md Step5 準拠。
 *
 * Task Planner は Skill を「認識して Insight に委任する」役割。
 * Python 実行は Insight Agent 側（sandbox あり）で行うため、
 * ここでは sandbox を持たない（SKILL.md の読込・検索のみ）。
 *
 * これにより自前 SkillLoader を廃止（Mastra 標準の Skill ディスカバリに置換）。
 * chokidar によるファイル監視も不要（Workspace が実行時に Skill を解決）。
 *
 * ★ O7（ON/OFF）: 将来的に skills を関数にして ctx に応じた
 *   スキルパスを返すことで、ダッシュボードの ON/OFF を反映できる。
 */

const SKILLS_ROOT = resolve(process.env.SKILLS_ROOT ?? './skills-repo')

export const plannerWorkspace = new Workspace({
  id: 'planner-workspace',
  name: 'Task Planner Skills Workspace',
  filesystem: new LocalFilesystem({ basePath: SKILLS_ROOT }),
  // sandbox なし: Task Planner は Skill を実行しない（Insight に委任）
  // ※ @mastra/core@1.43 では相対パス（'/skills' は Permission denied）
  skills: ['skills'],
  bm25: true,
  autoIndexPaths: ['skills'],
})
// ※ init() は呼ばない（demo 準拠）。Mastra 起動時に自動 init される。
