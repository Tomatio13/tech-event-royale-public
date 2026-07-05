import { existsSync } from 'node:fs'
import path from 'node:path'
import { resolveActiveSkillsRoot } from './skills-root'

type ExecuteCommandArgs = {
  command?: unknown;
  cwd?: unknown;
}

function hasShellMeta(value: string): boolean {
  return /[;&|`$><]/.test(value)
}

function isPlainToken(value: string): boolean {
  return value.length > 0 && !hasShellMeta(value)
}

function areAllowedArgs(tokens: string[]): boolean {
  for (const token of tokens) {
    if (!isPlainToken(token)) return false
  }
  return true
}

function isAllowedSkillScriptPath(scriptPath: string): boolean {
  if (!/^skills\/[a-z0-9-]+\/scripts\/[^/]+\.py$/i.test(scriptPath)) return false

  const activeSkillsRoot = resolveActiveSkillsRoot()
  const absolutePath = path.resolve(activeSkillsRoot, scriptPath)
  const skillsRoot = path.resolve(activeSkillsRoot, 'skills')
  const relativePath = path.relative(skillsRoot, absolutePath)

  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) return false
  return existsSync(absolutePath)
}

export function isAllowedWorkspaceCommand(args: ExecuteCommandArgs): boolean {
  const command = typeof args.command === 'string' ? args.command.trim() : ''
  const cwd = typeof args.cwd === 'string' ? args.cwd.trim() : ''

  if (!command) return false
  if (cwd) return false
  if (hasShellMeta(command)) return false

  const tokens = command.split(/\s+/).filter(Boolean)
  if (tokens.length < 2) return false
  if (tokens[0] !== 'python3') return false

  const scriptPath = tokens[1] ?? ''
  if (!isAllowedSkillScriptPath(scriptPath)) return false

  return areAllowedArgs(tokens.slice(2))
}
