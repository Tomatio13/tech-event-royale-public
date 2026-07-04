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
import { recordSkillUsage } from "@/lib/skill-usage";

const PLANNER_URL = resolveServiceBaseUrl(
  process.env.PLANNER_URL,
  "http://localhost:4111",
);

function shouldTrackStrictEventSearch(prompt: string) {
  const normalized = prompt.trim();
  if (!normalized) return false;

  const hasExplicitDate =
    /\b20\d{2}-\d{2}-\d{2}\b/.test(normalized) ||
    /\b20\d{2}\/\d{1,2}\/\d{1,2}\b/.test(normalized) ||
    /\b\d{1,2}\/\d{1,2}\b/.test(normalized);
  const hasAreaOrOrganizerHint =
    /東京|大阪|神奈川|横浜|千葉|埼玉|愛知|名古屋|福岡|京都|北海道|オンライン|主催|主催者|開催地|会場|地域/.test(
      normalized,
    );
  const asksStrictFiltering =
    /厳密検索|厳密|絞り込み|絞って|指定して|だけ|のみ/.test(normalized);

  return hasExplicitDate && (hasAreaOrOrganizerHint || asksStrictFiltering);
}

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
  if (shouldTrackStrictEventSearch(body.prompt)) {
    usedSkills.push("strict-event-search");
    void recordSkillUsage("strict-event-search").catch(() => {});
  }

  try {
    const result = await callDiscoveryAskAgent(body, usedSkills);
    return NextResponse.json(result);
  } catch {
    const fallback = answerDiscoveryAskServer(body.prompt, body.context);
    return NextResponse.json(fallback);
  }
}
