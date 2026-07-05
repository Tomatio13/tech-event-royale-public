import { NextRequest } from "next/server";
import fs from "node:fs";
import path from "node:path";
import type { DiscoveryEvent } from "@/lib/discovery/types";
import {
  buildCurrentDatePromptContext,
  getRelativeYearMonth,
} from "@/lib/currentDateContext";
import { isEsReachable } from "@/lib/es/client";
import { recordAgentMetric } from "@/lib/es/agent-metrics";
import { readLatestSnapshotAt, readSnapshotEvents } from "@/lib/es/snapshot";
import { threadStore } from "@/lib/threadStore";
import { getOrCreateThreadSessionId } from "@/lib/threadSession";
import { resolveOpenUiResponse } from "@/lib/openuiPipeline";
import {
  appendSkillTraceOpenUi,
  sanitizeSkillNames,
} from "@/lib/openuiSkillTrace";
import {
  recoverOptionalSkillAnswer,
  type ActiveOptionalSkillDefinition,
} from "@/lib/chatSkillRecovery";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";
import { extractMastraAgentText } from "@/lib/mastra/extractAgentText";
import {
  extractMastraAgentModel,
  extractMastraAgentUsage,
  type AgentUsage,
} from "@/lib/mastra/extractAgentUsage";
import { resolveServiceBaseUrl } from "@/lib/runtime/serviceUrl";
import { recordSkillUsage } from "@/lib/skill-usage";
import {
  enforceChatRateLimit,
  parseAndValidateChatBody,
} from "@/lib/chatSafety";

const PLANNER_URL = resolveServiceBaseUrl(
  process.env.PLANNER_URL,
  "http://localhost:4111",
);
const ES_AGENT_URL = resolveServiceBaseUrl(
  process.env.ES_AGENT_URL ?? process.env.INSIGHT_URL,
  "http://localhost:4222",
);
const PLANNER_AGENT_GENERATE_PATHS = [
  "/api/agents/task-planner/generate",
  "/agents/task-planner/generate",
] as const;
const ES_AGENT_GENERATE_PATHS = [
  "/api/agents/es-agent/generate",
  "/agents/es-agent/generate",
] as const;

type PlannerStructuredResponse = {
  status?: "ok" | "needs_reroute" | "no_data" | "error";
  delegatedTo?: "connect" | "es" | "router" | "unknown";
  dataFetchAttempted?: boolean;
  toolCallsCount?: number;
  failureReason?: string;
  /** 応答生成に使用した Skill 名（planner 自己申告・表示前に sanitize する） */
  skills?: string[];
  ui?: string;
};

type AgentCallResult = {
  rawText: string | null;
  text: string | null;
  executedSkills: string[];
  usage: AgentUsage | null;
  model: string | null;
  httpStatus: number | null;
  httpStatusText: string | null;
  responseKeys: string[];
  outputItemCount: number | null;
  errorBodyPreview: string | null;
  hasAuthorization: boolean;
};

const NON_TERMINAL_UI_PATTERNS = [
  "データ取得をリクエスト中",
  "リアルタイムの情報を確認",
  "確認いたします",
  "委任先を",
  "切り替えます",
];

const EXPLANATORY_QUERY_PATTERNS = [
  /地図/,
  /何件まで/,
  /何件くらい/,
  /上限/,
  /仕様/,
  /使い方/,
  /どう使/,
  /表示できる/,
  /表示できますか/,
  /表示上限/,
  /コンポーネント/,
  /StoreLocator/i,
  /Table/,
  /OpenUI/i,
];

const ES_CONTEXT_KEYWORDS = [
  "Google",
  "Findy",
  "AI",
  "LLM",
  "DevOps",
  "SRE",
  "Cloud",
  "Kubernetes",
  "Hackathon",
  "東京",
  "大阪",
  "京都",
  "神奈川",
  "横浜",
  "千葉",
  "埼玉",
  "愛知",
  "名古屋",
  "福岡",
  "北海道",
  "オンライン",
  "日本支社",
] as const;

const OPTIONAL_SKILL_FAILURE_PATTERNS = [
  /利用できません/,
  /有効化されていません/,
  /未連携/,
  /現在使えません/,
  /現在利用できません/,
  /機能が現在利用できません/,
  /回答を生成できませんでした/,
] as const;

/**
 * OpenUI Lang の公式プロンプト（library.prompt() が生成）。
 *
 * ⚠️ react-lang/react-ui はクライアント専用（createContext 使用）のため
 *    Route Handler（サーバコンポーネント）から直接 import できない
 *    （json-render と同じ制約）。そのためビルド時に事前生成した静的ファイルを
 *    fs で読む。再生成は `npx tsx scripts/gen-prompt.mjs`。
 */
const OPENUI_LANG_PROMPT = fs.readFileSync(
  path.join(process.cwd(), "generated/system-prompt.txt"),
  "utf-8",
);

