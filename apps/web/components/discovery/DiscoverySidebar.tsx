import type { DiscoveryEvent } from "@/lib/discovery/types";
import { DiscoveryAskPanel } from "@/components/discovery/DiscoveryAskPanel";
import { DiscoveryEventMap } from "@/components/discovery/DiscoveryEventMap";
import type { DiscoverySort } from "@/lib/discovery/viewModel";

type DiscoverySidebarProps = {
  events: DiscoveryEvent[];
  query: string;
  activeFilters: string[];
  sort: DiscoverySort;
  source: "es" | "connpass" | "mock" | null;
  warning: string | null;
};

export function DiscoverySidebar({
  events,
  query,
  activeFilters,
  sort,
  source,
  warning,
}: DiscoverySidebarProps) {
  return (
    <aside className="space-y-4">
      <DiscoveryEventMap events={events} />
      <DiscoveryAskPanel
        events={events}
        query={query}
        activeFilters={activeFilters}
        sort={sort}
        source={source}
        warning={warning}
      />
    </aside>
  );
}
