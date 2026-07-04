"use client";

type DiscoverySearchBarProps = {
  query: string;
  onQueryChange: (value: string) => void;
  activeFilters: string[];
  onFilterToggle: (value: string) => void;
  filters: readonly string[];
  sort: string;
  onSortChange: (value: string) => void;
};

const sortOptions = [
  { value: "recommended", label: "おすすめ順" },
  { value: "trending", label: "伸び順" },
  { value: "capacity", label: "満員間近順" },
  { value: "recent", label: "更新順" },
] as const;

export function DiscoverySearchBar({
  query,
  onQueryChange,
  activeFilters,
  onFilterToggle,
  filters,
  sort,
  onSortChange,
}: DiscoverySearchBarProps) {
  return (
    <section className="rounded-[32px] border border-white/65 bg-white/78 p-5 shadow-[0_24px_80px_rgba(15,23,42,0.09)] backdrop-blur">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex-1">
            <label
              htmlFor="discovery-search"
              className="mb-2 block text-xs font-semibold uppercase tracking-[0.22em] text-slate-500"
            >
              Event Search
            </label>
            <div className="flex items-center gap-3 rounded-[24px] border border-slate-200/80 bg-white px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]">
              <span className="text-lg text-slate-400">⌕</span>
              <input
                id="discovery-search"
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="イベント名・主催・タグ・開催月で検索"
                className="w-full bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="lg:w-52">
            <label
              htmlFor="discovery-sort"
              className="mb-2 block text-xs font-semibold uppercase tracking-[0.22em] text-slate-500"
            >
              Sort
            </label>
            <select
              id="discovery-sort"
              value={sort}
              onChange={(event) => onSortChange(event.target.value)}
              className="w-full rounded-[20px] border border-slate-200/80 bg-white px-4 py-3 text-sm font-medium text-slate-700 outline-none"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const active = activeFilters.includes(filter);
            return (
              <button
                key={filter}
                type="button"
                onClick={() => onFilterToggle(filter)}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                  active
                    ? "bg-slate-950 text-white shadow-[0_12px_32px_rgba(15,23,42,0.18)]"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {filter}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
