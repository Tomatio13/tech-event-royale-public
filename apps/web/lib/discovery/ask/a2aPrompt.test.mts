import test from "node:test";
import assert from "node:assert/strict";

import type { DiscoveryAskContext } from "@/lib/discovery/ask/types";
import type { DiscoveryEvent } from "@/lib/discovery/types";

async function loadPromptHelpers() {
  return import(new URL("./a2aPrompt.ts", import.meta.url).href);
}

function createEvent(overrides: Partial<DiscoveryEvent> = {}): DiscoveryEvent {
  return {
    id: overrides.id ?? "event-1",
    title: overrides.title ?? "AI駆動開発オペレーション勉強会 Vol.1",
    url: overrides.url ?? "https://example.com/events/1",
    organizer: overrides.organizer ?? "connpass",
    place: overrides.place ?? "渋谷",
    address: overrides.address ?? "東京都渋谷区",
    tags: overrides.tags ?? ["AI", "開発効率化"],
    area: overrides.area ?? "東京",
    month: overrides.month ?? "2026-06",
    startDate: overrides.startDate ?? "2026-06-25",
    accepted: overrides.accepted ?? 120,
    capacity: overrides.capacity ?? 150,
    waitlist: overrides.waitlist ?? 0,
    delta30m: overrides.delta30m ?? 18,
    score: overrides.score ?? 91,
    summary:
      overrides.summary ??
      "AI 駆動開発の実践例と業務効率化を扱うイベントです。",
    trend: overrides.trend ?? [10, 20, 30],
    updatedAt: overrides.updatedAt ?? "2026-06-25 10:00",
    updatedAtSortKey: overrides.updatedAtSortKey ?? 202606251000,
    lat: overrides.lat,
    lon: overrides.lon,
  };
}

function createContext(events: DiscoveryEvent[]): DiscoveryAskContext {
  return {
    events,
    query: "AI",
    activeFilters: [],
    sort: "recommended",
    source: "connpass",
  };
}

test("buildDiscoveryAskA2APrompt embeds visible event context", async () => {
  const { buildDiscoveryAskA2APrompt } = await loadPromptHelpers();
  const context = createContext([
    createEvent(),
    createEvent({
      id: "event-2",
      title: "AI Dev Day 2026",
      url: "https://example.com/events/2",
    }),
  ]);

  const prompt = buildDiscoveryAskA2APrompt(
    "いま注目すべきイベントは？",
    context,
  );

  assert.match(prompt, /VISIBLE EVENTS START/);
  assert.match(prompt, /AI駆動開発オペレーション勉強会 Vol\.1/);
  assert.match(prompt, /AI Dev Day 2026/);
  assert.match(prompt, /表示中イベント数: 2/);
});

test("selectVisibleEventCitations prefers mentioned titles", async () => {
  const { selectVisibleEventCitations } = await loadPromptHelpers();
  const context = createContext([
    createEvent(),
    createEvent({
      id: "event-2",
      title: "AI Dev Day 2026",
      url: "https://example.com/events/2",
    }),
  ]);

  const citations = selectVisibleEventCitations(
    "AI Dev Day 2026 を最初に見るべきです。",
    context,
  );

  assert.deepEqual(citations, [
    {
      title: "AI Dev Day 2026",
      url: "https://example.com/events/2",
    },
  ]);
});
