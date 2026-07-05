import { NextRequest, NextResponse } from "next/server";
import {
  buildDiscoveryAskA2APrompt,
  selectVisibleEventCitations,
} from "@/lib/discovery/ask/a2aPrompt";
import { answerDiscoveryAskServer } from "@/lib/discovery/ask/serverResponder";
import type { DiscoveryAskServerRequest } from "@/lib/discovery/ask/serverContract";
import { recordAgentMetric } from "@/lib/es/agent-metrics";
import { recordAskLog } from "@/lib/es/ask-logs";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";
import { extractMastraAgentText } from "@/lib/mastra/extractAgentText";
import {
  extractMastraAgentModel,
  extractMastraAgentUsage,
} from "@/lib/mastra/extractAgentUsage";
import { resolveServiceBaseUrl } from "@/lib/runtime/serviceUrl";

const PLANNER_URL = resolveServiceBaseUrl(
  process.env.PLANNER_URL,
  "http://localhost:4111",
);

function isValidRequestBody(
  value: unknown,
): value is DiscoveryAskServerRequest {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<DiscoveryAskServerRequest>;
  return (
    typeof candidate.prompt === "string" &&
    !!candidate.context &&
    typeof candidate.context === "object" &&
    Array.isArray(candidate.context.events) &&
    typeof candidate.context.query === "string" &&
    Array.isArray(candidate.context.activeFilters) &&
    typeof candidate.context.sort === "string" &&
    (candidate.context.source === "es" ||
      candidate.context.source === "connpass" ||
      candidate.context.source === "mock")
  );
}

const PLANNER_MODEL_LABEL =
  process.env.PLANNER_MODEL_LABEL ?? "gemini-3.1-flash-lite";

async function callDiscoveryAskAgent(
  body: DiscoveryAskServerRequest,
  usedSkills: string[],
) {
  const startedAt = Date.now();
  const headers = await buildServiceAuthHeaders(PLANNER_URL, {
    "Content-Type": "application/json",
  });
  const response = await fetch(
    `${PLANNER_URL}/api/agents/discovery-ask/generate`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        messages: [
          {
            role: "user",
            content: buildDiscoveryAskA2APrompt(body.prompt, body.context),
          },
        ],
      }),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    throw new Error(`planner status ${response.status}`);
  }

  const data = await response.json();
  const text = extractMastraAgentText(data);
  if (!text) {
    throw new Error("planner returned empty text");
  }

  const usage = extractMastraAgentUsage(data);
  void recordAgentMetric({
    source: "discovery-ask",
    model: extractMastraAgentModel(data) ?? PLANNER_MODEL_LABEL,
    input_tokens: usage?.inputTokens ?? 0,
    output_tokens: usage?.outputTokens ?? 0,
    total_tokens: usage?.totalTokens ?? 0,
    duration_ms: Date.now() - startedAt,
    skills: usedSkills,
    status: "ok",
  }).catch(() => {});

  return {
    content: text,
    citations: selectVisibleEventCitations(text, body.context),
    delegated: true as const,
    delegationTarget: "discovery-ask-route" as const,
  };
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);

  if (!isValidRequestBody(body)) {
    return NextResponse.json(
      { error: "Invalid discovery ask payload" },
      { status: 400 },
    );
  }

  // POC15: Ask AI 入力を ask_logs に蓄積（DevOps ループの要望源）。
  // 応答を待たず非同期で書き、失敗しても Ask AI には影響させない。
  void recordAskLog(body.prompt, {
    sessionId: body.context.source,
  }).catch(() => {});
  const usedSkills: string[] = [];

  try {
    const result = await callDiscoveryAskAgent(body, usedSkills);
    return NextResponse.json(result);
  } catch {
    const fallback = answerDiscoveryAskServer(body.prompt, body.context);
    return NextResponse.json(fallback);
  }
}
