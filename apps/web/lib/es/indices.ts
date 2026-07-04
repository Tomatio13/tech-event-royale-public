import type { Client } from "@elastic/elasticsearch";
import { getEsClient } from "./client";

/**
 * POC15: ES 4 インデックスの mapping 定義と初期化。
 *
 * 既存の events / participant_history（fetch_connpass.py が管理）とは別系統。
 * discovery 表示・運用者画面・DevOps ループに特化した新設インデックス群。
 *
 * 設計原則:
 *   - discovery_events_snapshot は connpass 生イベントに近い shape にし、
 *     既存の toDiscoveryEvent 変換ロジックをそのまま再利用できるようにする
 *   - sync_log / ask_logs / change_log は最小構成
 */

function readIndexName(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : fallback;
}

export const INDEX = {
  get eventsSnapshot() {
    return readIndexName(
      "DISCOVERY_EVENTS_INDEX",
      "discovery_events_snapshot",
    );
  },
  get syncLog() {
    return readIndexName("DISCOVERY_SYNC_LOG_INDEX", "discovery_sync_log");
  },
  get askLogs() {
    return "ask_logs";
  },
  get changeLog() {
    return "change_log";
  },
  get agentMetrics() {
    return "agent_metrics";
  },
} as const;

type EsMapping = NonNullable<
  Parameters<Client["indices"]["create"]>[0]["mappings"]
>;

/**
 * discovery_events_snapshot の mapping。
 *
 * connpass 生イベントに近い shape にする（id/title/place/address 等）。
 * ただし正規化済みフィールド（prefecture/area/tags_inferred/snapshot_at）も併せ持つ。
 * toDiscoveryEvent() はこれを読んで DiscoveryEvent を組み立てる。
 */
const eventsSnapshotMapping: EsMapping = {
  properties: {
    event_id: { type: "keyword" },
    title: { type: "text", fields: { keyword: { type: "keyword" } } },
    url: { type: "keyword" },
    catch_copy: { type: "text" },
    description_plain: { type: "text" },
    organizer: { type: "keyword" },
    place: { type: "text", fields: { keyword: { type: "keyword" } } },
    address: { type: "text" },
    prefecture: { type: "keyword" },
    area: { type: "keyword" },
    started_at: { type: "date" },
    updated_at: { type: "date" },
    accepted: { type: "integer" },
    waiting: { type: "integer" },
    limit: { type: "integer" },
    lat: { type: "double" },
    lon: { type: "double" },
    tags_inferred: { type: "keyword" },
    snapshot_at: { type: "date" },
  },
};

const syncLogMapping: EsMapping = {
  properties: {
    synced_at: { type: "date" },
    status: { type: "keyword" }, // success | failure
    event_count: { type: "integer" },
    duration_ms: { type: "integer" },
    error: { type: "text" },
  },
};

const askLogsMapping: EsMapping = {
  properties: {
    query: { type: "text" },
    category: { type: "keyword" }, // density | trend | conflict | other
    timestamp: { type: "date" },
    session_id: { type: "keyword" },
  },
};

const changeLogMapping: EsMapping = {
  properties: {
    change_id: { type: "keyword" },
    triggered_by_request: { type: "keyword" },
    summary: { type: "text" },
    target: { type: "keyword" }, // poc-app | poc-connect
    skill_name: { type: "keyword" },
    pr_url: { type: "keyword" },
    merged_at: { type: "date" },
    deployed_at: { type: "date" },
  },
};

/**
 * agent_metrics: エージェント呼び出しごとの FinOps 計測（トークン量・所要時間・使用 Skill）。
 * /ops の FinOps セクションが日次集計して表示する。
 */
const agentMetricsMapping: EsMapping = {
  properties: {
    timestamp: { type: "date" },
    source: { type: "keyword" }, // chat | discovery-ask | chat-direct-skill
    model: { type: "keyword" },
    input_tokens: { type: "integer" },
    output_tokens: { type: "integer" },
    total_tokens: { type: "integer" },
    duration_ms: { type: "integer" },
    skills: { type: "keyword" },
    status: { type: "keyword" }, // ok | fallback | error
  },
};

/**
 * 全インデックスを未存在なら作成する（幂等）。
 * 同期ジョブ初回起動時や、開発環境の再セットアップで使う。
 * 既存インデックスは上書きしない。
 */
export async function ensureIndices(): Promise<void> {
  const client = getEsClient();
  const definitions: Record<string, EsMapping> = {
    [INDEX.eventsSnapshot]: eventsSnapshotMapping,
    [INDEX.syncLog]: syncLogMapping,
    [INDEX.askLogs]: askLogsMapping,
    [INDEX.changeLog]: changeLogMapping,
    [INDEX.agentMetrics]: agentMetricsMapping,
  };
  for (const [name, mappings] of Object.entries(definitions)) {
    const exists = await client.indices.exists({ index: name });
    if (exists) continue;
    await client.indices.create({ index: name, mappings });
  }
}
