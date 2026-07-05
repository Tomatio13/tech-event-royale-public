import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { resolveActiveSkillsRoot, resolveSkillsRoot } from './skills-root'

/**
 * Skill ON/OFF 状態管理（POC7 Step6・O7 + POC9 改訂）
 *
 * architecture.md §3.6.11（Skills 運用モード）+ POC7.md Appendix B 準拠。
 *
 * ダッシュボード（要望 Form）から Skill の有効/無効を切り替え、
 * Workspace の動的スキルパス（skills: (ctx) => ...）に反映する。
 *
 * 状態はインメモリ（プロセス内 Map）。PoC 用で、永続化しない。
 * 将来的には ctx.requestContext 経由でユーザー別制御に拡張可能。
 *
 * ⚠️ POC9 改訂（訂正）: predict-attendance / detect-conflict は
 *   **ES の蓄積データ（events インデックスの過去実績）** を主入力とするため、
 *   本プロセス（ES Agent）に配置する。connpass API は使わない
 *   （event_id は ES を引くキーに過ぎない）。当初 Connect 側に置いたのは誤り。
 *   蓄積分析系 Skill（トレンド/移動平均/異常検知 等）が追加されたら
 *   ここに追記する。
 */

const SKILLS_ROOT = resolveSkillsRoot()
const ACTIVE_SKILLS_ROOT = resolveActiveSkillsRoot()
const SKILLS_DIR = path.join(SKILLS_ROOT, 'skills')
const ACTIVE_SKILLS_DIR = path.join(ACTIVE_SKILLS_ROOT, 'skills')

type SkillDefinition = {
  name: string
  mcpServers: string[]
}

function extractMetadataValue(frontmatter: string, key: string): string {
  const metadataBlock = frontmatter.match(/^metadata:\n((?:  .*\n?)*)/m)?.[1] ?? ''
  const match = metadataBlock.match(new RegExp(`^  ${key}:\\s*(.+)$`, 'm'))
  return match?.[1]?.trim() ?? ''
}

function extractMetadataList(frontmatter: string, key: string): string[] {
  return extractMetadataValue(frontmatter, key)
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
}

