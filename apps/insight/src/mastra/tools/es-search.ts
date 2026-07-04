import { createTool } from '@mastra/core/tools'
import { z } from 'zod'

/**
 * ES 検索ツール（PoC 用ローカル実装）
 *
 * architecture.md §3.4.2 の Elasticsearch MCP の役割を、
 * PoC では fetch ベースのローカルツールで代用する。
 * 本番は公式 Elasticsearch MCP に差し替え（POC.md §8）。
 * イベント一覧は started_at の降順を既定とし、新しいイベントを先頭に返す。
 *
 * 現行 API（embedded docs docs-agents-using-tools.md 準拠）:
 *   execute: async inputData => { ... }  （context 経由ではない）
 */

const ES_URL = process.env.ES_URL ?? 'http://localhost:9200'
const ES_API_KEY = process.env.ES_API_KEY

function esHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    ...(ES_API_KEY ? { Authorization: `ApiKey ${ES_API_KEY}` } : {}),
  }
}

export const esSearchTool = createTool({
  id: 'es-search',
  description:
    'Elasticsearch の events インデックスをキーワード検索し、IT イベントの一覧（タイトル・参加者数・主催・タグ）を返す',
  inputSchema: z.object({
    query: z.string().describe('検索キーワード（例: AI, DevOps, ゲーム）'),
    size: z.number().optional().default(5).describe('取得件数'),
  }),
  outputSchema: z.object({
    total: z.number(),
    hits: z.array(
      z.object({
        event_id: z.number(),
        title: z.string(),
        owner_group: z.string(),
        is_findy: z.boolean(),
        accepted: z.number(),
        tags: z.array(z.string()),
      }),
    ),
  }),
  execute: async inputData => {
    const { query, size } = inputData

    const res = await fetch(`${ES_URL}/events/_search`, {
      method: 'POST',
      headers: esHeaders(),
      body: JSON.stringify({
        size,
        sort: [{ started_at: { order: 'desc' } }],
        query: {
          multi_match: {
            query,
            fields: ['title^2', 'tags'],
          },
        },
      }),
    })

    if (!res.ok) {
      throw new Error(`ES search failed: ${res.status} ${await res.text()}`)
    }

    const json: any = await res.json()
    const hits = (json.hits?.hits ?? []).map((h: any) => h._source)

    return {
      total: json.hits?.total?.value ?? 0,
      hits,
    }
  },
})
