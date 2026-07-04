import { toEventBrief } from "@/lib/discovery/ask/context";
import {
  buildStructuredPromptAnswer,
  selectPromptAnswerCitations,
} from "@/lib/discovery/ask/providers/browserLocalPrompt";
import {
  buildRuntimeSnapshot,
  inspectBrowserLocalRuntime,
} from "@/lib/discovery/ask/runtime";
import type {
  AskProvider,
  DiscoveryAskCitation,
  DiscoveryAskContext,
  DiscoveryAskResult,
} from "@/lib/discovery/ask/types";
import { buildCurrentDatePromptContext } from "@/lib/currentDateContext";

function capacityRate(accepted: number, capacity: number) {
  return capacity === 0 ? 0 : accepted / capacity;
}

function formatAccepted(accepted: number, capacity: number) {
  return `${accepted}人/${capacity}人`;
}

function matchesPrompt(prompt: string, value: string) {
  return value.toLowerCase().includes(prompt.toLowerCase());
}

function scopeEvents(context: DiscoveryAskContext, prompt: string) {
  let events = context.events;

  const narrowingTerms = [
    "東京",
    "大阪",
    "横浜",
    "神奈川",
    "Google",
    "Findy",
    "AI",
    "DevOps",
    "SRE",
    "Cloud",
    "オンライン",
  ];

  for (const term of narrowingTerms) {
    if (!prompt.includes(term)) {
      continue;
    }

    const scoped = events.filter((event) =>
      [
        event.title,
        event.organizer,
        event.area,
        event.place ?? "",
        event.address ?? "",
        ...event.tags,
      ].some((value) => matchesPrompt(term, value)),
    );
    if (scoped.length > 0) {
      events = scoped;
    }
  }

  return events;
}

function buildCitation(event: DiscoveryAskContext["events"][number]): DiscoveryAskCitation {
  return {
    title: event.title,
    url: event.url,
  };
}

function topEventsByRecommendation(context: DiscoveryAskContext, prompt: string) {
  return [...scopeEvents(context, prompt)].sort(
    (a, b) => b.score + b.delta30m - (a.score + a.delta30m),
  );
}

function buildOverviewAnswer(context: DiscoveryAskContext, prompt: string) {
  const ranked = topEventsByRecommendation(context, prompt);
  const top = ranked.slice(0, 3);

  if (top.length === 0) {
    return {
      content: [
        "表示中のイベントに一致する候補がありません。",
        "検索語かフィルタを少し緩めると、Ask AI の説明対象も増やせます。",
      ].join("\n"),
      citations: [],
    };
  }

  const lead = top[0];
  const summary = [
    `いま最初に見るなら ${lead.title} です。`,
    `${lead.organizer} 主催、${lead.area}、${lead.startDate}。参加者は ${formatAccepted(
      lead.accepted,
      lead.capacity,
    )} で、直近伸びは +${lead.delta30m} です。`,
    "",
    "次点候補:",
    ...top.slice(1).map(
      (event) =>
        `- ${event.title} (${event.area}, ${formatAccepted(
          event.accepted,
          event.capacity,
        )}, 更新 ${event.updatedAt})`,
    ),
  ];

  return {
    content: summary.join("\n"),
    citations: top.map(buildCitation),
  };
}

function buildRecentAnswer(context: DiscoveryAskContext, prompt: string) {
  const ranked = [...scopeEvents(context, prompt)].sort(
    (a, b) => b.updatedAtSortKey - a.updatedAtSortKey,
  );
  const top = ranked.slice(0, 3);

  return {
    content:
      top.length === 0
        ? "更新対象のイベントが見つかりませんでした。"
        : [
            "更新が新しい順に見ると次の3件です。",
            ...top.map(
              (event, index) =>
                `${index + 1}. ${event.title} / 更新 ${event.updatedAt} / ${event.area} / ${formatAccepted(
                  event.accepted,
                  event.capacity,
                )}`,
            ),
          ].join("\n"),
    citations: top.map(buildCitation),
  };
}

function buildCapacityAnswer(context: DiscoveryAskContext, prompt: string) {
  const ranked = [...scopeEvents(context, prompt)].sort(
    (a, b) =>
      capacityRate(b.accepted, b.capacity) - capacityRate(a.accepted, a.capacity),
  );
  const top = ranked.slice(0, 3);

  return {
    content:
      top.length === 0
        ? "満員率を比較できるイベントがありません。"
        : [
            "満員に近い順では次の候補が強いです。",
            ...top.map((event, index) => {
              const percent = Math.round(
                capacityRate(event.accepted, event.capacity) * 100,
              );
              const remaining = Math.max(event.capacity - event.accepted, 0);
              return `${index + 1}. ${event.title} / 満員率 ${percent}% / 残り ${remaining}席 / ${event.area}`;
            }),
          ].join("\n"),
    citations: top.map(buildCitation),
  };
}

