import type {
  AskProviderRuntimeSnapshot,
  AskProviderRuntimeState,
} from "@/lib/discovery/ask/types";

export type BrowserLocalRuntimeEnv = {
  hasWindow: boolean;
  hasNavigator: boolean;
  hasWebGpu: boolean;
  hasPromptApi: boolean;
};

export function buildRuntimeSnapshot({
  state,
  detail,
  providerLabel,
  modelLabel,
}: {
  state: AskProviderRuntimeState;
  detail: string;
  providerLabel: string;
  modelLabel: string;
}): AskProviderRuntimeSnapshot {
  return {
    state,
    detail,
    providerLabel,
    modelLabel,
  };
}

export function inspectBrowserLocalRuntime(
  env: BrowserLocalRuntimeEnv,
): { nextState: AskProviderRuntimeState; detail: string; modelLabel: string } {
  if (!env.hasWindow || !env.hasNavigator) {
    return {
      nextState: "error",
      detail: "client runtime がまだ使えません。",
      modelLabel: "client-runtime-missing",
    };
  }

  if (!env.hasPromptApi) {
    return {
      nextState: "fallback-active",
      detail:
        "Chrome Built-in AI Prompt API が見つからないため rule-based fallback で応答します。",
      modelLabel: "rule-based-fallback",
    };
  }

  return {
    nextState: "ready",
    detail:
      env.hasWebGpu
        ? "Prompt API が利用可能です。送信時にブラウザ内モデルのセッションを作成します。"
        : "Prompt API が利用可能です。GPU なし環境では CPU 実行になる可能性があります。",
    modelLabel: "chrome-prompt-api",
  };
}

export function describeRuntimeState(state: AskProviderRuntimeState) {
  switch (state) {
    case "idle":
      return "idle";
    case "loading-model":
      return "loading-model";
    case "warming-up":
      return "warming-up";
    case "ready":
      return "ready";
    case "fallback-active":
      return "fallback-active";
    case "error":
      return "error";
    default:
      return "idle";
  }
}
