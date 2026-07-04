import { buildRuntimeSnapshot } from "@/lib/discovery/ask/runtime";
import type {
  DiscoveryAskServerRequest,
  DiscoveryAskServerResponse,
} from "@/lib/discovery/ask/serverContract";
import type { AskProvider } from "@/lib/discovery/ask/types";

const PROVIDER_LABEL = "Server A2A";
const MODEL_LABEL = "discovery-ask-route";
const DISCOVERY_ASK_API = "/api/discovery-ask";

function serverA2ASnapshot() {
  return buildRuntimeSnapshot({
    state: "ready",
    detail: "表示中イベントをサーバ側 route に委譲して応答します。",
    providerLabel: PROVIDER_LABEL,
    modelLabel: MODEL_LABEL,
  });
}

export const serverA2AAskProvider: AskProvider = {
  id: "serverA2A",
  label: PROVIDER_LABEL,
  modelLabel: MODEL_LABEL,
  getRuntimeSnapshot() {
    return serverA2ASnapshot();
  },
  async prepare() {
    return serverA2ASnapshot();
  },
  async answer(prompt, context) {
    const runtime = serverA2ASnapshot();
    const payload: DiscoveryAskServerRequest = {
      prompt,
      context,
    };
    const response = await fetch(DISCOVERY_ASK_API, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const message = await response.text().catch(() => "");
      throw new Error(
        `A2A route failed: ${response.status}${message ? ` ${message}` : ""}`,
      );
    }

    const result = (await response.json()) as DiscoveryAskServerResponse;

    return {
      content: result.content,
      citations: result.citations,
      providerLabel: runtime.providerLabel,
      modelLabel: runtime.modelLabel,
      runtime,
    };
  },
};