function buildComparisonAnswer(context: DiscoveryAskContext, prompt: string) {
  const visible = scopeEvents(context, prompt);

  const google = visible.filter((event) =>
    [event.title, event.organizer, ...event.tags]
      .join(" ")
      .toLowerCase()
      .includes("google"),
  );
  const findy = visible.filter((event) =>
    [event.title, event.organizer, ...event.tags]
      .join(" ")
      .toLowerCase()
      .includes("findy"),
  );
  const tokyo = visible.filter((event) => event.area.includes("東京"));
  const osaka = visible.filter((event) => event.area.includes("大阪"));

  if (prompt.includes("Google") && prompt.includes("Findy")) {
    return {
      content: [
        "Google と Findy を表示中イベントだけで比べると、次の差があります。",
        `- Google系: ${google.length}件`,
        `- Findy系: ${findy.length}件`,
        google[0]
          ? `- Google系の代表: ${google[0].title} (${formatAccepted(
              google[0].accepted,
              google[0].capacity,
            )})`
          : "- Google系の代表: 該当なし",
        findy[0]
          ? `- Findy系の代表: ${findy[0].title} (${formatAccepted(
              findy[0].accepted,
              findy[0].capacity,
            )})`
          : "- Findy系の代表: 該当なし",
      ].join("\n"),
      citations: [google[0], findy[0]].filter(Boolean).map(buildCitation),
    };
  }

  if (prompt.includes("東京") && prompt.includes("大阪")) {
    return {
      content: [
        "東京と大阪を表示中イベントだけで比べると、東京の件数が多く選択肢が広いです。",
        `- 東京: ${tokyo.length}件`,
        `- 大阪: ${osaka.length}件`,
        tokyo[0]
          ? `- 東京の先頭候補: ${tokyo[0].title} (${formatAccepted(
              tokyo[0].accepted,
              tokyo[0].capacity,
            )})`
          : "- 東京の先頭候補: 該当なし",
        osaka[0]
          ? `- 大阪の先頭候補: ${osaka[0].title} (${formatAccepted(
              osaka[0].accepted,
              osaka[0].capacity,
            )})`
          : "- 大阪の先頭候補: 該当なし",
      ].join("\n"),
      citations: [tokyo[0], osaka[0]].filter(Boolean).map(buildCitation),
    };
  }

  const top = topEventsByRecommendation(context, prompt).slice(0, 2);
  return {
    content:
      top.length < 2
        ? "比較対象が足りないため、別の検索語でもう一度聞いてください。"
        : [
            `${top[0].title} と ${top[1].title} を比べると、前者の方が勢いと関連度が高いです。`,
            `- ${top[0].title}: ${formatAccepted(top[0].accepted, top[0].capacity)} / +${top[0].delta30m}`,
            `- ${top[1].title}: ${formatAccepted(top[1].accepted, top[1].capacity)} / +${top[1].delta30m}`,
          ].join("\n"),
    citations: top.map(buildCitation),
  };
}

