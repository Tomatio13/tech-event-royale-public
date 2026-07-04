import type { DiscoveryAskServerResponse } from "@/lib/discovery/ask/serverContract";
import type {
  DiscoveryAskCitation,
  DiscoveryAskContext,
} from "@/lib/discovery/ask/types";

function formatAccepted(accepted: number, capacity: number) {
  return `${accepted}人/${capacity}人`;
}

function buildCitation(event: DiscoveryAskContext["events"][number]): DiscoveryAskCitation {
  return {
    title: event.title,
    url: event.url,
  };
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

function byMomentum(context: DiscoveryAskContext, prompt: string) {
  return [...scopeEvents(context, prompt)].sort(
    (a, b) => b.score + b.delta30m - (a.score + a.delta30m),
  );
}

function byUpdatedAt(context: DiscoveryAskContext, prompt: string) {
  return [...scopeEvents(context, prompt)].sort(
    (a, b) => b.updatedAtSortKey - a.updatedAtSortKey,
  );
}

function summarizeBias(context: DiscoveryAskContext) {
  const tags = new Map<string, number>();
  const areas = new Map<string, number>();

  for (const event of context.events) {
    for (const tag of event.tags) {
      tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
    areas.set(event.area, (areas.get(event.area) ?? 0) + 1);
  }

  return {
    topTags: [...tags.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([tag, count]) => `${tag}(${count})`),
    topAreas: [...areas.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([area, count]) => `${area}(${count})`),
  };
}

function buildOverview(context: DiscoveryAskContext, prompt: string) {
  const top = byMomentum(context, prompt).slice(0, 3);
  if (top.length === 0) {
    return {
      content: "表示中イベントに一致する候補がないため、検索条件を広げてください。",
      citations: [],
    };
  }

  const lead = top[0];
  return {
    content: [
      "結論",
      `${lead.title} を最初に見るのが妥当です。`,
      "",
      "根拠",
      `- ${lead.organizer} 主催、${lead.area}、${lead.startDate} です。`,
      `- 参加者は ${formatAccepted(lead.accepted, lead.capacity)}、直近伸びは +${lead.delta30m} です。`,
      ...top.slice(1, 3).map(
        (event) => `- 次点は ${event.title} で、更新 ${event.updatedAt} / ${event.area} です。`,
      ),
    ].join("\n"),
    citations: top.map(buildCitation),
  };
}

function buildRecent(context: DiscoveryAskContext, prompt: string) {
  const top = byUpdatedAt(context, prompt).slice(0, 3);
  return {
    content:
      top.length === 0
        ? "更新順で比較できるイベントがありません。"
        : [
            "結論",
            "更新が新しい順に 3 件を見るのが最短です。",
            "",
            "根拠",
            ...top.map(
              (event, index) =>
                `- ${index + 1}. ${event.title} / 更新 ${event.updatedAt} / ${event.area} / ${formatAccepted(
                  event.accepted,
                  event.capacity,
                )}`,
            ),
          ].join("\n"),
    citations: top.map(buildCitation),
  };
}

function buildComparison(context: DiscoveryAskContext, prompt: string) {
  const top = byMomentum(context, prompt).slice(0, 2);
  if (top.length < 2) {
    return {
      content: "比較対象が足りないため、地域名や主催名を足してください。",
      citations: top.map(buildCitation),
    };
  }

  return {
    content: [
      "結論",
      `${top[0].title} の方が ${top[1].title} より勢いが強いです。`,
      "",
      "根拠",
      `- ${top[0].title}: ${formatAccepted(top[0].accepted, top[0].capacity)} / +${top[0].delta30m}`,
      `- ${top[1].title}: ${formatAccepted(top[1].accepted, top[1].capacity)} / +${top[1].delta30m}`,
    ].join("\n"),
    citations: top.map(buildCitation),
  };
}

function buildKeywordSuggestion(context: DiscoveryAskContext) {
  const bias = summarizeBias(context);
  return {
    content: [
      "結論",
      "表示中イベントの偏りから次の検索語を足すのが速いです。",
      "",
      "根拠",
      `- タグ候補: ${bias.topTags.join(", ") || "なし"}`,
      `- 開催地候補: ${bias.topAreas.join(", ") || "なし"}`,
      context.query
        ? `- いまの検索語 "${context.query}" に主催名か開催地を足すと絞りやすいです。`
        : "- まずは主催名か開催地を 1 つ足すと意図が明確になります。",
    ].join("\n"),
    citations: context.events.slice(0, 3).map(buildCitation),
  };
}

export function answerDiscoveryAskServer(
  prompt: string,
  context: DiscoveryAskContext,
): DiscoveryAskServerResponse {
  const normalizedPrompt = prompt.trim();

  if (!normalizedPrompt) {
    return {
      content: "質問が空です。表示中イベントについて具体的に聞いてください。",
      citations: [],
      delegated: true,
      delegationTarget: "discovery-ask-route",
    };
  }

  if (context.events.length === 0) {
    return {
      content: "表示中イベントが 0 件なので、A2A 側でも分析できません。",
      citations: [],
      delegated: true,
      delegationTarget: "discovery-ask-route",
    };
  }

  const preview = context.events.slice(0, 3).map((event) => event.title);
  const response =
    /更新|最新|recent/i.test(normalizedPrompt)
      ? buildRecent(context, normalizedPrompt)
      : /比較|違い|くらべ/i.test(normalizedPrompt)
        ? buildComparison(context, normalizedPrompt)
        : /検索語|キーワード|絞り込み|フィルタ/i.test(normalizedPrompt)
          ? buildKeywordSuggestion(context)
          : buildOverview(context, normalizedPrompt);

  return {
    content: [
      response.content,
      "",
      `対象は表示中 ${context.events.length} 件です。`,
      `先頭候補: ${preview.join(", ") || "候補なし"}`,
    ].join("\n"),
    citations: response.citations,
    delegated: true,
    delegationTarget: "discovery-ask-route",
  };
}
