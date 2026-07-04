export type DiscoveryEvent = {
  id: string;
  title: string;
  url: string;
  organizer: string;
  place?: string;
  address?: string;
  tags: string[];
  area: string;
  month: string;
  startDate: string;
  accepted: number;
  capacity: number;
  waitlist: number;
  delta30m: number;
  score: number;
  summary: string;
  trend: number[];
  updatedAt: string;
  updatedAtSortKey: number;
  lat?: number;
  lon?: number;
};

export type DiscoveryChange = {
  id: string;
  title: string;
  status: "queued" | "building" | "review" | "deployed";
  at: string;
};

export type DiscoveryStatusStep = {
  id: string;
  label: string;
  state: "done" | "current" | "pending";
};
