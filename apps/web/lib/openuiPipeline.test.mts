import test from "node:test";
import assert from "node:assert/strict";

import { resolveOpenUiResponse } from "./openuiPipeline";
import { toFallbackOpenUi } from "./openuiValidation";

test("passes through valid readonly OpenUI without planner call", async () => {
  let callCount = 0;
  const result = await resolveOpenUiResponse({
    lastUser: "衝突を見せて",
    text: 'root = Stack([Card([CardHeader("衝突候補"), Table([Col("列", ["値"])])])])',
    generateOpenUiWithPlanner: async () => {
      callCount += 1;
      return null;
    },
  });

  assert.equal(callCount, 0);
  assert.equal(result, 'root = Stack([Card([CardHeader("衝突候補"), Table([Col("列", ["値"])])])])');
});

test("converts detect-conflict style JSON via planner to readonly OpenUI", async () => {
  const skillJson = JSON.stringify({
    pair_count: 1,
    event_count: 2,
    notable_count: 1,
    pairs: [
      {
        overlap_minutes: 120,
        notable: true,
        venue: { relation: "different", note: "会場A / 会場B" },
        event_a: { title: "A", fill: { ratio: 0.8, accepted: 80, limit: 100 } },
        event_b: { title: "B", fill: { ratio: null, accepted: 25, limit: null } },
      },
    ],
  });

  const prompts: string[] = [];
  const result = await resolveOpenUiResponse({
    lastUser: "2026年7月の重なりを見せて",
    text: skillJson,
    generateOpenUiWithPlanner: async (prompt) => {
      prompts.push(prompt);
      return 'root = Stack([Card([CardHeader("衝突候補"), Table([Col("イベント", ["A", "B"]), Col("重なり", [120, 120], "number")])])])';
    },
  });

  assert.equal(prompts.length, 0);
  assert.match(result, /^root = Stack/);
  assert.match(result, /Tech Event Royale - 競合検出/);
  assert.match(result, /重複ペア数/);
  assert.match(result, /Col\("イベントA", \["A"\]\)/);
  assert.match(result, /Col\("A詳細", \["\? \| 会場不明 \| 80\/100"\]\)/);
  assert.match(result, /Col\("イベントB", \["B"\]\)/);
  assert.match(result, /Col\("B詳細", \["\? \| 会場不明 \| 25名"\]\)/);
  assert.match(result, /different \| 会場A \/ 会場B/);
  assert.match(result, /"2"/);
  assert.match(result, /"1"/);
});

test("keeps detect-conflict rows faithful to source JSON", async () => {
  const skillJson = JSON.stringify({
    pair_count: 2,
    total_pair_count: 5,
    event_count: 91,
    notable_count: 2,
    truncated: true,
    note: "材料を並べただけです。",
    pairs: [
      {
        overlap_minutes: 120,
        venue: {
          relation: "different",
          note: "会場A: 麻布台ヒルズ / 会場B: ファインディ株式会社",
        },
        event_a: {
          title: "JAWS-UG AI-DLC #01",
          started_at: "2026-07-01T19:00:00+09:00",
          place: "麻布台ヒルズ",
          fill: { accepted: 87, limit: null },
        },
        event_b: {
          title: "トークンマキシング？トークン最適化？meet up！",
          started_at: "2026-07-01T19:00:00+09:00",
          place: "ファインディ株式会社",
          fill: { accepted: 65, limit: null },
        },
      },
      {
        overlap_minutes: 120,
        venue: {
          relation: "different",
          note: "会場A: 麻布台ヒルズ / 会場B: Sansan株式会社 本社",
        },
        event_a: {
          title: "JAWS-UG AI-DLC #01",
          started_at: "2026-07-01T19:00:00+09:00",
          place: "麻布台ヒルズ",
          fill: { accepted: 87, limit: null },
        },
        event_b: {
          title: "SaaS is Deadでの変化。各社の現在地と真偽を振り返る",
          started_at: "2026-07-01T19:00:00+09:00",
          place: "Sansan株式会社 本社",
          fill: { accepted: 19, limit: null },
        },
      },
    ],
  });

  const result = await resolveOpenUiResponse({
    lastUser: "東京都の重なりを見せて",
    text: skillJson,
    generateOpenUiWithPlanner: async () => {
      throw new Error("planner should not be called");
    },
  });

  assert.match(result, /JAWS-UG AI-DLC #01/);
  assert.match(result, /トークンマキシング？トークン最適化？meet up！/);
  assert.match(result, /SaaS is Deadでの変化。各社の現在地と真偽を振り返る/);
  assert.match(result, /会場A: 麻布台ヒルズ \/ 会場B: ファインディ株式会社/);
  assert.match(result, /検出された重複ペア（上位2件）/);
  assert.match(result, /"91"/);
  assert.match(result, /"5"/);
});

test("repairs planner output when first generation uses named args", async () => {
  const calls: string[] = [];
  const result = await resolveOpenUiResponse({
    lastUser: "重なり候補を見せて",
    text: '{"pair_count":1}',
    generateOpenUiWithPlanner: async (prompt) => {
      calls.push(prompt);
      if (calls.length === 1) {
        return 'root = Stack([Card(title="衝突候補", children=[table])])';
      }
      return 'root = Stack([Card([CardHeader("衝突候補"), Table([Col("イベント", ["A"])])])])';
    },
  });

  assert.equal(calls.length, 2);
  assert.match(calls[1], /壊れています/);
  assert.equal(
    result,
    'root = Stack([Card([CardHeader("衝突候補"), Table([Col("イベント", ["A"])])])])',
  );
});

test("falls back when planner keeps returning invalid or interactive UI", async () => {
  const source = '{"pair_count":0,"pairs":[]}';
  const result = await resolveOpenUiResponse({
    lastUser: "重なりある？",
    text: source,
    generateOpenUiWithPlanner: async () =>
      'root = Stack([Form("search", Buttons([Button("再検索")]))])',
  });

  assert.equal(result, toFallbackOpenUi(source));
});