function buildKeywordSuggestionAnswer(context: DiscoveryAskContext) {
  const tags = new Map<string, number>();
  const areas = new Map<string, number>();

  for (const event of context.events) {
    for (const tag of event.tags) {
      tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
    areas.set(event.area, (areas.get(event.area) ?? 0) + 1);
  }

  const topTags = [...tags.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([tag, count]) => `${tag}(${count})`);
  const topAreas = [...areas.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([area, count]) => `${area}(${count})`);

  return {
    content: [
      "次に足す検索語は、表示中イベントの偏りから決めるのが速いです。",
      topTags.length > 0 ? `- タグ候補: ${topTags.join(", ")}` : "- タグ候補: なし",
      topAreas.length > 0 ? `- 開催地候補: ${topAreas.join(", ")}` : "- 開催地候補: なし",
      context.query
        ? `- いまの検索語 "${context.query}" に、主催名か開催地を足すと絞り込みやすいです。`
        : "- まずは主催名か開催地を1つ足すと、結果の意図がはっきりします。",
    ].join("\n"),
    citations: context.events.slice(0, 3).map(buildCitation),
  };
}

function buildEventContextIntro(context: DiscoveryAskContext) {
  const filters =
    context.activeFilters.length > 0 ? context.activeFilters.join(" / ") : "なし";
  const briefs = context.events.slice(0, 3).map((event) => toEventBrief(event));
  const preview =
    briefs.length > 0
      ? briefs.map((event) => `${event.title} (${event.area})`).join(", ")
      : "候補なし";

  return [
    `対象は表示中 ${context.events.length} 件です。`,
    `検索語: ${context.query || "なし"} / フィルタ: ${filters} / 並び順: ${context.sort}`,
    `先頭候補: ${preview}`,
  ].join("\n");
}

function summarizeVisibleEvents(events: DiscoveryAskContext["events"]) {
  const totalAccepted = events.reduce((sum, event) => sum + event.accepted, 0);
  const totalCapacity = events.reduce((sum, event) => sum + event.capacity, 0);
  const areas = new Map<string, number>();
  const tags = new Map<string, number>();

  for (const event of events) {
    areas.set(event.area, (areas.get(event.area) ?? 0) + 1);
    for (const tag of event.tags) {
      tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
  }

  const topAreas = [...areas.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([area, count]) => `${area}(${count})`);
  const topTags = [...tags.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tag, count]) => `${tag}(${count})`);

  return {
    count: events.length,
    totalAccepted,
    totalCapacity,
    topAreas,
    topTags,
  };
}

function buildPromptEventLines(
  context: DiscoveryAskContext,
  prompt: string,
  maxEvents = PROMPT_CONTEXT_LIMIT,
) {
  const scoped = scopeEvents(context, prompt);
  const prioritized = topEventsByRecommendation(
    { ...context, events: scoped },
    prompt,
  ).slice(0, maxEvents);

  return prioritized.map((event, index) => {
    const brief = toEventBrief(event);
    return [
      `${index + 1}. ${brief.title}`,
      `主催: ${brief.organizer}`,
      `開催地: ${brief.area}`,
      `日付: ${brief.startDate}`,
      `参加: ${brief.accepted}/${brief.capacity}`,
      `更新: ${brief.updatedAt}`,
      `タグ: ${brief.tags.join(", ") || "なし"}`,
      `概要: ${brief.summary || "なし"}`,
      `URL: ${brief.url}`,
    ].join(" / ");
  });
}

const PROVIDER_LABEL = "Browser Local";
const DEFAULT_MODEL_LABEL = "local-analysis-beta";
const PROMPT_CONTEXT_LIMIT = 10;

type PromptApiAvailability =
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable";

type PromptApiMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type PromptApiMonitorEventTarget = {
  addEventListener(
    type: "downloadprogress",
    listener: (event: { loaded: number }) => void,
  ): void;
};

type PromptApiSession = {
  prompt(input: string): Promise<string>;
  destroy?: () => Promise<void> | void;
};

type PromptApiGlobal = {
  availability?: () => Promise<PromptApiAvailability>;
  create?: (options?: {
    initialPrompts?: PromptApiMessage[];
    monitor?: (monitor: PromptApiMonitorEventTarget) => void;
  }) => Promise<PromptApiSession>;
};

let runtimeSnapshot = buildRuntimeSnapshot({
  state: "idle",
  detail: "まだ local runtime は初期化していません。",
  providerLabel: PROVIDER_LABEL,
  modelLabel: DEFAULT_MODEL_LABEL,
});
let preparePromise: Promise<typeof runtimeSnapshot> | null = null;
let promptSessionPromise: Promise<PromptApiSession | null> | null = null;
let cachedPromptSession: PromptApiSession | null = null;

function setRuntimeSnapshot(snapshot: typeof runtimeSnapshot) {
  runtimeSnapshot = snapshot;
  return runtimeSnapshot;
}

function languageModelGlobal(): PromptApiGlobal | null {
  const candidate = (globalThis as { LanguageModel?: PromptApiGlobal }).LanguageModel;
  if (!candidate) {
    return null;
  }
  if (typeof candidate.availability !== "function" || typeof candidate.create !== "function") {
    return null;
  }
  return candidate;
}

function currentRuntimeEnv() {
  return {
    hasWindow: typeof window !== "undefined",
    hasNavigator: typeof navigator !== "undefined",
    hasWebGpu: typeof navigator !== "undefined" && "gpu" in navigator,
    hasPromptApi: languageModelGlobal() !== null,
  };
}

