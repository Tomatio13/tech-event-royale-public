import test from "node:test";
import assert from "node:assert/strict";

import {
  appendSkillTraceOpenUi,
  sanitizeSkillNames,
} from "./openuiSkillTrace.ts";

test("sanitizeSkillNames keeps only well-formed skill names", () => {
  assert.deepEqual(
    sanitizeSkillNames([
      "predict-attendance",
      "Detect-Conflict",
      "../etc/passwd",
      "skills/predict-attendance/SKILL.md",
      "a".repeat(100),
      42,
      "predict-attendance", // 重複
    ]),
    ["predict-attendance", "detect-conflict"],
  );
});

test("sanitizeSkillNames returns empty array for non-array input", () => {
  assert.deepEqual(sanitizeSkillNames(undefined), []);
  assert.deepEqual(sanitizeSkillNames("predict-attendance"), []);
});

test("sanitizeSkillNames caps the number of skills", () => {
  const names = Array.from({ length: 10 }, (_, i) => `skill-${i}`);
  assert.equal(sanitizeSkillNames(names).length, 5);
});

test("appendSkillTraceOpenUi appends a footer and keeps body definitions", () => {
  const body = [
    "root = Stack([title])",
    'title = TextContent("イベント一覧", "large-heavy")',
  ].join("\n");
  const result = appendSkillTraceOpenUi(body, ["predict-attendance"]);

  assert.match(
    result,
    /^root = Stack\(\[__skillTraceBody, __skillTraceNote\], "column", "s"\)/,
  );
  assert.match(result, /__skillTraceBody = Stack\(\[title\]\)/);
  assert.match(
    result,
    /__skillTraceNote = TextContent\("📖 使用したスキル: skills\/predict-attendance\/SKILL\.md", "small"\)/,
  );
  assert.match(result, /title = TextContent\("イベント一覧", "large-heavy"\)/);
});

test("appendSkillTraceOpenUi joins multiple skills", () => {
  const result = appendSkillTraceOpenUi("root = Stack([x])", [
    "predict-attendance",
    "detect-conflict",
  ]);
  assert.match(
    result,
    /skills\/predict-attendance\/SKILL\.md, skills\/detect-conflict\/SKILL\.md/,
  );
});

test("appendSkillTraceOpenUi is a no-op without skills or valid OpenUI", () => {
  assert.equal(appendSkillTraceOpenUi("root = Stack([x])", []), "root = Stack([x])");
  assert.equal(
    appendSkillTraceOpenUi("プレーンテキスト応答", ["predict-attendance"]),
    "プレーンテキスト応答",
  );
});

test("appendSkillTraceOpenUi only renames the first root definition", () => {
  const body = 'root = Stack([note])\nnote = MarkDownRenderer("root = x", "clear")';
  const result = appendSkillTraceOpenUi(body, ["density-map"]);
  assert.match(result, /__skillTraceBody = Stack\(\[note\]\)/);
  assert.match(result, /MarkDownRenderer\("root = x", "clear"\)/);
});
