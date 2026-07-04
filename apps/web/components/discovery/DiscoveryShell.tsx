"use client";

import {
  startTransition,
  useEffect,
  useState,
} from "react";
import { AppNav } from "@/components/AppNav";
import { DiscoveryCard } from "@/components/discovery/DiscoveryCard";
import { DiscoverySearchBar } from "@/components/discovery/DiscoverySearchBar";
import { DiscoverySidebar } from "@/components/discovery/DiscoverySidebar";
import { EventResultCard } from "@/components/discovery/EventResultCard";
import { quickFilters } from "@/lib/discovery/mockData";
import type { DiscoveryEvent } from "@/lib/discovery/types";
import {
  buildDiscoveryViewModel,
  type DiscoverySort,
} from "@/lib/discovery/viewModel";

const REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const MONTH_FILTERS = new Set(["今月", "来月"]);

export function DiscoveryShell() {
  const [query, setQuery] = useState("");
  const [activeFilters, setActiveFilters] = useState<string[]>(["AI"]);
  const [sort, setSort] = useState<DiscoverySort>("recommended");
  const [events, setEvents] = useState<DiscoveryEvent[]>([]);
  const [source, setSource] = useState<"es" | "connpass" | "mock" | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadEvents = async () => {
      setLoading(true);
      try {
        const response = await fetch("/api/discovery-events", {
          cache: "no-store",
        });
        if (!response.ok) {
          throw new Error(`search failed: ${response.status}`);
        }
        const payload = (await response.json()) as {
          events?: DiscoveryEvent[];
          source?: "es" | "connpass" | "mock";
          warning?: string | null;
          fetchedAt?: number;
        };
        if (!active) return;
        setEvents(
          Array.isArray(payload.events) && payload.events.length > 0
            ? payload.events
            : [],
        );
        setSource(
          payload.source === "es" ||
            payload.source === "connpass" ||
            payload.source === "mock"
            ? payload.source
            : null,
        );
        setWarning(payload.warning ?? null);
        setLastFetchedAt(
          new Date(payload.fetchedAt ?? Date.now()).toLocaleTimeString("ja-JP"),
        );
      } catch (error: unknown) {
        if (!active) return;
        setWarning(
          error instanceof Error
            ? `${error.message} 直前の取得結果を表示しています。`
            : "取得に失敗したため直前の結果を表示しています。",
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void loadEvents();
    const intervalId = window.setInterval(() => {
      void loadEvents();
    }, REFRESH_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const viewModel = buildDiscoveryViewModel({
    events,
    query,
    activeFilters,
    sort,
  });
  const sourceLabel =
    source === "es"
      ? "es snapshot"
      : source === "connpass"
        ? "connpass poll"
        : source === "mock"
          ? "mock data"
          : "loading";

  function toggleFilter(value: string) {
    startTransition(() => {
      setActiveFilters((current) => {
        if (current.includes(value)) {
          return current.filter((item) => item !== value);
        }

        if (MONTH_FILTERS.has(value)) {
          return [
            ...current.filter((item) => !MONTH_FILTERS.has(item)),
            value,
          ];
        }

        return [...current, value];
      });
    });
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.95),_rgba(232,238,245,0.92)_35%,_rgba(221,229,238,0.9)_100%)] text-slate-950">
      <AppNav active="discovery" />

      <div className="mx-auto max-w-[1480px] px-4 pb-10 pt-24 sm:px-6 lg:px-8">
        <section className="relative overflow-hidden rounded-[40px] border border-white/65 bg-[linear-gradient(135deg,rgba(255,255,255,0.92),rgba(240,244,250,0.86))] p-6 shadow-[0_28px_100px_rgba(15,23,42,0.10)] sm:p-8">
          <div className="absolute right-[-80px] top-[-80px] h-56 w-56 rounded-full bg-[radial-gradient(circle,_rgba(192,0,20,0.18),_rgba(192,0,20,0)_72%)]" />
          <div className="absolute bottom-[-110px] left-[-60px] h-64 w-64 rounded-full bg-[radial-gradient(circle,_rgba(14,165,233,0.18),_rgba(14,165,233,0)_72%)]" />

          <div className="relative">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-3xl">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">
                  Discovery Dashboard
                </p>
                <h1 className="mt-3 text-4xl font-semibold tracking-[-0.06em] text-slate-950 sm:text-5xl">
                  検索から始まる、
                  <br />
                  イベント観測ダッシュボード
                </h1>
                <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-600 sm:text-base">
                  イベント名、主催、タグ、開催月から探索を始め、勢い、満員率、直近更新、AI推薦までを同じ画面で俯瞰します。
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:min-w-[360px]">
                <div className="rounded-[24px] border border-white/70 bg-white/75 px-4 py-4 shadow-[0_16px_40px_rgba(15,23,42,0.07)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                    Live coverage
                  </p>
                  <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-950">
                    {loading ? "..." : `${viewModel.results.length} events`}
                  </p>
                  <p className="mt-2 text-xs font-medium text-slate-500">
                    {lastFetchedAt ? `${lastFetchedAt} に取得` : "初回取得を待機中"}
                  </p>
                </div>
                <div className="rounded-[24px] border border-white/70 bg-slate-950 px-4 py-4 text-white shadow-[0_16px_40px_rgba(15,23,42,0.12)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
                    Focus
                  </p>
                  <p className="mt-2 text-2xl font-semibold tracking-[-0.04em]">
                    Search first
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <DiscoverySearchBar
                query={query}
                onQueryChange={setQuery}
                activeFilters={activeFilters}
                onFilterToggle={toggleFilter}
                filters={quickFilters}
                sort={sort}
                onSortChange={(value) =>
                  startTransition(() => setSort(value as DiscoverySort))
                }
              />
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-4">
          {viewModel.cards.map((card) => (
            <DiscoveryCard key={card.title} card={card} />
          ))}
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="rounded-[32px] border border-white/70 bg-white/68 p-5 shadow-[0_24px_70px_rgba(15,23,42,0.08)] backdrop-blur sm:p-6">
            <div className="flex flex-col gap-3 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
                  Search Results
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-950">
                  条件に合うイベント
                </h2>
              </div>
              <div className="flex flex-wrap gap-2 text-sm text-slate-500">
                <span className="rounded-full bg-slate-100 px-3 py-1.5 font-medium">
                  {viewModel.results.length} 件
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-1.5 font-medium">
                  {sourceLabel}
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-1.5 font-medium">
                  30分更新
                </span>
                {activeFilters.map((filter) => (
                  <span
                    key={filter}
                    className="rounded-full bg-slate-100 px-3 py-1.5 font-medium"
                  >
                    {filter}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {viewModel.results.length > 0 ? (
                viewModel.results.map((event) => (
                  <EventResultCard key={event.id} event={event} />
                ))
              ) : (
                <div className="rounded-[28px] border border-dashed border-slate-300 bg-slate-50/80 p-8 text-center">
                  <p className="text-lg font-semibold text-slate-900">
                    条件に一致するイベントがありません
                  </p>
                  <p className="mt-2 text-sm text-slate-500">
                    検索語かフィルタを緩めると、候補を再表示できます。
                  </p>
                </div>
              )}
            </div>
          </div>

          <DiscoverySidebar
            events={viewModel.results}
            query={query}
            activeFilters={activeFilters}
            sort={sort}
            source={source}
            warning={warning}
          />
        </section>
      </div>
    </main>
  );
}
