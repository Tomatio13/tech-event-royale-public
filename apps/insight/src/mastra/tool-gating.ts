import type { Tool } from '@mastra/core/tools'

type ToolMap = Record<string, Tool>

type FilterOptions = {
  alwaysEnabledServers: string[]
  enabledOptionalServers: string[]
}

/**
 * MCP metadata に基づいて、Agent に見せる Tool 群をサーバ単位で絞る。
 * 基本サーバ（例: elasticsearch）は常時公開し、任意サーバ（例: transit）は
 * 有効 Skill metadata の宣言があるときだけ公開する。
 */
export function filterToolsByMcpServer(
  tools: ToolMap,
  options: FilterOptions,
): ToolMap {
  const alwaysEnabled = new Set(options.alwaysEnabledServers)
  const enabledOptional = new Set(options.enabledOptionalServers)

  return Object.fromEntries(
    Object.entries(tools).filter(([, tool]) => {
      const serverName = tool.mcpMetadata?.serverName
      if (!serverName) return true
      return alwaysEnabled.has(serverName) || enabledOptional.has(serverName)
    }),
  )
}
