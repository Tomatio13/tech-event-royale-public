"use client";

import { Renderer, type Library, type ParseResult, type OpenUIError } from "@openuidev/react-lang";
import { useThread, type AssistantMessage } from "@openuidev/react-headless";
import { MarkDownRenderer } from "@openuidev/react-ui";
import { useMemo, useState } from "react";
import {
  initialRenderState,
  nextRenderStateFromError,
  nextRenderStateFromParse,
  separateContentAndContext,
  shouldRenderMarkdownFallback,
  type RenderState,
} from "@/lib/assistantRenderState";
import { useSessionAvatarElement } from "@/lib/useSessionAvatar";

type Props = {
  message: AssistantMessage;
  library: Library;
};

type FallbackRendererProps = {
  content: string;
  fallbackMarkdown: string;
  isStreaming: boolean;
  library: Library;
};

function FallbackRenderer({
  content,
  fallbackMarkdown,
  isStreaming,
  library,
}: FallbackRendererProps) {
  const [renderState, setRenderState] = useState<RenderState>(() => initialRenderState(content));

  if (shouldRenderMarkdownFallback({ isStreaming, renderState })) {
    return <MarkDownRenderer textMarkdown={fallbackMarkdown} />;
  }

  return (
    <Renderer
      response={content}
      library={library}
      isStreaming={isStreaming}
      onParseResult={(result: ParseResult | null) => {
        setRenderState((current) =>
          nextRenderStateFromParse({
            isStreaming,
            hasRoot: Boolean(result?.root),
            current,
          }),
        );
      }}
      onError={(errors: OpenUIError[]) => {
        setRenderState((current) =>
          nextRenderStateFromError({
            isStreaming,
            errorCount: errors.length,
            current,
          }),
        );
      }}
    />
  );
}

export function ResilientAssistantMessage({ message, library }: Props) {
  const messages = useThread((state) => state.messages);
  const isRunning = useThread((state) => state.isRunning);
  /*
   * セッション（スレッド）別アバター（POC10 Phase 1）。
   * このコンポーネントは ChatProvider 内（assistantMessage レンダープロップ）で
   * 動くため、useThreadList を安全に呼べる。同一スレッドは同一アバター。
   */
  const sessionAvatar = useSessionAvatarElement(36);

  const isStreaming = useMemo(() => {
    if (!isRunning) return false;

    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const current = messages[index];
      if (current?.role === "assistant") {
        return current.id === message.id;
      }
    }

    return false;
  }, [isRunning, messages, message.id]);

  const { content } = useMemo(
    () => separateContentAndContext(typeof message.content === "string" ? message.content : ""),
    [message.content],
  );

  const fallbackMarkdown =
    content.trim() || "応答を描画できなかったため、内容を表示できませんでした。";
  const renderKey = `${message.id}:${message.content ?? ""}`;

  return (
    <div className="flex items-start gap-3">
      {/* セッション別 humation アバター（吹き出しアイコン） */}
      <div className="mt-1 shrink-0 overflow-hidden rounded-full bg-slate-100">
        {sessionAvatar}
      </div>
      <div className="min-w-0 flex-1">
        <FallbackRenderer
          key={renderKey}
          content={content}
          fallbackMarkdown={fallbackMarkdown}
          isStreaming={isStreaming}
          library={library}
        />
      </div>
    </div>
  );
}
