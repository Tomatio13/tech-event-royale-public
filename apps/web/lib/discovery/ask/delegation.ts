import type {
  AskProviderId,
  DiscoveryAskContext,
} from "@/lib/discovery/ask/types";

export type AskDelegationDecision = {
  providerId: AskProviderId;
  delegated: boolean;
  reason: string | null;
};

const HISTORY_PATTERNS = [
  /過去/,
  /履歴/,
  /これまで/,
  /直近.*か月/,
  /過去.*か月/,
  /推移/,
  /前年差/,
  /昨年/,
] as const;

const EXTERNAL_PATTERNS = [
  /外部情報/,
  /web検索/i,
  /ネットで/,
  /ニュース/,
  /評判/,
  /口コミ/,
  /公式サイト/,
] as const;

const ORGANIZER_COMPARISON_PATTERNS = [
  /主催者/,
  /この主催/,
  /同じ主催/,
  /過去イベント/,
] as const;

const LARGE_CONTEXT_THRESHOLD = 120;

export function chooseAskProvider(params: {
  selectedProviderId: AskProviderId;
  prompt: string;
  context: DiscoveryAskContext;
}): AskDelegationDecision {
  const { selectedProviderId, prompt, context } = params;

  if (selectedProviderId === "serverA2A") {
    return {
      providerId: "serverA2A",
      delegated: false,
      reason: null,
    };
  }

  const normalizedPrompt = prompt.trim();
  if (!normalizedPrompt) {
    return {
      providerId: selectedProviderId,
      delegated: false,
      reason: null,
    };
  }

  if (HISTORY_PATTERNS.some((pattern) => pattern.test(normalizedPrompt))) {
    return {
      providerId: "serverA2A",
      delegated: true,
      reason: "過去推移や履歴比較は server A2A に回します。",
    };
  }

  if (EXTERNAL_PATTERNS.some((pattern) => pattern.test(normalizedPrompt))) {
    return {
      providerId: "serverA2A",
      delegated: true,
      reason: "外部情報の補強が必要そうなので server A2A に回します。",
    };
  }

  if (ORGANIZER_COMPARISON_PATTERNS.some((pattern) => pattern.test(normalizedPrompt))) {
    return {
      providerId: "serverA2A",
      delegated: true,
      reason: "主催者の履歴比較は server A2A に回します。",
    };
  }

  if (context.events.length >= LARGE_CONTEXT_THRESHOLD) {
    return {
      providerId: "serverA2A",
      delegated: true,
      reason: `表示件数が ${context.events.length} 件あるため server A2A に回します。`,
    };
  }

  return {
    providerId: selectedProviderId,
    delegated: false,
    reason: null,
  };
}
