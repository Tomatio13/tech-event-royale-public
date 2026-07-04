import test from "node:test";
import assert from "node:assert/strict";

import type { DiscoveryAskContext } from "@/lib/discovery/ask/types";
import type { DiscoveryEvent } from "@/lib/discovery/types";

async function loadDelegation() {
  return import(new URL("./delegation.ts", import.meta.url).href);
}

function createEvent(index: number): DiscoveryEvent {
  return {
    id: `event-${index}`,
    title: `AI Event ${index}`,
    url: `https://example.com/events/${index}`,
    organizer: "connpass",
    place: "渋谷",
    address: "東京都渋谷区",
    tags: ["AI"],
    area: "東京",
    month: "2026-06",
    startDate: "2026-06-25",
    accepted: 50,
    capacity: 100,
    waitlist: 0,
    delta30m: 5,
    score: 60,
    summary: "summary",
    trend: [1, 2, 3],
    updatedAt: "2026-06-25 10:00",
    updatedAtSortKey: 202606251000,
  };
}

function createContext(eventCount: number): DiscoveryAskContext {
  return {
    events: Array.from({ length: eventCount }, (_, index) => createEvent(index + 1)),
    query: "AI",
    activeFilters: [],
    sort: "recommended",
    source: "connpass",
  };
}

test("chooseAskProvider keeps local for visible-results questions", async () => {
  const { chooseAskProvider } = await loadDelegation();
  const result = chooseAskProvider({
    selectedProviderId: "browserLocal",
    prompt: "更新が新しいイベントを3件に要約して",
    context: createContext(20),
  });

  assert.deepEqual(result, {
    providerId: "browserLocal",
    delegated: false,
    reason: null,
  });
});

test("chooseAskProvider delegates history questions to serverA2A", async () => {
  const { chooseAskProvider } = await loadDelegation();
  const result = chooseAskProvider({
    selectedProviderId: "browserLocal",
    prompt: "過去3か月で似たイベントの伸びを比較して",
    context: createContext(20),
  });

  assert.equal(result.providerId, "serverA2A");
  assert.equal(result.delegated, true);
  assert.match(result.reason ?? "", /過去推移|履歴比較/);
});

test("chooseAskProvider delegates large result sets to serverA2A", async () => {
  const { chooseAskProvider } = await loadDelegation();
  const result = chooseAskProvider({
    selectedProviderId: "browserLocal",
    prompt: "いま注目すべきイベントは？",
    context: createContext(140),
  });

  assert.equal(result.providerId, "serverA2A");
  assert.equal(result.delegated, true);
  assert.match(result.reason ?? "", /140 件/);
});
