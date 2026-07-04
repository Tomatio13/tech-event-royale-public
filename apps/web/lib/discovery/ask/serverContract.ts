import type {
  DiscoveryAskCitation,
  DiscoveryAskContext,
} from "@/lib/discovery/ask/types";

export type DiscoveryAskServerRequest = {
  prompt: string;
  context: DiscoveryAskContext;
};

export type DiscoveryAskServerResponse = {
  content: string;
  citations: DiscoveryAskCitation[];
  delegated: true;
  delegationTarget: "discovery-ask-route";
};
