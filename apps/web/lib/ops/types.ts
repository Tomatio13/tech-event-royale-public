/**
 * POC15: /ops 画面のデータ型。
 *
 * 3 要素（データ鮮度 / Skill状態 / 密度ヒートマップ）の
 * フロント用 shape。各 API route のレスポンス型と整合。
 */

// ============================================================
// 要素 1: データ鮮度（discovery_sync_log / discovery_events_snapshot）
// ============================================================
export type SyncStatus = {
  syncedAt: number | null; // 直近の同期時刻（epoch ms・無なら未同期）
  status: "success" | "failure" | "unknown";
  eventCount: number; // snapshot 件数
  durationMs: number | null;
  error?: string | null;
  warning?: string | null;
};

// ============================================================
// 要素 2: 稼働 Skill 状態（poc-app / poc-connect の /skill-flags）
// ============================================================
export type SkillFlagGroup = {
  agent: "es-agent" | "connect-agent";
  label: string;
  skills: Array<{ name: string; enabled: boolean }>;
  status?: "ok" | "unavailable";
};

// ============================================================
// 要素 3: 密度ヒートマップ（density-map Skill / /api/ops-density）
// ============================================================
export type DensityCell = {
  date: string;
  prefecture: string;
  count: number;
};

export type DensityReport = {
  period: { start: string; end: string };
  hotThreshold: number;
  totalEvents: number;
  matrix: Record<string, Record<string, number>>;
  hotCells: DensityCell[];
  coldCells: DensityCell[];
  reason: string | null;
  warning?: string | null;
  source?: "es" | "connpass";
};

// ============================================================
// 補助: Ask AI 需要サマリ（/api/ask-frequency）
// ============================================================
export type AskFrequencyEntry = {
  category:
    | "density"
    | "trend"
    | "conflict"
    | "location"
    | "search"
    | "recommendation"
    | "other";
  count: number;
  ratio: number;
  sampleQuery: string | null;
};

export type AskFrequencyReport = {
  windowMs: number;
  total: number;
  generatedAt: number;
  entries: AskFrequencyEntry[];
  topCategory: string | null;
  warning?: string | null;
};

// ============================================================
// FinOps（agent_metrics / /api/ops-finops）
// ============================================================
export type {
  FinOpsDailyBucket,
  FinOpsModelEntry,
  FinOpsReport,
  FinOpsSkillEntry,
} from "@/lib/es/agent-metrics";

// ============================================================
// 配信履歴（change_log）
// ============================================================
export type ChangeLogEntry = {
  change_id: string;
  triggered_by_request: string;
  summary: string;
  target: "poc-app" | "poc-connect";
  skill_name: string;
  pr_url: string;
  merged_at: string | null;
  deployed_at: string | null;
};
