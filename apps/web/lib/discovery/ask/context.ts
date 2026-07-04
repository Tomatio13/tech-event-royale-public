import type { DiscoveryAskContext } from "@/lib/discovery/ask/types";
import type { DiscoveryEvent } from "@/lib/discovery/types";
import type { DiscoverySort } from "@/lib/discovery/viewModel";

export type DiscoveryAskEventBrief = {
  id: string;
  title: string;
  url: string;
  organizer: string;
  area: string;
  place: string;
  startDate: string;
  accepted: number;
  capacity: number;
  updatedAt: string;
  tags: string[];
  summary: string;
  score: number;
  delta30m: number;
};

function trimSummary(summary: string, maxLength = 140) {
  const normalized = summary.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1)}…`;
}

export function toEventBrief(event: DiscoveryEvent): DiscoveryAskEventBrief {
  return {
    id: event.id,
    title: event.title,
    url: event.url,
    organizer: event.organizer,
    area: event.area,
    place: event.place ?? event.address ?? event.area,
    startDate: event.startDate,
    accepted: event.accepted,
    capacity: event.capacity,
    updatedAt: event.updatedAt,
    tags: event.tags,
    summary: trimSummary(event.summary),
    score: event.score,
    delta30m: event.delta30m,
  };
}

export function buildAskContext({
  events,
  query,
  activeFilters,
  sort,
  source,
}: {
  events: DiscoveryEvent[];
  query: string;
  activeFilters: string[];
  sort: DiscoverySort;
  source: "es" | "connpass" | "mock";
}): DiscoveryAskContext {
  return {
    events,
    query,
    activeFilters,
    sort,
    source,
  };
}
