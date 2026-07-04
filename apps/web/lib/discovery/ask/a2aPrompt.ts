import type { DiscoveryAskContext, DiscoveryAskCitation } from "@/lib/discovery/ask/types";
import { buildCurrentDatePromptContext } from "@/lib/currentDateContext";

function trimSummary(summary: string, maxLength = 120) {
  const normalized = summary.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1)}…`;
}

export function buildDiscoveryAskA2APrompt(
  prompt: string,
  context: DiscoveryAskContext,
) {
  const filters =
    context.activeFilters.length > 0 ? context.activeFilters.join(", ") : "なし";
  const visibleEvents = context.events.map((event, index) =>
    [
      `${index + 1}. ${event.title}`,
      `主催: ${event.organizer}`,
      `開催地: ${event.area}`,
      `日付: ${event.startDate}`,
      `参加: ${event.accepted}/${event.capacity}`,
      `更新: ${event.updatedAt}`,
      `タグ: ${event.tags.join(", ") || "なし"}`,
      `概要: ${trimSummary(event.summary) || "なし"}`,
      `URL: ${event.url}`,
    ].join(" / "),
  );

  return [
    "Discovery Ask request",
    buildCurrentDatePromptContext(),
    `質問: ${prompt}`,
    `検索語: ${context.query || "なし"}`,
    `フィルタ: ${filters}`,
    `並び順: ${context.sort}`,
    `データソース: ${context.source}`,
    `表示中イベント数: ${context.events.length}`,
    "VISIBLE EVENTS START",
    ...visibleEvents,
    "VISIBLE EVENTS END",
  ].join("\n");
}

export function selectVisibleEventCitations(
  output: string,
  context: DiscoveryAskContext,
): DiscoveryAskCitation[] {
  const byMention = context.events.filter((event) => output.includes(event.title));
  const selected = (byMention.length > 0 ? byMention : context.events).slice(0, 3);
  return selected.map((event) => ({
    title: event.title,
    url: event.url,
  }));
}