function buildPromptInstructions(context: DiscoveryAskContext, prompt: string) {
  const filters = context.activeFilters.length > 0 ? context.activeFilters.join(", ") : "なし";
  const visibleSummary = summarizeVisibleEvents(context.events);
  const eventLines = buildPromptEventLines(context, prompt);

  return [
    "あなたは Discovery Dashboard の右カラムで動くイベント分析アシスタントです。",
    "必ず表示中イベントだけを根拠に、日本語で簡潔に答えてください。",
    "根拠が足りない場合は、表示中イベントだけでは断定できないと明示してください。",
    "イベント名は省略せず、表示中データの正式タイトルをそのまま使ってください。",
    buildCurrentDatePromptContext(),
    "回答形式:",
    "- 先頭に1〜2文の結論",
    "- 続けて箇条書きで根拠を最大3点",
    "- 最後に必要なら次の検索語提案を1点",
    "- 強調記号は最小限にする",
    `検索語: ${context.query || "なし"}`,
    `フィルタ: ${filters}`,
    `並び順: ${context.sort}`,
    `データソース: ${context.source}`,
    `表示中イベント数: ${context.events.length}`,
    `参加者合計: ${visibleSummary.totalAccepted}/${visibleSummary.totalCapacity}`,
    `開催地の偏り: ${visibleSummary.topAreas.join(", ") || "なし"}`,
    `タグの偏り: ${visibleSummary.topTags.join(", ") || "なし"}`,
    `質問に対して優先的に見るイベント数: ${eventLines.length}`,
    "表示中イベント一覧:",
    ...eventLines,
    "",
    `質問: ${prompt}`,
  ].join("\n");
}

async function fallbackLocalAnswer(
  prompt: string,
  context: DiscoveryAskContext,
): Promise<Pick<DiscoveryAskResult, "content" | "citations">> {
  await new Promise((resolve) => window.setTimeout(resolve, 180));

  if (context.events.length === 0) {
    return {
      content: [
        "表示中イベントが 0 件なので、いまは要約できません。",
        "検索語かフィルタを緩めてから、もう一度質問してください。",
      ].join("\n"),
    };
  }

  const normalizedPrompt = prompt.trim();
  let response;

  if (/更新|最新|recent/i.test(normalizedPrompt)) {
    response = buildRecentAnswer(context, normalizedPrompt);
  } else if (/満員|定員|空き|参加者数/i.test(normalizedPrompt)) {
    response = buildCapacityAnswer(context, normalizedPrompt);
  } else if (/比較|違い|くらべ/i.test(normalizedPrompt)) {
    response = buildComparisonAnswer(context, normalizedPrompt);
  } else if (/検索語|キーワード|絞り込み|フィルタ/i.test(normalizedPrompt)) {
    response = buildKeywordSuggestionAnswer(context);
  } else {
    response = buildOverviewAnswer(context, normalizedPrompt);
  }

  return {
    content: `${buildEventContextIntro(context)}\n\n${response.content}`,
    citations: response.citations,
  };
}

async function prepareBrowserLocalRuntime() {
  if (
    runtimeSnapshot.state === "ready" ||
    runtimeSnapshot.state === "fallback-active" ||
    runtimeSnapshot.state === "error"
  ) {
    return runtimeSnapshot;
  }

  if (preparePromise) {
    return preparePromise;
  }

  preparePromise = (async () => {
    const inspected = inspectBrowserLocalRuntime(currentRuntimeEnv());
    if (inspected.nextState !== "ready") {
      return setRuntimeSnapshot(
        buildRuntimeSnapshot({
          state: inspected.nextState,
          detail: inspected.detail,
          providerLabel: PROVIDER_LABEL,
          modelLabel: inspected.modelLabel,
        }),
      );
    }

    const languageModel = languageModelGlobal();
    let availability: PromptApiAvailability = "unavailable";
    try {
      availability = (await languageModel?.availability?.()) ?? "unavailable";
    } catch {
      availability = "unavailable";
    }

    if (availability === "available") {
      return setRuntimeSnapshot(
        buildRuntimeSnapshot({
          state: "ready",
          detail: "Prompt API が利用可能です。質問送信時にブラウザ内モデルへ問い合わせます。",
          providerLabel: PROVIDER_LABEL,
          modelLabel: "chrome-prompt-api",
        }),
      );
    }

    if (availability === "downloadable" || availability === "downloading") {
      return setRuntimeSnapshot(
        buildRuntimeSnapshot({
          state: "loading-model",
          detail:
            "Prompt API モデルの初回ダウンロードが必要です。質問送信時にユーザー操作付きで開始します。",
          providerLabel: PROVIDER_LABEL,
          modelLabel: "chrome-prompt-api",
        }),
      );
    }

    return setRuntimeSnapshot(
      buildRuntimeSnapshot({
        state: "fallback-active",
        detail:
          "Prompt API は利用不可と判定されたため、rule-based fallback で応答します。",
        providerLabel: PROVIDER_LABEL,
        modelLabel: "rule-based-fallback",
      }),
    );
  })().finally(() => {
    preparePromise = null;
  });

  return preparePromise;
}

