import test from "node:test";
import assert from "node:assert/strict";

import {
  containsInteractiveControls,
  containsNamedComponentArgs,
  isLikelyValidOpenUi,
  normalizeOpenUiResponse,
  normalizeTripleQuotes,
  stripCodeFence,
  toFallbackOpenUi,
} from "./openuiValidation";

test("stripCodeFence removes fenced wrapper", () => {
  const raw = "```openui\nroot = Stack([TextContent(\"ok\")])\n```";
  assert.equal(stripCodeFence(raw), 'root = Stack([TextContent("ok")])');
});

test("containsNamedComponentArgs detects unsupported named args", () => {
  assert.equal(
    containsNamedComponentArgs('root = Stack([Card(title="x", children=[y])])'),
    true,
  );
  assert.equal(containsNamedComponentArgs('root = Stack([Card([header, body])])'), false);
});

test("containsInteractiveControls detects non-readonly UI controls", () => {
  assert.equal(
    containsInteractiveControls('root = Stack([Form("search", Buttons([Button("再検索")]))])'),
    true,
  );
  assert.equal(
    containsInteractiveControls('root = Stack([Card([CardHeader("一覧"), Table([col1])])])'),
    false,
  );
});

test("isLikelyValidOpenUi accepts positional readonly OpenUI", () => {
  const input = 'root = Stack([Card([CardHeader("一覧"), Table([Col("列", ["a"])])])])';
  assert.equal(isLikelyValidOpenUi(input), true);
});

test("isLikelyValidOpenUi rejects named args, controls, and plain text", () => {
  assert.equal(isLikelyValidOpenUi('root = Stack([Card(title="bad")])'), false);
  assert.equal(isLikelyValidOpenUi('root = Stack([Button("再検索")])'), false);
  assert.equal(isLikelyValidOpenUi("イベントが見つかりませんでした"), false);
});

test("normalizeOpenUiResponse preserves valid OpenUI", () => {
  const input = 'root = Stack([TextContent("hello")])';
  assert.equal(normalizeOpenUiResponse(input), input);
});

test("normalizeOpenUiResponse falls back for invalid OpenUI", () => {
  const input = 'root = Stack([Card(title="bad")])';
  assert.equal(normalizeOpenUiResponse(input), toFallbackOpenUi(input));
});

test("normalizeOpenUiResponse falls back for interactive controls", () => {
  const input = 'root = Stack([Form("search", Buttons([Button("再検索")]))])';
  assert.equal(normalizeOpenUiResponse(input), toFallbackOpenUi(input));
});

test("normalizeTripleQuotes converts triple-quoted block to single-line string", () => {
  const input = 'MarkDownRenderer("""\nhello\nworld\n    """, "clear")';
  assert.equal(
    normalizeTripleQuotes(input),
    'MarkDownRenderer("hello\\nworld", "clear")',
  );
});

test("normalizeTripleQuotes escapes embedded double quotes", () => {
  const input = 'MarkDownRenderer("""say "hi" """)';
  assert.equal(normalizeTripleQuotes(input), 'MarkDownRenderer("say \\"hi\\"")');
});

test("normalizeTripleQuotes is a no-op for plain double-quoted strings", () => {
  const input = 'TextContent("hello", "large-heavy")';
  assert.equal(normalizeTripleQuotes(input), input);
});

test("normalizeOpenUiResponse repairs triple-quoted OpenUI to valid output", () => {
  const input = [
    'root = Stack([summary])',
    'summary = Card([MarkDownRenderer("""',
    "2025年11月・12月の実績を集計しました。",
    "申込者数の推移は以下の通りです。",
    '    """, "clear")])',
  ].join("\n");
  const result = normalizeOpenUiResponse(input);
  assert.match(result, /^root = Stack/);
  // triple-quote は単一行 \"…\\n…\" に置換され、excess-args の原因が消える
  assert.doesNotMatch(result, /"""/);
  assert.match(result, /"2025年11月・12月の実績を集計しました。\\n申込者数の推移は以下の通りです。"/);
});

test("normalizeOpenUiResponse still falls back when triple-quote repair cannot save the output", () => {
  // root = で始まらない純テキストは triple-quote を直しても invalid → fallback。
  // このとき fallback 先の文字列は「triple-quote 除去後」の本文を含む。
  const input = 'just """some""" text without root';
  const expected = toFallbackOpenUi(normalizeTripleQuotes(input));
  assert.equal(normalizeOpenUiResponse(input), expected);
});
