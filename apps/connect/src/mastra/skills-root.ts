import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path, { resolve } from 'node:path'

function hasSkillsDir(basePath: string): boolean {
  return existsSync(path.join(basePath, 'skills'))
}

function buildAncestorCandidates(startDir: string): string[] {
  const candidates: string[] = []
  let current = resolve(startDir)

  while (true) {
    candidates.push(
      path.join(current, 'apps/planner/skills-repo'),
      path.join(current, 'planner/skills-repo'),
      path.join(current, 'skills-repo'),
    )
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }

  return candidates
}

export function resolveSkillsRoot(): string {
  const envPath = process.env.SKILLS_ROOT
  if (envPath && hasSkillsDir(envPath)) return envPath

  const moduleDir = path.dirname(fileURLToPath(import.meta.url))

  const candidates = [
    '/app/skills-repo',
    ...buildAncestorCandidates(moduleDir),
    ...buildAncestorCandidates(process.cwd()),
  ]

  for (const candidate of candidates) {
    if (hasSkillsDir(candidate)) return candidate
  }

  return resolve(process.cwd(), 'apps/planner/skills-repo')
}

export function resolveActiveSkillsRoot(): string {
  const envPath = process.env.ACTIVE_SKILLS_ROOT
  if (envPath) return envPath

  return path.join(resolveSkillsRoot(), '.active-skills', 'poc-connect')
}