/**
 * OpenAI Chat Completions 互換ストリーミングエンドポイント。
 *
 * OpenUI の FullScreen は apiUrl を POST で叩き、
 * streamProtocol={openAIAdapter} + messageFormat={openAIMessageFormat} で
 * 受け取ることを想定している（@openuidev/react-headless README 準拠）。
 *
 * 本 Route Handler の役割（POC9・オーケストレータ構成）:
 *  1. OpenUI からの OpenAI 形式リクエスト({ messages }) を受け取る
 *  2. Planner/Router(:4111) 1本を呼ぶ — Planner が内部で
 *     ES Agent(:4222) / Connect Agent(:4333) に A2A 委任し、
 *     OpenUI Lang を生成して返す
 *  3. 必要に応じて resolveOpenUiResponse でフォールバック修復
 *  4. OpenAI 互換の SSE ストリーミングとして返す
 *
 * POC7-8 までは「Insight(:4222) → Planner(:4111) 再生成」の直列2段だったが、
 * POC9 で Planner がオーケストレータ化し OpenUI 生成まで担うため1本呼びに単純化。
 *
 * ※ 既存バックエンドは非ストリーミング（{ text }）のため、
 *    ここでチャンク化して streaming 体感を演出する。
 */

/** OpenAI 形式 message を {role, content} の平文に潰す */
function flattenMessages(
  messages: Array<{ role?: string; content?: unknown }>,
): Array<{ role: "user" | "assistant" | "system"; content: string }> {
  return (messages ?? [])
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant" || m.role === "system"),
    )
    .map((m) => {
      const content =
        typeof m.content === "string"
          ? m.content
          : Array.isArray(m.content)
            ? m.content.map((c: { text?: string }) => c?.text ?? "").join("")
            : "";
      return { role: m.role as "user" | "assistant" | "system", content };
    });
}

