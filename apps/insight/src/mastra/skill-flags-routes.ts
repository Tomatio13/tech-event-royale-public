import type { ApiRoute } from '@mastra/core/server'
import {
  skillFlags,
  getEnabledSkillNames,
  getEnabledMcpServerNames,
  getEnabledSkillsByMcpServer,
  getResolvedActiveSkillsRoot,
  getKnownSkillNames,
  getResolvedSkillsRoot,
  setSkillFlag,
  resetSkillFlags,
  syncRuntimeSkillFiles,
} from './skill-flags'
import { refreshWorkspaceSkills } from './workspace'

const REQUIRE_INTERNAL_API_AUTH =
  process.env.NODE_ENV === 'production' ||
  process.env.REQUIRE_INTERNAL_API_AUTH === 'true'

/**
 * Skill ON/OFF 切替 API（POC7 Step6・O7）
 *
 * architecture.md §3.6.11 + POC7.md Appendix B 準拠。
 * ダッシュボード（要望 Form）から Skill の有効/無効を切り替える。
 *
 * ※ server.apiRoutes に登録。/api/... ではなくルート直下にマウントされる
 *    （GET /api/skill-flags ではなく GET /skill-flags が正しい）
 */

export const skillFlagsRoutes: ApiRoute[] = [
  // 現在の ON/OFF 状態一覧
  {
    path: '/skill-flags',
    method: 'GET',
    requiresAuth: REQUIRE_INTERNAL_API_AUTH,
    handler: async (c) => {
      syncRuntimeSkillFiles()
      await refreshWorkspaceSkills()
      return c.json({
        flags: skillFlags,
        enabled: getEnabledSkillNames(),
        enabledMcpServers: getEnabledMcpServerNames(),
        enabledSkillsByMcpServer: getEnabledSkillsByMcpServer(),
        knownSkills: getKnownSkillNames(),
        resolvedSkillsRoot: getResolvedSkillsRoot(),
        resolvedActiveSkillsRoot: getResolvedActiveSkillsRoot(),
      })
    },
  },
  // 全 Skill を ON にリセット
  {
    path: '/skill-flags/reset',
    method: 'POST',
    requiresAuth: REQUIRE_INTERNAL_API_AUTH,
    handler: async (c) => {
      resetSkillFlags()
      await refreshWorkspaceSkills()
      return c.json({
        flags: skillFlags,
        message: '全 Skill を ON にリセットしました',
        enabledMcpServers: getEnabledMcpServerNames(),
        enabledSkillsByMcpServer: getEnabledSkillsByMcpServer(),
        knownSkills: getKnownSkillNames(),
        resolvedSkillsRoot: getResolvedSkillsRoot(),
        resolvedActiveSkillsRoot: getResolvedActiveSkillsRoot(),
      })
    },
  },
  // 個別 Skill の ON/OFF 切替
  {
    path: '/skill-flags',
    method: 'POST',
    requiresAuth: REQUIRE_INTERNAL_API_AUTH,
    handler: async (c) => {
      const body = await c.req.json().catch(() => ({}))
      const { skillName, enabled } = body
      if (!skillName || typeof enabled !== 'boolean') {
        return c.json({ error: 'skillName と enabled が必要です' }, 400)
      }
      const ok = setSkillFlag(skillName, enabled)
      if (!ok) {
        return c.json({
          error: `不明な Skill 名: ${skillName}`,
          enabledMcpServers: getEnabledMcpServerNames(),
          enabledSkillsByMcpServer: getEnabledSkillsByMcpServer(),
          knownSkills: getKnownSkillNames(),
          resolvedSkillsRoot: getResolvedSkillsRoot(),
          resolvedActiveSkillsRoot: getResolvedActiveSkillsRoot(),
        }, 404)
      }
      await refreshWorkspaceSkills()
      return c.json({
        flags: skillFlags,
        message: `${skillName} を ${enabled ? 'ON' : 'OFF'} にしました`,
        enabledMcpServers: getEnabledMcpServerNames(),
        enabledSkillsByMcpServer: getEnabledSkillsByMcpServer(),
        knownSkills: getKnownSkillNames(),
        resolvedSkillsRoot: getResolvedSkillsRoot(),
        resolvedActiveSkillsRoot: getResolvedActiveSkillsRoot(),
      })
    },
  },
]
