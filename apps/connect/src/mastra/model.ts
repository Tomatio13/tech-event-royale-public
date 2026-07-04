import type { MastraModelConfig } from "@mastra/core/llm";
import { readCompactEnv } from "./env";

/**
 * LLM モデル解決ヘルパ（.env で provider 切替可能）
 *
 * PROVIDER=google (デフォルト)
 *   - GOOGLE_API_KEY を使用
 *   - 'google/<MODEL>' 文字列を返す（model router 経由で解決）
 *
 * PROVIDER=openai-compatible
 *   - BASE_URL / API_KEY を使用
 *   - OpenAICompatibleConfig オブジェクトを返す
 *     （任意の OpenAI 互換エンドポイント: OpenAI / Ollama / vLLM / 各種 API 等）
 *
 * model フィールドは OpenAICompatibleConfig を直接受け付けるため、
 * 追加パッケージ不要（@mastra/core の組み込み機能）。
 */
export function resolveModel(): MastraModelConfig {
  const provider = process.env.PROVIDER ?? "google";
  const model = readCompactEnv("MODEL", "gemini-3.1-flash-lite");

  if (provider === "openai-compatible") {
    return {
      id: `openai-compatible/${model}`,
      url: process.env.BASE_URL,
      apiKey: process.env.API_KEY,
    };
  }

  // google（従来通り GOOGLE_API_KEY を使用）
  return `google/${model}`;
}
