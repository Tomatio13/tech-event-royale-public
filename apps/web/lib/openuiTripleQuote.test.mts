import test from "node:test";
import assert from "node:assert/strict";

import { createParser } from "@openuidev/react-lang";
import { techEventLibrary } from "./library";
import { normalizeOpenUiResponse } from "./openuiValidation";

/**
 * 画面描画の実体は @openuidev/react-lang の Renderer（createParser）。
 * サーバー側 isLikelyValidOpenUi は正規表現の軽いチェックで、triple-quote
 * の有無を問わず通過してしまう。本当に落ちるかは実際のパーサーで判定する。
 *
 * createParser は「set/push」を持つ Parser オブジェクトを返す（型定義参照）。
 */
const parser = createParser(techEventLibrary.toJSONSchema());

/** planner の生の出力（triple-quote あり）。トレース step adb69037 より再現。 */
const tripleQuoteOutput = `root = Stack([title, summary, chart])

title = TextContent("AI駆動開発：2025年イベント月別申込者数推移", "large-heavy")

summary = Card([
    MarkDownRenderer("""
2025年11月・12月の「AI駆動開発」関連イベントの実績を集計しました。
申込者数の推移は以下の通りです。
    """, "clear")
])

chart = Card([
    AreaChart(months, [Series("申込者数", applicants)], "natural", "開催月", "申込者数")
])

months = ["2025年11月", "2025年12月"]
applicants = [1499, 1150]`;

/** triple-quote を単一行 \"…\\n…\" に置き換えた修正版。 */
const singleQuoteOutput = `root = Stack([title, summary, chart])

title = TextContent("AI駆動開発：2025年イベント月別申込者数推移", "large-heavy")

summary = Card([
    MarkDownRenderer("2025年11月・12月の「AI駆動開発」関連イベントの実績を集計しました。\\n申込者数の推移は以下の通りです。", "clear")
])

chart = Card([
    AreaChart(months, [Series("申込者数", applicants)], "natural", "開催月", "申込者数")
])

months = ["2025年11月", "2025年12月"]
applicants = [1499, 1150]`;

function diagnose(label: string, input: string) {
  const result = parser.parse(input);
  const errCount = result.meta.errors?.length ?? 0;
  const errSummary = (result.meta.errors ?? []).map(
    (e: { component?: string; code?: string; message?: string }) =>
      `${e.component}:${e.code}`,
  );
  console.log(`[${label}] root=${result.root ? "ok" : "null"} errors=${errCount} ${JSON.stringify(errSummary)}`);
  return result;
}

test("triple-quote 版: MarkDownRenderer の excess-args エラーが出る", () => {
  const result = diagnose("triple-quote", tripleQuoteOutput);
  assert.ok(result.root, "root 自体は取れる");
  const hasExcess = (result.meta.errors ?? []).some(
    (e: { component?: string; code?: string }) =>
      e.component === "MarkDownRenderer" && e.code === "excess-args",
  );
  assert.ok(hasExcess, "triple-quote → MarkDownRenderer excess-args エラーあり");
});

test("単一行 quote 版: エラーなし", () => {
  const result = diagnose("single-quote", singleQuoteOutput);
  assert.ok(result.root, "root 自体は取れる");
  assert.equal((result.meta.errors ?? []).length, 0, "quote を直すとエラーゼロ");
});

/**
 * 修正B（サニタイザ）のエンドツーエンド検証。
 * planner の生出力（triple-quote あり）を normalizeOpenUiResponse に通すと、
 * 実パーサーで excess-args エラーが消えて AreaChart まで描画可能になる。
 */
test("修正B: triple-quote 生出力を normalize すると実パーサーでエラーゼロ", () => {
  const sanitized = normalizeOpenUiResponse(tripleQuoteOutput);
  assert.match(sanitized, /^root = Stack/, "正規化後も root で始まる");
  assert.doesNotMatch(sanitized, /"""/, "triple-quote は除去済み");

  const result = diagnose("sanitized", sanitized);
  assert.ok(result.root, "root は取れる");
  assert.equal((result.meta.errors ?? []).length, 0, "excess-args エラーが解消");

  // AreaChart が残っていることも確認（グラフまで描画できることの保証）
  const tree = JSON.stringify(result.root);
  assert.match(tree, /AreaChart/, "AreaChart ノードが保持されている");
});
