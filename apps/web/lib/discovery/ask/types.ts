import type { DiscoveryEvent } from "@/lib/discovery/types";
import type { DiscoverySort } from "@/lib/discovery/viewModel";

export type AskProviderId = "browserLocal" | "serverA2A";

export type DiscoveryAskCitation = {
  title: string;
  url: string;
};

export type DiscoveryAskMessage = {
  id: string;
  role: "assistant" | "user";
  content: string;
  citations?: DiscoveryAskCitation[];
  providerLabel?: string;
  compareResults?: Array<{
    providerId: AskProviderId;
    providerLabel: string;
    content: string;
    citations?: DiscoveryAskCitation[];
  }>;
};

export type DiscoveryAskContext = {
  events: DiscoveryEvent[];
  query: string;
  activeFilters: string[];
  sort: DiscoverySort;
  source: "es" | "connpass" | "mock";
};

export type AskProviderRuntimeState =
  | "idle"
  | "loading-model"
  | "warming-up"
  | "ready"
  | "fallback-active"
  | "error";

export type AskProviderRuntimeSnapshot = {
  state: AskProviderRuntimeState;
  detail: string;
  providerLabel: string;
  modelLabel: string;
};

export type DiscoveryAskResult = {
  content: string;
  citations?: DiscoveryAskCitation[];
  providerLabel: string;
  modelLabel: string;
  runtime?: AskProviderRuntimeSnapshot;
};

export interface AskProvider {
  id: AskProviderId;
  label: string;
  modelLabel: string;
  getRuntimeSnapshot?(): AskProviderRuntimeSnapshot;
  prepare?(
    context: DiscoveryAskContext,
  ): Promise<AskProviderRuntimeSnapshot>;
  answer(
    prompt: string,
    context: DiscoveryAskContext,
  ): Promise<DiscoveryAskResult>;
}