function loadAvailableSkillDefinitions(): SkillDefinition[] {
  try {
    if (!existsSync(SKILLS_DIR)) return []
    return readdirSync(SKILLS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) => {
        const skillFile = path.join(SKILLS_DIR, entry.name, 'SKILL.md')
        if (!existsSync(skillFile)) return []
        const content = readFileSync(skillFile, 'utf-8')
        const frontmatter = content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? ''
        const targetAgent = extractMetadataValue(frontmatter, 'target_agent')
        if (targetAgent !== 'poc-app') return []
        return [{
          name: entry.name,
          mcpServers: extractMetadataList(frontmatter, 'mcp_servers'),
        }]
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

function loadEnabledSkillDefinitions(): SkillDefinition[] {
  syncSkillFlags()
  return loadAvailableSkillDefinitions().filter((skill) => skillFlags[skill.name] !== false)
}

function ensureActiveSkillsDir(): void {
  mkdirSync(ACTIVE_SKILLS_DIR, { recursive: true })
}

function syncActiveSkillFiles(): void {
  ensureActiveSkillsDir()
  const availableNames = loadAvailableSkillDefinitions().map((skill) => skill.name)
  const availableSet = new Set(availableNames)

  for (const skillName of availableNames) {
    const targetDir = path.join(ACTIVE_SKILLS_DIR, skillName)
    if (skillFlags[skillName] === false) {
      rmSync(targetDir, { recursive: true, force: true })
      continue
    }

    const sourceDir = path.join(SKILLS_DIR, skillName)
    rmSync(targetDir, { recursive: true, force: true })
    cpSync(sourceDir, targetDir, { recursive: true })
  }

  const activeNames = existsSync(ACTIVE_SKILLS_DIR)
    ? readdirSync(ACTIVE_SKILLS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
    : []

  for (const skillName of activeNames) {
    if (!availableSet.has(skillName) || skillFlags[skillName] === false) {
      rmSync(path.join(ACTIVE_SKILLS_DIR, skillName), {
        recursive: true,
        force: true,
      })
    }
  }
}

function syncSkillFlags(): void {
  const availableNames = loadAvailableSkillDefinitions().map((skill) => skill.name)
  const availableSet = new Set(availableNames)

  for (const name of availableNames) {
    if (!(name in skillFlags)) {
      skillFlags[name] = true
    }
  }

  for (const name of Object.keys(skillFlags)) {
    if (!availableSet.has(name)) {
      delete skillFlags[name]
    }
  }
}

/** Skill 名 → 有効フラグ。デフォルトは全て ON。 */
export const skillFlags: Record<string, boolean> = {}

syncSkillFlags()
syncActiveSkillFiles()

/**
 * 現在 ON の Skill 名一覧を返す。
 * 要望 Form が「選択肢に出す Skill」を取得するのに使う。
 */
export function getEnabledSkillNames(): string[] {
  syncSkillFlags()
  return Object.entries(skillFlags)
    .filter(([, enabled]) => enabled)
    .map(([name]) => name)
}

/**
 * 特定 Skill の ON/OFF を切り替える。
 * ダッシュボード API（POST /skill-flags）から呼ばれる。
 * 不正な Skill 名は無視（ホワイトリスト制）。
 */
export function setSkillFlag(skillName: string, enabled: boolean): boolean {
  syncSkillFlags()
  if (!(skillName in skillFlags)) return false
  skillFlags[skillName] = enabled
  syncActiveSkillFiles()
  return true
}

/** 全 Skill を ON にリセット（デモ初期化用）。 */
export function resetSkillFlags(): void {
  syncSkillFlags()
  for (const name of Object.keys(skillFlags)) {
    skillFlags[name] = true
  }
  syncActiveSkillFiles()
}

export function getKnownSkillNames(): string[] {
  syncSkillFlags()
  return Object.keys(skillFlags).sort((a, b) => a.localeCompare(b))
}

export function getEnabledMcpServerNames(): string[] {
  const enabledServers = new Set<string>()
  for (const skill of loadEnabledSkillDefinitions()) {
    for (const serverName of skill.mcpServers) {
      enabledServers.add(serverName)
    }
  }

  return [...enabledServers].sort((a, b) => a.localeCompare(b))
}

export function getEnabledSkillNamesByMcpServer(serverName: string): string[] {
  return loadEnabledSkillDefinitions()
    .filter((skill) => skill.mcpServers.includes(serverName))
    .map((skill) => skill.name)
    .sort((a, b) => a.localeCompare(b))
}

export function getEnabledSkillsByMcpServer(): Record<string, string[]> {
  const grouped = new Map<string, string[]>()

  for (const skill of loadEnabledSkillDefinitions()) {
    for (const serverName of skill.mcpServers) {
      const current = grouped.get(serverName) ?? []
      current.push(skill.name)
      grouped.set(serverName, current)
    }
  }

  return Object.fromEntries(
    [...grouped.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([serverName, skillNames]) => [
        serverName,
        skillNames.sort((a, b) => a.localeCompare(b)),
      ]),
  )
}

export function getEnabledOptionalSkillGuidanceLines(
  alwaysEnabledServers: string[] = [],
): string[] {
  const alwaysEnabled = new Set(alwaysEnabledServers)

  return Object.entries(getEnabledSkillsByMcpServer())
    .filter(([serverName]) => !alwaysEnabled.has(serverName))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([serverName, skillNames]) => `${serverName}: ${skillNames.join(', ')}`)
}

export function getResolvedSkillsRoot(): string {
  return SKILLS_ROOT
}

export function getResolvedActiveSkillsRoot(): string {
  return ACTIVE_SKILLS_ROOT
}

export function syncRuntimeSkillFiles(): void {
  syncSkillFlags()
  syncActiveSkillFiles()
}

/**
 * Workspace の動的スキルパス resolver。
 * ON の Skill のディレクトリパス（`skills/<name>`）の配列を返す。
 * 全て OFF の場合は空配列（= Skill が1つも見えない）。
 *
 * ctx.requestContext 経由でリクエスト毎の上書きも可能（将来拡張）:
 *   - forceAllSkills: true → 全スキルディレクトリ('skills')を返す
 *   - disableAllSkills: true → [] を返す
 *   - enabledSkills: string[] → 指定 Skill のみ
 */
export function resolveDynamicSkillPaths(ctx?: {
  requestContext?: { entries?: () => IterableIterator<[string, unknown]> }
}): string[] {
  syncSkillFlags()
  const rc = Object.fromEntries(ctx?.requestContext?.entries?.() ?? [])

  const isTrue = (v: unknown) => v === 'true' || v === true
  if (isTrue(rc.forceAllSkills)) return ['skills']
  if (isTrue(rc.disableAllSkills)) return []
  if (rc.enabledSkills) {
    const raw = rc.enabledSkills
    const names = typeof raw === 'string'
      ? raw.split(',')
      : Array.isArray(raw) ? raw : []
    return names.map((n) => `skills/${n}`)
  }

  // デフォルト: skillFlags で ON のもの
  const enabled = getEnabledSkillNames()
  return enabled.length > 0 ? enabled.map((n) => `skills/${n}`) : []
}
