export type RenderState = "pending" | "renderable" | "fallback";

export function separateContentAndContext(raw: string): {
  content: string;
  contextString: string | null;
} {
  const contextMatch = raw.match(/<context>([\s\S]*)<\/context>\s*$/);
  let content = raw;
  let contextString: string | null = null;

  if (contextMatch) {
    contextString = contextMatch[1] ?? null;
    content = raw.slice(0, contextMatch.index).trimEnd();
  }

  const contentMatch = content.match(/^<content[^>]*>([\s\S]*)<\/content>\s*$/);
  if (contentMatch) {
    content = contentMatch[1] ?? content;
  }

  return { content, contextString };
}

export function initialRenderState(content: string): RenderState {
  return content.trim() ? "pending" : "fallback";
}

export function nextRenderStateFromParse(params: {
  isStreaming: boolean;
  hasRoot: boolean;
  current: RenderState;
}): RenderState {
  const { isStreaming, hasRoot, current } = params;
  if (isStreaming) return current;
  return hasRoot ? "renderable" : "fallback";
}

export function nextRenderStateFromError(params: {
  isStreaming: boolean;
  errorCount: number;
  current: RenderState;
}): RenderState {
  const { isStreaming, errorCount, current } = params;
  if (isStreaming || errorCount === 0) return current;
  return "fallback";
}

export function shouldRenderMarkdownFallback(params: {
  isStreaming: boolean;
  renderState: RenderState;
}): boolean {
  return !params.isStreaming && params.renderState === "fallback";
}
