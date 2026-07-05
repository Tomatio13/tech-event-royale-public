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
 * ⚠️ POC9 改訂（訂正）: predict-attendance / detect-conflict は ES の蓄積データ
 *   を主入力とするため poc-app（ES Agent）側に移動した。本プロセス（Connect Agent）
 *   は connpass 取得専業となり、Skill ホワイトリストは **空**。
 *   将来的に connpass 生データに依存する Skill が追加されたらここに載せる。
 *
 * ✅ POC15 追加: density-map Skill を Connect Agent 向けに追加。
 *   connpass スナップショットから日×地域の密度を算出する運用者向け Skill。
 *   connpass 生データに依存する（第一段階は直叩き）ため Connect 側に配置。
 *   これにより Agent 進化ダッシュボードの適用先が ES Agent だけでなく
 *   Connect Agent にも広がる（POC15 §10）。
 */

const SKILLS_ROOT = resolveSkillsRoot()
const ACTIVE_SKILLS_ROOT = resolveActiveSkillsRoot()
const SKILLS_DIR = path.join(SKILLS_ROOT, 'skills')
const ACTIVE_SKILLS_DIR = path.join(ACTIVE_SKILLS_ROOT, 'skills')

function extractMetadataValue(frontmatter: string, key: string): string {
  const metadataBlock = frontmatter.match(/^metadata:\n((?:  .*\n?)*)/m)?.[1] ?? ''
  const match = metadataBlock.match(new RegExp(`^  ${key}:\\s*(.+)$`, 'm'))
  return match?.[1]?.trim() ?? ''
}

function loadAvailableSkillNames(): string[] {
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
        return targetAgent === 'poc-connect'
      })
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b))
  } catch {
    return []
  }
}

function ensureActiveSkillsDir(): void {
  mkdirSync(ACTIVE_SKILLS_DIR, { recursive: true })
}

function syncActiveSkillFiles(): void {
  ensureActiveSkillsDir()
  const availableNames = loadAvailableSkillNames()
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
  const availableNames = loadAvailableSkillNames()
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
