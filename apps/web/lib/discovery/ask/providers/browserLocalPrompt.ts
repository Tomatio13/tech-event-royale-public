import type { DiscoveryAskCitation } from "@/lib/discovery/ask/types";

type PromptEventLike = {
  title: string;
  url: string;
  tags: string[];
};

function summarizePromptEvents(events: PromptEventLike[]) {
  const tags = new Map<string, number>();

  for (const event of events) {
    for (const tag of event.tags) {
      tags.set(tag, (tags.get(tag) ?? 0) + 1);
    }
  }

  const topTags = [...tags.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([tag, count]) => `${tag}(${count})`);

  return { topTags };
}

export function normalizePromptAnswer(raw: string) {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function buildStructuredPromptAnswer(
  answer: string,
  events: PromptEventLike[],
) {
  const normalized = normalizePromptAnswer(answer);
  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return normalized;
  }

  const summary = summarizePromptEvents(events);
  const lead = lines[0];
  const supporting = lines
    .slice(1)
    .map((line) =>
      /^[-*・]\s*/.test(line) ? line.replace(/^[-*・]\s*/, "- ") : `- ${line}`,
    )
    .slice(0, 3);

  const footer = summary.topTags.length
    ? `次の検索語候補: ${summary.topTags.slice(0, 2).join(", ")}`
    : "";

  return [
    "結論",
    lead,
    "",
    supporting.length > 0 ? "根拠" : "",
    ...supporting,
    supporting.length > 0 ? "" : "",
    footer,
  ]
    .filter(Boolean)
    .join("\n");
}

export function selectPromptAnswerCitations(
  output: string,
  events: PromptEventLike[],
): DiscoveryAskCitation[] {
  const byMention = events.filter((event) => output.includes(event.title));
  const selected = (byMention.length > 0 ? byMention : events).slice(0, 3);
  return selected.map((event) => ({
    title: event.title,
    url: event.url,
  }));
}
