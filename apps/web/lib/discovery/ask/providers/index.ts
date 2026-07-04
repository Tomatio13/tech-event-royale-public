import { browserLocalAskProvider } from "@/lib/discovery/ask/providers/browserLocal";
import { serverA2AAskProvider } from "@/lib/discovery/ask/providers/serverA2A";
import type { AskProvider, AskProviderId } from "@/lib/discovery/ask/types";

export const askProviders: Record<AskProviderId, AskProvider> = {
  browserLocal: browserLocalAskProvider,
  serverA2A: serverA2AAskProvider,
};

export const askProviderOptions: Array<{
  id: AskProviderId;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "browserLocal",
    shortLabel: "Local",
    description: "in the browser",
  },
  {
    id: "serverA2A",
    shortLabel: "A2A",
    description: "on the server",
  },
];