/** OpenAI Chat Completions 互換 SSE チャンク行を生成 */
function chunk(content: string, opts: { done?: boolean } = {}): string {
  const payload = {
    id: "chatcmpl-openui",
    object: "chat.completion.chunk",
    created: Math.floor(Date.now() / 1000),
    model: "mastra-openui",
    choices: [
      {
        index: 0,
        delta: opts.done ? {} : { content },
        finish_reason: opts.done ? "stop" : null,
      },
    ],
  };
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function extractJsonObject(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return trimmed.slice(start, end + 1);
}

function parsePlannerStructuredResponse(
  text: string | null,
): PlannerStructuredResponse | null {
  if (!text) return null;
  const jsonText = extractJsonObject(text);
  if (!jsonText) return null;

  try {
    const parsed = JSON.parse(jsonText) as PlannerStructuredResponse;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.ui !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

function isNonTerminalPlannerResult(result: PlannerCallResult): boolean {
  const envelope = result.envelope;
  const text = result.text ?? "";
  if (!envelope) return false;
  if (envelope.status === "needs_reroute") return true;
  if (envelope.dataFetchAttempted === false) return true;
  if (
    (envelope.toolCallsCount ?? 0) === 0 &&
    NON_TERMINAL_UI_PATTERNS.some((pattern) => text.includes(pattern))
  ) {
    return true;
  }
  return false;
}

function buildPlannerFailureOpenUi(message: string): string {
  return [
    "root = Stack([notice])",
    `notice = Callout("warning", "再度検索してください", ${JSON.stringify(message)})`,
  ].join("\n");
}

function isExplanatoryQuery(prompt: string): boolean {
  if (!prompt.trim()) return false;
  return EXPLANATORY_QUERY_PATTERNS.some((pattern) => pattern.test(prompt));
}

function isMissingEsIndexError(error: unknown) {
  if (!(error instanceof Error)) return false;
  return error.message.includes("index_not_found_exception");
}

function currentMonthLabel(offset = 0) {
  const yyyymm = getRelativeYearMonth(offset);
  return `${yyyymm.slice(0, 4)}-${yyyymm.slice(4, 6)}`;
}

function extractPromptKeywords(prompt: string): string[] {
  const keywords = new Set<string>();
  for (const keyword of ES_CONTEXT_KEYWORDS) {
    if (prompt.toLowerCase().includes(keyword.toLowerCase())) {
      keywords.add(keyword);
    }
  }
  for (const match of prompt.matchAll(/[A-Za-z0-9+#.-]{2,}/g)) {
    keywords.add(match[0]);
  }
  return [...keywords];
}

type MastraToolPart = {
  type?: unknown;
  toolName?: unknown;
  args?: unknown;
};

type MastraOutputItem = {
  type?: unknown;
  content?: unknown;
};

function getKnownSkillNamesForTrace(): string[] {
  try {
    const skillsDir = path.resolve(process.cwd(), "..", "planner", "skills-repo", "skills");
    if (!fs.existsSync(skillsDir)) return [];
    return fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name.toLowerCase())
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function extractExecutedSkillNames(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];

  const output = (data as { output?: unknown }).output;
  if (!Array.isArray(output)) return [];

  const knownSkillNames = getKnownSkillNamesForTrace();
  const skills = new Set<string>();
  for (const item of output as MastraOutputItem[]) {
    if (item?.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content as MastraToolPart[]) {
      if (part?.type !== "tool-call") continue;
      const serializedArgs =
        part.args && typeof part.args === "object"
          ? JSON.stringify(part.args)
          : typeof part.args === "string"
            ? part.args
            : "";

      for (const match of serializedArgs.matchAll(/skills\/([a-z0-9-]+)\//gi)) {
        if (match[1]) skills.add(match[1].toLowerCase());
      }

      for (const skillName of knownSkillNames) {
        const exactNamePattern = new RegExp(`(^|[^a-z0-9-])${skillName}([^a-z0-9-]|$)`, "i");
        if (exactNamePattern.test(serializedArgs)) {
          skills.add(skillName);
        }
      }
    }
  }

  return [...skills];
}

function extractFrontmatterMetadataValue(frontmatter: string, key: string): string {
  const metadataBlock = frontmatter.match(/^metadata:\n((?:  .*\n?)*)/m)?.[1] ?? "";
  const match = metadataBlock.match(new RegExp(`^  ${key}:\\s*(.+)$`, "m"));
  return match?.[1]?.trim() ?? "";
}

function extractFrontmatterMetadataList(frontmatter: string, key: string): string[] {
  return extractFrontmatterMetadataValue(frontmatter, key)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function resolveInsightActiveSkillsDir(): string {
  const explicit = process.env.ACTIVE_SKILLS_ROOT?.trim();
  if (explicit) return path.join(explicit, "skills");

  const skillsRoot =
    process.env.SKILLS_ROOT?.trim() ||
    process.env.SKILLS_REPO?.trim() ||
    (fs.existsSync("/app/skills-repo")
      ? "/app/skills-repo"
      : path.resolve(process.cwd(), "..", "planner", "skills-repo"));
  return path.join(skillsRoot, ".active-skills", "poc-app", "skills");
}

function loadActiveOptionalSkills(): ActiveOptionalSkillDefinition[] {
  try {
    const skillsDir = resolveInsightActiveSkillsDir();
    if (!fs.existsSync(skillsDir)) return [];

    return fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) => {
        const skillFile = path.join(skillsDir, entry.name, "SKILL.md");
        if (!fs.existsSync(skillFile)) return [];
        const content = fs.readFileSync(skillFile, "utf-8");
        const frontmatter = content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
        const mcpServers = extractFrontmatterMetadataList(frontmatter, "mcp_servers");
        if (mcpServers.length === 0) return [];
        return [{ name: entry.name, mcpServers }];
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

function matchesEventKeyword(event: DiscoveryEvent, keyword: string) {
  const haystack = [
    event.title,
    event.organizer,
    event.place ?? "",
    event.address ?? "",
    event.area,
    event.month,
    ...event.tags,
    event.summary,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(keyword.toLowerCase());
}

function scoreEventForPrompt(
  event: DiscoveryEvent,
  prompt: string,
  keywords: string[],
): number {
  let score = 0;
  const title = event.title.toLowerCase();
  const organizer = event.organizer.toLowerCase();
  const promptLower = prompt.toLowerCase();

  if (prompt.includes("今月")) {
    if (event.month === currentMonthLabel(0)) score += 6;
    else return -1;
  }
  if (prompt.includes("来月")) {
    if (event.month === currentMonthLabel(1)) score += 6;
    else return -1;
  }
  if (prompt.includes("先月")) {
    if (event.month === currentMonthLabel(-1)) score += 6;
    else return -1;
  }

  if (promptLower.includes("google")) {
    if (organizer.includes("google") || title.includes("google")) score += 8;
    else return -1;
  }
  if (promptLower.includes("findy")) {
    if (organizer.includes("findy") || title.includes("findy")) score += 8;
    else return -1;
  }
  if (promptLower.includes("ai")) {
    if (
      event.tags.includes("AI") ||
      title.includes("ai") ||
      event.summary.toLowerCase().includes("ai")
    ) {
      score += 5;
    }
  }

  for (const keyword of keywords) {
    if (matchesEventKeyword(event, keyword)) {
      score += 2;
      if (organizer.includes(keyword.toLowerCase())) {
        score += 2;
      }
    }
  }

  if (/最新|最近更新|更新順|recent/i.test(prompt)) {
    score += Math.max(0, Math.floor(event.updatedAtSortKey / 100000000000));
  } else {
    score += event.score + event.delta30m;
  }

  return score;
}

function buildEsContextMessage(
  prompt: string,
  events: DiscoveryEvent[],
  snapshotAt: number | null,
): string {
  const lines = events.map((event, index) =>
    [
      `${index + 1}. ${event.title}`,
      `主催: ${event.organizer}`,
      `開催日: ${event.startDate}`,
      `開催地: ${event.area}`,
      `参加: ${event.accepted}/${event.capacity}`,
      `更新: ${event.updatedAt}`,
      `タグ: ${event.tags.join(", ") || "なし"}`,
      `URL: ${event.url}`,
    ].join(" / "),
  );

  return [
    "ES snapshot prefetch",
    `対象質問: ${prompt}`,
    `snapshot fetchedAt: ${snapshotAt ? new Date(snapshotAt).toISOString() : "unknown"}`,
    "以下は Discovery と同じ ES snapshot から先に引いた候補イベントです。",
    "まずこの候補を優先して回答し、足りない場合のみ追加取得や再委譲を行うこと。",
    "ES CANDIDATES START",
    ...lines,
    "ES CANDIDATES END",
  ].join("\n");
}

function inferRequestedEventCount(prompt: string): number {
  const explicit = prompt.match(/(\d+)\s*件/)?.[1];
  const parsed = explicit ? Number(explicit) : 5;
  if (!Number.isFinite(parsed)) return 5;
  return Math.max(1, Math.min(10, parsed));
}

function rankEventsForPrompt(
  prompt: string,
  events: DiscoveryEvent[],
  limit: number,
): DiscoveryEvent[] {
  const keywords = extractPromptKeywords(prompt);
  return events
    .map((event) => ({
      event,
      score: scoreEventForPrompt(event, prompt, keywords),
    }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.event);
}

function buildEsFallbackOpenUi(
  prompt: string,
  events: DiscoveryEvent[],
  snapshotAt: number | null,
): string {
  if (events.length === 0) {
    return buildPlannerFailureOpenUi(
      "ES snapshot は参照できましたが、条件に合うイベントが見つかりませんでした。",
    );
  }

  const titles = events.map((event) => event.title);
  const dates = events.map((event) => event.startDate);
  const areas = events.map((event) => event.area);
  const organizers = events.map((event) => event.organizer);
  const participants = events.map(
    (event) =>
      `${event.accepted}/${event.capacity || "-"}${event.waitlist > 0 ? ` +${event.waitlist}` : ""}`,
  );
  const urls = events.map((event) => event.url);
  const note = [
    "Planner Agent が応答しないため、Discovery と同じ ES snapshot から直接候補を返しています。",
    `対象質問: ${prompt}`,
    `同期時刻: ${snapshotAt ? new Date(snapshotAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) : "不明"}`,
  ].join("\n");

  return [
    "root = Stack([title, noteCard, tableCard])",
    `title = TextContent(${JSON.stringify(`ES snapshot から取得したイベント候補 ${events.length}件`)}, "large-heavy")`,
    `noteCard = Card([MarkDownRenderer(${JSON.stringify(note)}, "clear")], "sunk")`,
    `tableCard = Card([CardHeader("イベント一覧"), eventsTable])`,
    `eventsTable = Table([Col("開催日", dates), Col("地域", areas), Col("イベント", titles), Col("主催", organizers), Col("参加", participants), Col("URL", urls)])`,
    `dates = ${JSON.stringify(dates)}`,
    `areas = ${JSON.stringify(areas)}`,
    `titles = ${JSON.stringify(titles)}`,
    `organizers = ${JSON.stringify(organizers)}`,
    `participants = ${JSON.stringify(participants)}`,
    `urls = ${JSON.stringify(urls)}`,
  ].join("\n");
}

async function tryDirectEsEventOpenUi(prompt: string): Promise<string | null> {
  if (!prompt.trim()) return null;
  const reachable = await isEsReachable();
  if (!reachable) return null;

  try {
    const latest = await readLatestSnapshotAt();
    if (latest.count === 0) return null;
    const events = await readSnapshotEvents();
    if (events.length === 0) return null;
    const ranked = rankEventsForPrompt(
      prompt,
      events,
      inferRequestedEventCount(prompt),
    );
    return buildEsFallbackOpenUi(prompt, ranked, latest.snapshotAt);
  } catch (error) {
    if (isMissingEsIndexError(error)) return null;
    console.error("[api/chat] direct ES event fallback failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function buildPlannerMessagesWithEsContext(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>,
  prompt: string,
): Promise<Array<{ role: "user" | "assistant" | "system"; content: string }>> {
  if (!prompt.trim()) return messages;
  const reachable = await isEsReachable();
  if (!reachable) return messages;

  try {
    const latest = await readLatestSnapshotAt();
    if (latest.count === 0) return messages;

    const events = await readSnapshotEvents();
    if (events.length === 0) return messages;

    const ranked = rankEventsForPrompt(prompt, events, 8);

    if (ranked.length === 0) return messages;

    return [
      {
        role: "system",
        content: buildEsContextMessage(prompt, ranked, latest.snapshotAt),
      },
      ...messages,
    ];
  } catch (error) {
    if (isMissingEsIndexError(error)) {
      return messages;
    }
    return messages;
  }
}

function plannerSystemPrompt(opts: {
  structured: boolean;
  requireCompletedFetch?: boolean;
  additionalInstructions?: string;
}): string {
  const dateContext = buildCurrentDatePromptContext();
  if (!opts.structured) {
    return `${ROLE_PROMPT}

## 現在日時の基準
${dateContext}
${opts.additionalInstructions ? `\n\n${opts.additionalInstructions}` : ""}`;
  }

  return `${ROLE_PROMPT}

## 現在日時の基準
${dateContext}
${opts.additionalInstructions ? `\n\n${opts.additionalInstructions}` : ""}

## バックエンド返却契約
- 今回の応答は openui-lang 生文字列ではなく、**JSON object のみ** を返すこと
- 形式は必ず次の通り:
  {"status":"ok|needs_reroute|no_data|error","delegatedTo":"connect|es|router|unknown","dataFetchAttempted":true,"toolCallsCount":1,"failureReason":"","skills":[],"ui":"root = Stack([...])"}
- \`ui\` フィールドには openui-lang 本文のみを入れること。JSON の外に説明文を書かないこと
- \`skills\` には、この応答の生成に実際に使用した Skill の名前だけを列挙すること
  （例: ["some-skill"]）。自身または子エージェントが
  SKILL.md の手順・スクリプトを実行した場合のみ含め、使用していなければ空配列 [] にすること。
  推測・宣伝目的で未使用の Skill 名を入れてはならない
- 子エージェントが未取得の途中失敗（担当外・検索不可・未来なので不可）を返した場合、
  そのまま成功扱いにせず \`status="needs_reroute"\` を返すこと
- 実データ取得を一度も試みていない場合は \`dataFetchAttempted=false\` にすること
- 0件だったが取得は試みた場合は \`status="no_data"\` とし、\`dataFetchAttempted=true\` にすること
${
  opts.requireCompletedFetch
    ? '- 今回は再試行である。イベント検索・開催予定・年月指定の要求では、未取得の途中失敗を返さず、再委譲または実データ取得を完了した上で \`status="ok"\` または \`status="no_data"\` で返すこと'
    : ""
}`;
}

function directEsSystemPrompt(additionalInstructions?: string): string {
  const dateContext = buildCurrentDatePromptContext();
  return [
    "## 現在日時の基準",
    dateContext,
    "## 実行制約",
    "- 該当 Skill が有効なら、推測ではなく skill_search / skill_read と Tool または script 実行を優先すること",
    "- Tool または script 実行前に『利用できない』『無効』と断定しないこと",
    additionalInstructions?.trim() ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

type PlannerCallResult = {
  rawText: string | null;
  text: string | null;
  envelope: PlannerStructuredResponse | null;
  executedSkills: string[];
  usage: AgentUsage | null;
  model: string | null;
  httpStatus: number | null;
  httpStatusText: string | null;
  responseKeys: string[];
  outputItemCount: number | null;
  errorBodyPreview: string | null;
  hasAuthorization: boolean;
};

function emptyAgentCallResult(
  overrides: Partial<AgentCallResult> = {},
): AgentCallResult {
  return {
    rawText: null,
    executedSkills: [],
    text: null,
    usage: null,
    model: null,
    httpStatus: null,
    httpStatusText: null,
    responseKeys: [],
    outputItemCount: null,
    errorBodyPreview: null,
    hasAuthorization: false,
    ...overrides,
  };
}

function emptyPlannerCallResult(
  overrides: Partial<PlannerCallResult> = {},
): PlannerCallResult {
  return {
    ...emptyAgentCallResult(overrides),
    envelope: null,
  };
}

/**
 * Planner/Router(:4111) を呼び出す。
 * POC9: メイン呼び出し（OpenUI Lang 生成まで Planner が担う）と
 *       resolveOpenUiResponse のフォールバック再生成の両方で使う。
 *
 * - messages を省略すると user プロンプト1件として呼ぶ（フォールバック用）
 * - messages を渡すと会話履歴付きで呼ぶ（メイン呼び出し用）
 */
async function callPlanner(
  promptOrMessages:
    string | Array<{ role: "user" | "assistant" | "system"; content: string }>,
  opts: {
    structured?: boolean;
    requireCompletedFetch?: boolean;
    additionalInstructions?: string;
  } = {},
): Promise<PlannerCallResult> {
  try {
    const messages =
      typeof promptOrMessages === "string"
        ? [{ role: "user" as const, content: promptOrMessages }]
        : promptOrMessages;
    const headers = await buildServiceAuthHeaders(PLANNER_URL, {
      "Content-Type": "application/json",
    });
    const hasAuthorization = headers.has("Authorization");

    let lastFailure: PlannerCallResult | null = null;
    for (const plannerPath of PLANNER_AGENT_GENERATE_PATHS) {
      const res = await fetch(`${PLANNER_URL}${plannerPath}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          system: plannerSystemPrompt({
            structured: opts.structured ?? false,
            requireCompletedFetch: opts.requireCompletedFetch ?? false,
            additionalInstructions: opts.additionalInstructions,
          }),
          messages,
        }),
      });
      if (!res.ok) {
        const errorBody = await res.text().catch(() => "");
        lastFailure = emptyPlannerCallResult({
          httpStatus: res.status,
          httpStatusText: res.statusText,
          errorBodyPreview:
            `${plannerPath}: ${errorBody.slice(0, 500)}` || null,
          hasAuthorization,
        });
        if (res.status === 404) continue;
        return lastFailure;
      }

      const data = await res.json();
      const rawText = extractMastraAgentText(data) ?? "";
      const envelope = opts.structured
        ? parsePlannerStructuredResponse(rawText)
        : null;
      const text = envelope?.ui ?? rawText;
      return {
        rawText: rawText || null,
        text: text || null,
        envelope,
        executedSkills: extractExecutedSkillNames(data),
        usage: extractMastraAgentUsage(data),
        model: extractMastraAgentModel(data),
        httpStatus: res.status,
        httpStatusText: res.statusText,
        responseKeys:
          data && typeof data === "object"
            ? Object.keys(data as Record<string, unknown>).slice(0, 20)
            : [],
        outputItemCount:
          data &&
          typeof data === "object" &&
          Array.isArray((data as { output?: unknown[] }).output)
            ? (data as { output: unknown[] }).output.length
            : null,
        errorBodyPreview: null,
        hasAuthorization,
      };
    }

    if (lastFailure) {
      return lastFailure;
    }

    return emptyPlannerCallResult({ hasAuthorization });
  } catch {
    return emptyPlannerCallResult();
  }
}

async function callEsAgent(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>,
  opts: {
    additionalInstructions?: string;
  } = {},
): Promise<AgentCallResult> {
  try {
    const headers = await buildServiceAuthHeaders(ES_AGENT_URL, {
      "Content-Type": "application/json",
    });
    const hasAuthorization = headers.has("Authorization");

    let lastFailure: AgentCallResult | null = null;
    for (const agentPath of ES_AGENT_GENERATE_PATHS) {
      const res = await fetch(`${ES_AGENT_URL}${agentPath}`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          system: directEsSystemPrompt(opts.additionalInstructions),
          messages,
        }),
      });

      if (!res.ok) {
        const errorBody = await res.text().catch(() => "");
        lastFailure = emptyAgentCallResult({
          httpStatus: res.status,
          httpStatusText: res.statusText,
          errorBodyPreview: `${agentPath}: ${errorBody.slice(0, 500)}` || null,
          hasAuthorization,
        });
        if (res.status === 404) continue;
        return lastFailure;
      }

      const data = await res.json();
      const rawText = extractMastraAgentText(data) ?? "";
      return {
        rawText: rawText || null,
        text: rawText || null,
        executedSkills: extractExecutedSkillNames(data),
        usage: extractMastraAgentUsage(data),
        model: extractMastraAgentModel(data),
        httpStatus: res.status,
        httpStatusText: res.statusText,
        responseKeys:
          data && typeof data === "object"
            ? Object.keys(data as Record<string, unknown>).slice(0, 20)
            : [],
        outputItemCount:
          data &&
          typeof data === "object" &&
          Array.isArray((data as { output?: unknown[] }).output)
            ? (data as { output: unknown[] }).output.length
            : null,
        errorBodyPreview: null,
        hasAuthorization,
      };
    }

    if (lastFailure) {
      return lastFailure;
    }

    return emptyAgentCallResult({ hasAuthorization });
  } catch {
    return emptyAgentCallResult();
  }
}

/**
 * resolveOpenUiResponse に渡すフォールバック再生成関数。
 * POC9 でも役割は同じ（無効 OpenUI の修復）。
 */
const generateOpenUiWithPlanner = async (prompt: string) =>
  (await callPlanner(prompt, { structured: false })).text;

function splitForSse(content: string, maxChunkSize = 80): string[] {
  const chunks: string[] = [];
  let index = 0;

  while (index < content.length) {
    chunks.push(content.slice(index, index + maxChunkSize));
    index += maxChunkSize;
  }

  return chunks.length > 0 ? chunks : [content];
}

function buildBackendMessages(
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>,
  fallbackUser: string,
): Array<{ role: "user" | "assistant" | "system"; content: string }> {
  const normalized = messages
    .filter((message) => message.content.trim().length > 0)
    .slice(-8);
  return normalized.length > 0
    ? normalized
    : [{ role: "user", content: fallbackUser }];
}

function inferYmFromPrompt(prompt: string): string[] {
  const ym = new Set<string>();
  for (const match of prompt.matchAll(/--ym\s+(\d{6})/g)) {
    ym.add(match[1]);
  }
  for (const match of prompt.matchAll(/\b(20\d{2})(0[1-9]|1[0-2])\b/g)) {
    ym.add(`${match[1]}${match[2]}`);
  }
  for (const match of prompt.matchAll(/(20\d{2})年\s*([0-9]{1,2})月/g)) {
    const year = match[1];
    const month = match[2].padStart(2, "0");
    if (Number(month) >= 1 && Number(month) <= 12) {
      ym.add(`${year}${month}`);
    }
  }
  if (/今月/.test(prompt)) {
    ym.add(getRelativeYearMonth(0));
  }
  if (/来月/.test(prompt)) {
    ym.add(getRelativeYearMonth(1));
  }
  if (/先月/.test(prompt)) {
    ym.add(getRelativeYearMonth(-1));
  }
  return [...ym];
}

function inferPrefectureFromPrompt(prompt: string): string | null {
  const explicit = prompt.match(/--prefecture\s+([^\s。]+)/)?.[1];
  if (explicit) return explicit;

  const prefectures = [
    "北海道",
    "青森県",
    "岩手県",
    "宮城県",
    "秋田県",
    "山形県",
    "福島県",
    "茨城県",
    "栃木県",
    "群馬県",
    "埼玉県",
    "千葉県",
    "東京都",
    "神奈川県",
    "山梨県",
    "長野県",
    "新潟県",
    "富山県",
    "石川県",
    "福井県",
    "岐阜県",
    "静岡県",
    "愛知県",
    "三重県",
    "滋賀県",
    "京都府",
    "大阪府",
    "兵庫県",
    "奈良県",
    "和歌山県",
    "鳥取県",
    "島根県",
    "岡山県",
    "広島県",
    "山口県",
    "徳島県",
    "香川県",
    "愛媛県",
    "高知県",
    "福岡県",
    "佐賀県",
    "長崎県",
    "熊本県",
    "大分県",
    "宮崎県",
    "鹿児島県",
    "沖縄県",
  ];
  for (const prefecture of prefectures) {
    if (prompt.includes(prefecture)) return prefecture;
  }
  if (/\b(tokyo|online|kanagawa|osaka|kyoto)\b/i.test(prompt)) {
    return (
      prompt.match(/\b(tokyo|online|kanagawa|osaka|kyoto)\b/i)?.[1] ?? null
    );
  }
  return null;
}

/**
 * Insight/Planner Agent の system プロンプト。
 *
 * `generated/system-prompt.txt` は `techEventSystemPrompt`
 * （= techEventLibrary.prompt({ preamble, ...openuiPromptOptions })）を
 * `scripts/gen-prompt.mjs` で事前生成したもの。コンポーネント署名・構文規則・
 * ロール指示・Google Maps 禁止・StoreLocator 推奨 がすべて内包されている。
 *
 * ここでは preamble に書けない「実行時だけの追加制約」のみを追記する。
 * ライブラリ側のロール指示と重複させないこと。
 *
 * ⚠️ OpenUI Lang は JSX タグ（<Table .../>）ではなく **関数呼び出し形式**:
 *    root = Stack([...]) / table = Table([Col("label", data)]) 等。
 *    全応答は `root = Stack(...)` で始まり、末尾まで openui-lang のみ。
 */
const PLANNER_MODEL_LABEL =
  process.env.PLANNER_MODEL_LABEL ?? "gemini-3.1-flash-lite";

/**
 * 使用 Skill の記録（FinOps 計測 + skill-usage.json）。
 * 応答ストリームを止めないため fire-and-forget で呼ぶ。
 */
function trackSkillUsage(skills: string[]): void {
  for (const skill of skills) {
    void recordSkillUsage(skill).catch(() => {});
  }
}

const ROLE_PROMPT = `${OPENUI_LANG_PROMPT}

## 追加のロール指示（実行時制約）
- 読み取り専用 UI のみを返すこと。Form / Input / Select / DatePicker / Slider / CheckBoxGroup / RadioGroup / SwitchGroup / Button / Buttons は使わないこと
- 追加検索、再検索、フィルター変更などの操作を促す UI は作らないこと
- データが不明な場合・取得件数が足りない場合は、絶対に架空の値（サンプル・推測値含む）で埋めないこと。「データが取得できませんでした」「N件のみ取得できました（うちN件を表示）」のように、取得できた事実だけを正直に伝えること。見出しに「（サンプル）」「（推定）」等と添えて誤魔化すのも禁止
- ただし「取得できませんでした」と述べてよいのは、Planner が少なくとも1回は子エージェント経由で実データ取得を試みた後に限る。イベント検索・開催予定・年月指定の要求では、取得前に推測で失敗を宣言してはならない`;

export async function POST(req: NextRequest) {
  const parsed = await parseAndValidateChatBody(req);
  if (parsed.error) return parsed.error;

  const body = parsed.body ?? {};
  const threadSession = getOrCreateThreadSessionId(req);
  const rateLimitError = enforceChatRateLimit(req, threadSession.sessionId);
  if (rateLimitError) return rateLimitError;

  const threadId: string | undefined =
    typeof body?.threadId === "string" ? body.threadId : undefined;
  const messages = flattenMessages(
    Array.isArray(body.messages) ? body.messages : [],
  );
  const lastUser =
    [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const backendMessages = buildBackendMessages(messages, lastUser);

  // ユーザー発言をスレッド履歴に追記（POC・サーバ内で完結）
  if (threadId && lastUser) {
    threadStore.appendMessage(threadSession.sessionId, threadId, {
      role: "user",
      content: lastUser,
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      try {
        // 1. Planner/Router(:4111) 1本呼び — POC9: Insight 直呼びを廃止。
        //    Planner が内部で ES Agent(:4222)/Connect Agent(:4333) に A2A 委任し、
        //    OpenUI Lang を生成して返す。
        let text = "⚠️ Planner Agent から応答を取得できませんでした。";
        let usedSkills: string[] = [];
        let plannerUsage: AgentUsage | null = null;
        let plannerModel: string | null = null;
        let metricStatus: "ok" | "fallback" | "error" = "error";
        try {
          const explanatoryQuery = isExplanatoryQuery(lastUser);
          const plannerMessages = explanatoryQuery
            ? backendMessages
            : await buildPlannerMessagesWithEsContext(
                backendMessages,
                lastUser,
              );
          let plannerResult = await callPlanner(plannerMessages, {
            structured: !explanatoryQuery,
          });

          if (!explanatoryQuery && isNonTerminalPlannerResult(plannerResult)) {
            plannerResult = await callPlanner(plannerMessages, {
              structured: true,
              requireCompletedFetch: true,
            });
          }

          usedSkills = sanitizeSkillNames(
            plannerResult.envelope?.skills?.length
              ? plannerResult.envelope.skills
              : plannerResult.executedSkills,
          );

          const activeOptionalSkills = loadActiveOptionalSkills();
          ({
            plannerResult,
            usedSkills,
          } = await recoverOptionalSkillAnswer({
            plannerResult,
            usedSkills,
            activeOptionalSkills,
            failurePatterns: OPTIONAL_SKILL_FAILURE_PATTERNS,
            userPrompt: lastUser,
            sanitizeSkillNames,
            retryPlannerWithInstructions: async (instructions) =>
              callPlanner(plannerMessages, {
                structured: true,
                requireCompletedFetch: true,
                additionalInstructions: instructions,
              }),
            callEsAgentWithInstructions: async (instructions) =>
              callEsAgent(plannerMessages, {
                additionalInstructions: instructions,
              }),
            mergeEsAgentResult: ({
              previousPlannerResult,
              esResult,
              directSkills,
            }) => ({
              ...previousPlannerResult,
              rawText: esResult.rawText,
              text: esResult.text,
              envelope: {
                status: "ok",
                delegatedTo: "es",
                dataFetchAttempted: true,
                toolCallsCount: esResult.outputItemCount ?? 0,
                failureReason: "",
                skills: directSkills,
                ui: esResult.text ?? "",
              },
              executedSkills: esResult.executedSkills,
              usage: esResult.usage,
              model: esResult.model,
              httpStatus: esResult.httpStatus,
              httpStatusText: esResult.httpStatusText,
              responseKeys: esResult.responseKeys,
              outputItemCount: esResult.outputItemCount,
              errorBodyPreview: esResult.errorBodyPreview,
              hasAuthorization: esResult.hasAuthorization,
            }),
          }));

          if (!explanatoryQuery && isNonTerminalPlannerResult(plannerResult)) {
            plannerResult = {
              rawText: plannerResult.rawText,
              envelope: {
                status: "error",
                delegatedTo: plannerResult.envelope?.delegatedTo ?? "unknown",
                dataFetchAttempted:
                  plannerResult.envelope?.dataFetchAttempted ?? false,
                toolCallsCount: plannerResult.envelope?.toolCallsCount ?? 0,
                failureReason:
                  plannerResult.envelope?.failureReason ??
                  "Planner returned a non-terminal response",
                ui: buildPlannerFailureOpenUi(
                  "検索結果を正しく取得できませんでした。もう一度検索してください。",
                ),
              },
              text: buildPlannerFailureOpenUi(
                "検索結果を正しく取得できませんでした。もう一度検索してください。",
              ),
              executedSkills: plannerResult.executedSkills,
              usage: plannerResult.usage,
              model: plannerResult.model,
              httpStatus: plannerResult.httpStatus,
              httpStatusText: plannerResult.httpStatusText,
              responseKeys: plannerResult.responseKeys,
              outputItemCount: plannerResult.outputItemCount,
              errorBodyPreview: plannerResult.errorBodyPreview,
              hasAuthorization: plannerResult.hasAuthorization,
            };
          }

          plannerUsage = plannerResult.usage;
          plannerModel = plannerResult.model;

          const plannerText = plannerResult.text;
          if (plannerText && plannerText.trim()) {
            text = plannerText;
            metricStatus =
              plannerResult.envelope?.status === "error" ? "error" : "ok";
          } else {
            console.error("[api/chat] Planner Agent returned empty text", {
              httpStatus: plannerResult.httpStatus,
              httpStatusText: plannerResult.httpStatusText,
              responseKeys: plannerResult.responseKeys,
              outputItemCount: plannerResult.outputItemCount,
              hasAuthorization: plannerResult.hasAuthorization,
              errorBodyPreview: plannerResult.errorBodyPreview,
            });
            const esFallback = await tryDirectEsEventOpenUi(lastUser);
            if (esFallback) {
              text = esFallback;
              metricStatus = "fallback";
            } else {
              text = buildPlannerFailureOpenUi(
                "Planner Agent が空応答を返しました。時間をおいて再実行してください。",
              );
              metricStatus = "error";
            }
          }
        } catch {
          text = buildPlannerFailureOpenUi(
            "Planner Agent の呼び出しに失敗しました。時間をおいて再実行してください。",
          );
          metricStatus = "error";
        }

        const normalized = appendSkillTraceOpenUi(
          await resolveOpenUiResponse({
            lastUser,
            text,
            generateOpenUiWithPlanner,
          }),
          usedSkills,
        );

        trackSkillUsage(usedSkills);
        void recordAgentMetric({
          source: "chat",
          model: plannerModel ?? PLANNER_MODEL_LABEL,
          input_tokens: plannerUsage?.inputTokens ?? 0,
          output_tokens: plannerUsage?.outputTokens ?? 0,
          total_tokens: plannerUsage?.totalTokens ?? 0,
          duration_ms: Date.now() - startedAt,
          skills: usedSkills,
          status: metricStatus,
        }).catch(() => {});

        // 2. OpenAI 互換 SSE としてチャンク送出（streaming 体感）
        // OpenUI Lang の空白・改行を壊さないよう、そのまま固定長で分割する。
        for (const part of splitForSse(normalized)) {
          controller.enqueue(encoder.encode(chunk(part)));
        }
        controller.enqueue(encoder.encode(chunk("", { done: true })));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));

        // アシスタント応答をスレッド履歴に追記（POC・サーバ内で完結）
        if (threadId && normalized) {
          threadStore.appendMessage(threadSession.sessionId, threadId, {
            role: "assistant",
            content: normalized,
          });
        }
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            chunk(
              `\n\n⚠️ エラー: ${err instanceof Error ? err.message : String(err)}`,
            ),
          ),
        );
        controller.enqueue(encoder.encode(chunk("", { done: true })));
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
