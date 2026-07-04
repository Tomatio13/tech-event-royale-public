"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { MarkDownRenderer } from "@openuidev/react-ui";
import { buildAskContext } from "@/lib/discovery/ask/context";
import { chooseAskProvider } from "@/lib/discovery/ask/delegation";
import {
  askProviderOptions,
  askProviders,
} from "@/lib/discovery/ask/providers";
import type {
  AskProviderId,
  DiscoveryAskMessage,
  AskProviderRuntimeSnapshot,
} from "@/lib/discovery/ask/types";
import type { DiscoveryEvent } from "@/lib/discovery/types";
import type { DiscoverySort } from "@/lib/discovery/viewModel";

type DiscoveryAskPanelProps = {
  events: DiscoveryEvent[];
  query: string;
  activeFilters: string[];
  sort: DiscoverySort;
  source: "es" | "connpass" | "mock" | null;
  warning: string | null;
};

const examplePrompts = [
  "いま注目すべきイベントは？",
  "次に足す検索語を教えて",
] as const;

export function DiscoveryAskPanel({
  events,
  query,
  activeFilters,
  sort,
  source,
  warning,
}: DiscoveryAskPanelProps) {
  const [providerId, setProviderId] = useState<AskProviderId>("browserLocal");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const provider = askProviders[providerId];
  const [runtimeSnapshot, setRuntimeSnapshot] =
    useState<AskProviderRuntimeSnapshot | null>(
      provider.getRuntimeSnapshot?.() ?? null,
    );
  const [activeProviderLabel, setActiveProviderLabel] = useState(
    provider.label,
  );
  const [autoPromptRan, setAutoPromptRan] = useState(false);
  const [messages, setMessages] = useState<DiscoveryAskMessage[]>([]);

  const askContext = useMemo(
    () =>
      buildAskContext({
        events,
        query,
        activeFilters,
        sort,
        source: source ?? "mock",
      }),
    [activeFilters, events, query, sort, source],
  );

  useEffect(() => {
    setRuntimeSnapshot(provider.getRuntimeSnapshot?.() ?? null);
    setActiveProviderLabel(provider.label);
  }, [provider]);

  useEffect(() => {
    let active = true;

    if (!provider.prepare) {
      return undefined;
    }

    const pending = provider.prepare(askContext);
    setRuntimeSnapshot(provider.getRuntimeSnapshot?.() ?? null);

    void pending
      .then((snapshot) => {
        if (!active) {
          return;
        }
        setRuntimeSnapshot(snapshot);
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setRuntimeSnapshot(provider.getRuntimeSnapshot?.() ?? null);
      });

    return () => {
      active = false;
    };
  }, [askContext, provider]);

  const runAutoPrompt = useEffectEvent(() => {
    setAutoPromptRan(true);
    void submitPrompt(examplePrompts[0]);
  });

  useEffect(() => {
    if (autoPromptRan || loading || events.length === 0) {
      return;
    }
    if (typeof window === "undefined") {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("qa_autorun") !== "1") {
      return;
    }

    runAutoPrompt();
  }, [autoPromptRan, events.length, loading]);

  async function submitPrompt(rawPrompt: string) {
    const prompt = rawPrompt.trim();
    if (!prompt || loading) {
      return;
    }

    const decision = chooseAskProvider({
      selectedProviderId: providerId,
      prompt,
      context: askContext,
    });
    const effectiveProvider = askProviders[decision.providerId];
    setActiveProviderLabel(effectiveProvider.label);

    const userMessage: DiscoveryAskMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: prompt,
    };

    setDraft("");
    setMessages((current) => [...current, userMessage]);
    setLoading(true);

    try {
      const result = await effectiveProvider.answer(prompt, askContext);
      setRuntimeSnapshot(
        result.runtime ?? effectiveProvider.getRuntimeSnapshot?.() ?? null,
      );
      setMessages((current) => [
        ...current,
        ...(decision.delegated && decision.reason
          ? [
              {
                id: `assistant-routing-${Date.now()}`,
                role: "assistant" as const,
                content: decision.reason,
              },
            ]
          : []),
        {
          id: `assistant-${Date.now()}`,
          role: "assistant",
          content: result.content,
          citations: result.citations,
          providerLabel: result.providerLabel,
        },
      ]);
    } catch (error: unknown) {
      setMessages((current) => [
        ...current,
        {
          id: `assistant-error-${Date.now()}`,
          role: "assistant",
          content:
            error instanceof Error
              ? `解析に失敗しました: ${error.message}`
              : "解析に失敗しました。",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-[30px] border border-slate-800 bg-[linear-gradient(180deg,#020617_0%,#0b1120_100%)] p-4 text-white shadow-[0_28px_80px_rgba(15,23,42,0.18)] sm:p-5">
      <div className="rounded-[24px] border border-white/8 bg-white/[0.03] p-5">
        <div className="flex flex-col gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-sky-200/70">
            Ask AI
            </p>
            <div className="mt-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="max-w-[16rem] text-[22px] font-semibold leading-[1.12] tracking-[-0.04em] text-white sm:text-[24px]">
                  イベントを読み解く
                </h2>
                <p className="mt-3 max-w-[22rem] text-sm leading-6 text-slate-300">
                  要約、比較、次の検索語提案を、この画面の結果だけで返します。
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-white/10 bg-slate-800/90 px-3 py-1 text-xs font-semibold text-slate-100">
              {source}
            </span>
            <span className="rounded-full border border-white/10 bg-slate-800/90 px-3 py-1 text-xs font-semibold text-slate-100">
              {events.length} events
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-[20px] border border-white/8 bg-slate-900/70 p-2">
            {askProviderOptions.map((option) => {
              const active = option.id === providerId;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setProviderId(option.id)}
                  disabled={loading}
                  className={`rounded-[14px] px-3 py-2 text-left transition ${
                    active
                      ? "bg-white text-slate-950 shadow-[0_10px_24px_rgba(255,255,255,0.08)]"
                      : "text-slate-300 hover:bg-white/6"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.18em]">
                    {option.shortLabel}
                  </p>
                  <p className={`mt-1 text-[11px] leading-4 ${active ? "text-slate-600" : "text-slate-400"}`}>
                    {option.description}
                  </p>
                </button>
              );
            })}
          </div>

          <form
            className="rounded-[20px] border border-white/8 bg-transparent"
            onSubmit={(event) => {
              event.preventDefault();
              void submitPrompt(draft);
            }}
          >
            <div className="flex items-center justify-end gap-3">
              {messages.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  disabled={loading}
                  className="text-xs font-semibold text-slate-400 transition hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  クリア
                </button>
              ) : null}
            </div>
            <textarea
              id="discovery-ask"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="例: 今の検索結果で最初に見るべきイベントは？"
              disabled={loading || events.length === 0}
              rows={5}
              className="mt-3 min-h-36 w-full resize-none rounded-[22px] border border-white/10 bg-white px-4 py-4 text-[15px] font-medium text-slate-900 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
            />
            <div className="mt-3">
              <button
                type="submit"
                disabled={loading || !draft.trim() || events.length === 0}
                className="w-full rounded-full bg-white px-6 py-3 text-sm font-semibold text-slate-950 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? "解析中..." : "質問する"}
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-2">
            {examplePrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void submitPrompt(prompt)}
                disabled={loading || events.length === 0}
                className="rounded-full border border-white/8 bg-white/[0.04] px-3 py-2 text-left text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {prompt}
              </button>
            ))}
          </div>

          {messages.length > 0 || loading ? (
            <div className="border-t border-white/8 pt-4">
              <div className="space-y-3">
                {messages.map((message) => {
                  const isUser = message.role === "user";
                  return (
                    <div
                      key={message.id}
                      className={`rounded-[22px] px-4 py-4 ${
                        isUser
                          ? "bg-stone-50 text-slate-900"
                          : "border border-white/8 bg-slate-800/92 text-white"
                      }`}
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] opacity-55">
                        {isUser ? "You" : message.providerLabel ?? "Ask AI"}
                      </p>
                      <div className="mt-2 break-words text-sm leading-7 [&_a]:break-all [&_p]:break-words [&_li]:break-words">
                        {isUser ? (
                          <p className="whitespace-pre-line">{message.content}</p>
                        ) : (
                          <MarkDownRenderer textMarkdown={message.content} />
                        )}
                      </div>
                      {message.compareResults && message.compareResults.length > 0 ? (
                        <div className="mt-4 grid gap-3 md:grid-cols-2">
                          {message.compareResults.map((result) => (
                            <div
                              key={`${message.id}-${result.providerId}`}
                              className="rounded-[18px] border border-white/8 bg-slate-900/85 px-4 py-4"
                            >
                              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400">
                                {result.providerLabel}
                              </p>
                              <div className="mt-2 break-words text-sm leading-7 [&_a]:break-all [&_p]:break-words [&_li]:break-words">
                                <MarkDownRenderer textMarkdown={result.content} />
                              </div>
                              {result.citations && result.citations.length > 0 ? (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  {result.citations.slice(0, 3).map((citation) => (
                                    <a
                                      key={`${message.id}-${result.providerId}-${citation.url}`}
                                      href={citation.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-slate-100 transition hover:bg-white/16"
                                    >
                                      {citation.title}
                                    </a>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                      {message.citations && message.citations.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {message.citations.slice(0, 3).map((citation) => (
                            <a
                              key={`${message.id}-${citation.url}`}
                              href={citation.url}
                              target="_blank"
                              rel="noreferrer"
                              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                                isUser
                                  ? "bg-slate-200 text-slate-700 hover:bg-slate-300"
                                  : "bg-white/10 text-slate-100 hover:bg-white/16"
                              }`}
                            >
                              {citation.title}
                            </a>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                {loading ? (
                  <div className="rounded-[18px] border border-white/8 bg-slate-800/80 px-4 py-3 text-sm text-slate-200">
                    {runtimeSnapshot?.state === "loading-model"
                      ? `${activeProviderLabel} がモデルをロード中です...`
                      : runtimeSnapshot?.state === "warming-up"
                        ? `${activeProviderLabel} が warm up 中です...`
                        : `${activeProviderLabel} が表示中イベントを解析中です...`}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {warning ? (
            <p className="text-xs leading-5 text-amber-200/90">{warning}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
