import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'path'
import { Workspace, LocalFilesystem } from '@mastra/core/workspace'
import { resolveActiveSkillsRoot } from './skills-root'

/**
 * Task Planner 用 Workspace（Skills ディスカバリのみ・実行なし）
 *
 * architecture.md §3.6.11（Skills 運用モード）+ POC7.md Step5 準拠。
 *
 * Task Planner は Skill を「認識して委任先を決定する」役割。
 * Python 実行は各子エージェント側（sandbox あり）で行うため、
 * ここでは sandbox を持たない（SKILL.md の読込・検索のみ）。
 *
 * これにより自前 SkillLoader を廃止（Mastra 標準の Skill ディスカバリに置換）。
 * chokidar によるファイル監視も不要（Workspace が実行時に Skill を解決）。
 *
 * Router からは Router 所有（metadata.target_agent = poc-web）の Skill のみ見える。
 * 子エージェント所有の Skill を Planner が直接読むと、OFF にした Skill 名を
 * ルータが自己申告してしまうため、ここで公開範囲を分離する。
 */

const ACTIVE_SKILLS_ROOT = resolveActiveSkillsRoot()
const SKILLS_DIR = path.join(ACTIVE_SKILLS_ROOT, 'skills')

function extractMetadataValue(frontmatter: string, key: string): string {
  const metadataBlock = frontmatter.match(/^metadata:\n((?:  .*\n?)*)/m)?.[1] ?? ''
  const match = metadataBlock.match(new RegExp(`^  ${key}:\\s*(.+)$`, 'm'))
  return match?.[1]?.trim() ?? ''
}

function resolvePlannerSkillPaths(): string[] {
  try {
    if (!existsSync(SKILLS_DIR)) return []

    return readdirSync(SKILLS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .filter((entry) => {
        const skillFile = path.join(SKILLS_DIR, entry.name, 'SKILL.md')
        if (!existsSync(skillFile)) return false
        const content = readFileSync(skillFile, 'utf-8')
        const frontmatter = content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''
        const targetAgent = extractMetadataValue(frontmatter, 'target_agent')
        return targetAgent === 'poc-web'
      })
      .map((entry) => `skills/${entry.name}`)
      .sort((a, b) => a.localeCompare(b))
  } catch {
    return []
  }
}

export const plannerWorkspace = new Workspace({
  id: 'planner-workspace',
  name: 'Task Planner Skills Workspace',
  filesystem: new LocalFilesystem({ basePath: ACTIVE_SKILLS_ROOT }),
  // sandbox なし: Task Planner は Skill を実行しない（Insight に委任）
  skills: () => resolvePlannerSkillPaths(),
  bm25: true,
  autoIndexPaths: ['skills'],
})
// ※ init() は呼ばない（demo 準拠）。Mastra 起動時に自動 init される。