async function ensurePromptSession(context: DiscoveryAskContext) {
  if (cachedPromptSession) {
    return cachedPromptSession;
  }

  if (promptSessionPromise) {
    return promptSessionPromise;
  }

  const languageModel = languageModelGlobal();
  if (!languageModel?.create) {
    return null;
  }
  const createSession = languageModel.create;

  promptSessionPromise = (async () => {
    setRuntimeSnapshot(
      buildRuntimeSnapshot({
        state: "loading-model",
        detail:
          "Prompt API セッションを作成しています。初回はモデルダウンロードが発生する場合があります。",
        providerLabel: PROVIDER_LABEL,
        modelLabel: "chrome-prompt-api",
      }),
    );

    const session = await createSession({
      initialPrompts: [
        {
          role: "system",
          content:
            "You answer only from the supplied visible event list. Respond in Japanese.",
        },
      ],
      monitor(monitor) {
        monitor.addEventListener("downloadprogress", (event) => {
          const percent = Math.round(event.loaded * 100);
          setRuntimeSnapshot(
            buildRuntimeSnapshot({
              state: "loading-model",
              detail: `モデルをダウンロード中です: ${percent}%`,
              providerLabel: PROVIDER_LABEL,
              modelLabel: "chrome-prompt-api",
            }),
          );
        });
      },
    });

    setRuntimeSnapshot(
      buildRuntimeSnapshot({
        state: "warming-up",
        detail: `表示中 ${context.events.length} 件を前提にモデルを warm up しています。`,
        providerLabel: PROVIDER_LABEL,
        modelLabel: "chrome-prompt-api",
      }),
    );

    cachedPromptSession = session;
    setRuntimeSnapshot(
      buildRuntimeSnapshot({
        state: "ready",
        detail: "Prompt API セッションの準備が完了しました。",
        providerLabel: PROVIDER_LABEL,
        modelLabel: "chrome-prompt-api",
      }),
    );
    return session;
  })()
    .catch((error: unknown) => {
      const message =
        error instanceof Error ? error.message : "Prompt API session create failed";
      setRuntimeSnapshot(
        buildRuntimeSnapshot({
          state: "fallback-active",
          detail: `Prompt API を起動できなかったため fallback に戻します: ${message}`,
          providerLabel: PROVIDER_LABEL,
          modelLabel: "rule-based-fallback",
        }),
      );
      cachedPromptSession = null;
      return null;
    })
    .finally(() => {
      promptSessionPromise = null;
    });

  return promptSessionPromise;
}

async function runtimeLocalAnswer(
  prompt: string,
  context: DiscoveryAskContext,
): Promise<Pick<DiscoveryAskResult, "content" | "citations"> | null> {
  const session = await ensurePromptSession(context);
  if (!session) {
    return null;
  }

  const promptInput = buildPromptInstructions(context, prompt);
  const output = await session.prompt(promptInput);
  const scoped = topEventsByRecommendation(
    { ...context, events: scopeEvents(context, prompt) },
    prompt,
  );
  const structured = buildStructuredPromptAnswer(output, scoped);

  return {
    content: structured,
    citations: selectPromptAnswerCitations(structured, scoped),
  };
}

export const browserLocalAskProvider: AskProvider = {
  id: "browserLocal",
  label: PROVIDER_LABEL,
  modelLabel: DEFAULT_MODEL_LABEL,
  getRuntimeSnapshot() {
    return runtimeSnapshot;
  },
  async prepare(context) {
    void context;
    return prepareBrowserLocalRuntime();
  },
  async answer(prompt, context) {
    const runtime = await prepareBrowserLocalRuntime();
    const runtimeResponse =
      runtime.state === "ready" || runtime.state === "loading-model"
        ? await runtimeLocalAnswer(prompt, context)
        : null;
    const latestRuntime = runtimeSnapshot;
    const fallbackResponse = runtimeResponse ?? (await fallbackLocalAnswer(prompt, context));

    return {
      content: fallbackResponse.content,
      citations: fallbackResponse.citations,
      providerLabel: latestRuntime.providerLabel,
      modelLabel: latestRuntime.modelLabel,
      runtime: latestRuntime,
    };
  },
};
