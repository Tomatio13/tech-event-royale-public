/**
 * Mastra Agent generate レスポンスからトークン使用量とモデル名を防御的に抽出する。
 *
 * Mastra 1.x の usage は AI SDK 由来の { inputTokens, outputTokens, totalTokens }。
 * ただし provider/バージョンにより
 *   - promptTokens / completionTokens（旧形式）
 *   - inputTokens: { total, ... }（V3 モデルの nested raw）
 * が返ることがあるため、すべて許容して数値へ潰す。
 */

export type AgentUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

function toTokenCount(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }
  if (value && typeof value === "object") {
    const total = (value as { total?: unknown }).total;
    if (typeof total === "number" && Number.isFinite(total)) {
      return Math.max(0, Math.round(total));
    }
  }
  return 0;
}

function parseUsageObject(value: unknown): AgentUsage | null {
  if (!value || typeof value !== "object") return null;
  const usage = value as Record<string, unknown>;

  const inputTokens =
    toTokenCount(usage.inputTokens) || toTokenCount(usage.promptTokens);
  const outputTokens =
    toTokenCount(usage.outputTokens) || toTokenCount(usage.completionTokens);
  const totalTokens =
    toTokenCount(usage.totalTokens) || inputTokens + outputTokens;

  if (inputTokens === 0 && outputTokens === 0 && totalTokens === 0) {
    return null;
  }
  return { inputTokens, outputTokens, totalTokens };
}

export function extractMastraAgentUsage(data: unknown): AgentUsage | null {
  if (!data || typeof data !== "object") return null;
  const response = data as {
    usage?: unknown;
    totalUsage?: unknown;
    response?: { usage?: unknown };
  };

  return (
    parseUsageObject(response.totalUsage) ??
    parseUsageObject(response.usage) ??
    parseUsageObject(response.response?.usage)
  );
}

export function extractMastraAgentModel(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const response = data as {
    model?: unknown;
    modelId?: unknown;
    response?: { modelId?: unknown; model?: unknown };
  };

  for (const candidate of [
    response.modelId,
    response.model,
    response.response?.modelId,
    response.response?.model,
  ]) {
    if (typeof candidate === "string" && candidate.trim()) {
      // "google/gemini-3.5-flash" → "gemini-3.5-flash"
      return candidate.trim().split("/").pop() ?? candidate.trim();
    }
  }
  return null;
}
