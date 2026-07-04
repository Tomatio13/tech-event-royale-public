import test from "node:test";
import assert from "node:assert/strict";

async function loadPromptHelpers() {
  return import(new URL("./browserLocalPrompt.ts", import.meta.url).href);
}

function createEvent(overrides: Partial<{
  title: string;
  url: string;
  tags: string[];
}> = {}) {
  return {
    title: overrides.title ?? "AI駆動開発オペレーション勉強会 Vol.1",
    url: overrides.url ?? "https://example.com/events/1",
    tags: overrides.tags ?? ["AI", "開発効率化"],
  };
}

test("buildStructuredPromptAnswer normalizes raw prompt output", async () => {
  const { buildStructuredPromptAnswer } = await loadPromptHelpers();
  const events = [
    createEvent(),
    createEvent({
      title: "AI Dev Day 2026",
      url: "https://example.com/events/2",
      tags: ["AI", "Azure"],
    }),
  ];

  const output = buildStructuredPromptAnswer(
    "AI駆動開発オペレーション勉強会 Vol.1 が最初の候補です。\n- 更新が新しく、参加者も多いです。\nAzure 系の流れを見るなら AI Dev Day 2026 も次点です。",
    events,
  );

  assert.match(output, /^結論\nAI駆動開発オペレーション勉強会 Vol\.1 が最初の候補です。/);
  assert.match(output, /\n根拠\n- 更新が新しく、参加者も多いです。\n- Azure 系の流れを見るなら AI Dev Day 2026 も次点です。/);
  assert.match(output, /次の検索語候補: AI\(2\), (開発効率化|Azure)\(1\)/);
});

test("selectPromptAnswerCitations prefers mentioned event titles", async () => {
  const { selectPromptAnswerCitations } = await loadPromptHelpers();
  const events = [
    createEvent(),
    createEvent({
      title: "AI Dev Day 2026",
      url: "https://example.com/events/2",
      tags: ["AI", "Azure"],
    }),
    createEvent({
      title: "Claude Code 実践会",
      url: "https://example.com/events/3",
      tags: ["AI", "Claude"],
    }),
  ];

  const citations = selectPromptAnswerCitations(
    "AI Dev Day 2026 と Claude Code 実践会 を比較すると、前者の方が参加の伸びが強いです。",
    events,
  );

  assert.deepEqual(citations, [
    {
      title: "AI Dev Day 2026",
      url: "https://example.com/events/2",
    },
    {
      title: "Claude Code 実践会",
      url: "https://example.com/events/3",
    },
  ]);
});
