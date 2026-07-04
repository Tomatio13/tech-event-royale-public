import {
  discoveryChanges,
  discoveryStatusSteps,
} from "@/lib/discovery/mockData";
import type {
  DiscoveryChange,
  DiscoveryEvent,
  DiscoveryStatusStep,
} from "@/lib/discovery/types";

export type DiscoverySort =
  | "recommended"
  | "trending"
  | "capacity"
  | "recent";

export type DiscoveryCardData = {
  title: string;
  value: string;
  note: string;
  accent: "red" | "blue" | "green" | "amber";
  trend: number[];
};

export type DiscoveryViewModel = {
  cards: DiscoveryCardData[];
  results: DiscoveryEvent[];
  aiPick: DiscoveryEvent | null;
  changes: DiscoveryChange[];
  statusSteps: DiscoveryStatusStep[];
};

function currentMonthLabel(offset = 0) {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}`;
}

function includesKeyword(event: DiscoveryEvent, query: string) {
  const haystack = [
    event.title,
    event.organizer,
    event.place ?? "",
    event.address ?? "",
    event.area,
    event.month,
    ...event.tags,
    event.summary,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function matchesQuickFilter(event: DiscoveryEvent, filter: string) {
  if (filter === "今月") {
    return event.month === currentMonthLabel(0);
  }
  if (filter === "来月") {
    return event.month === currentMonthLabel(1);
  }
  if (filter === "100人以上") {
    return event.accepted >= 100;
  }
  if (filter === "東京" || filter === "大阪") {
    return event.area.includes(filter);
  }
  if (filter === "Google" || filter === "Findy") {
    const organizer = event.organizer.toLowerCase();
    const title = event.title.toLowerCase();
    return (
      organizer.includes(filter.toLowerCase()) ||
      title.includes(filter.toLowerCase())
    );
  }
  return event.tags.includes(filter);
}

function capacityRate(event: DiscoveryEvent) {
  return event.capacity === 0 ? 0 : event.accepted / event.capacity;
}

function sortEvents(events: DiscoveryEvent[], sort: DiscoverySort) {
  const items = [...events];
  if (sort === "trending") {
    return items.sort((a, b) => b.delta30m - a.delta30m);
  }
  if (sort === "capacity") {
    return items.sort((a, b) => capacityRate(b) - capacityRate(a));
  }
  if (sort === "recent") {
    return items.sort((a, b) => b.updatedAtSortKey - a.updatedAtSortKey);
  }
  return items.sort((a, b) => b.score - a.score);
}

export function buildDiscoveryViewModel({
  events,
  query,
  activeFilters,
  sort,
}: {
  events: DiscoveryEvent[];
  query: string;
  activeFilters: string[];
  sort: DiscoverySort;
}): DiscoveryViewModel {
  const normalizedQuery = query.trim();
  const filtered = events.filter((event) => {
    const queryMatch =
      normalizedQuery.length === 0 || includesKeyword(event, normalizedQuery);
    const filtersMatch =
      activeFilters.length === 0 ||
      activeFilters.every((filter) => matchesQuickFilter(event, filter));
    return queryMatch && filtersMatch;
  });

  const results = sortEvents(filtered, sort);
  const trending = [...results].sort((a, b) => b.delta30m - a.delta30m)[0];
  const almostFull = [...results].sort(
    (a, b) => capacityRate(b) - capacityRate(a),
  )[0];
  const recentlyUpdated = [...results].sort(
    (a, b) => b.updatedAtSortKey - a.updatedAtSortKey,
  )[0];
  const aiPick =
    [...results].sort((a, b) => b.score + b.delta30m - (a.score + a.delta30m))[0] ??
    null;

  const cards: DiscoveryCardData[] = [
    {
      title: "Trending Now",
      value: trending ? `+${trending.delta30m}` : "0",
      note: trending
        ? `${trending.title} が直近30分で最伸長`
        : "条件に一致するイベントがありません",
      accent: "red",
      trend: trending?.trend ?? [0, 0, 0, 0, 0],
    },
    {
      title: "Almost Full",
      value: almostFull
        ? `${Math.round(capacityRate(almostFull) * 100)}%`
        : "0%",
      note: almostFull
        ? `${almostFull.title} は満員まで残り ${
            almostFull.capacity - almostFull.accepted
          } 席`
        : "条件に一致するイベントがありません",
      accent: "amber",
      trend: almostFull?.trend ?? [0, 0, 0, 0, 0],
    },
    {
      title: "Recently Updated",
      value: recentlyUpdated?.updatedAt ?? "-",
      note: recentlyUpdated
        ? `${recentlyUpdated.title} の参加状況を更新`
        : "更新対象がありません",
      accent: "blue",
      trend: recentlyUpdated?.trend ?? [0, 0, 0, 0, 0],
    },
    {
      title: "AI Pick",
      value: aiPick ? `${aiPick.accepted}/${aiPick.capacity}` : "-",
      note: aiPick
        ? `${aiPick.title} は検索条件との整合が高い候補`
        : "AI推薦を生成できませんでした",
      accent: "green",
      trend: aiPick?.trend ?? [0, 0, 0, 0, 0],
    },
  ];

  return {
    cards,
    results,
    aiPick,
    changes: discoveryChanges,
    statusSteps: discoveryStatusSteps,
  };
}
