import test from "node:test";
import assert from "node:assert/strict";

import {
  initialRenderState,
  nextRenderStateFromError,
  nextRenderStateFromParse,
  separateContentAndContext,
  shouldRenderMarkdownFallback,
} from "./assistantRenderState";

test("separateContentAndContext unwraps content tag", () => {
  const raw = '<content type="text">root = Stack([TextContent("ok")])</content>';
  const result = separateContentAndContext(raw);
  assert.equal(result.content, 'root = Stack([TextContent("ok")])');
  assert.equal(result.contextString, null);
});

test("separateContentAndContext extracts trailing context", () => {
  const raw = 'root = Stack([TextContent("ok")])<context>{"event_id":1}</context>';
  const result = separateContentAndContext(raw);
  assert.equal(result.content, 'root = Stack([TextContent("ok")])');
  assert.equal(result.contextString, '{"event_id":1}');
});

test("initialRenderState is pending for non-empty content", () => {
  assert.equal(initialRenderState('root = Stack([TextContent("ok")])'), "pending");
});

test("initialRenderState is fallback for empty content", () => {
  assert.equal(initialRenderState("   "), "fallback");
});

test("nextRenderStateFromParse marks history message renderable once root exists", () => {
  const next = nextRenderStateFromParse({
    isStreaming: false,
    hasRoot: true,
    current: "pending",
  });
  assert.equal(next, "renderable");
});

test("nextRenderStateFromParse falls back when parse has no root", () => {
  const next = nextRenderStateFromParse({
    isStreaming: false,
    hasRoot: false,
    current: "pending",
  });
  assert.equal(next, "fallback");
});

test("nextRenderStateFromParse does not change while streaming", () => {
  const next = nextRenderStateFromParse({
    isStreaming: true,
    hasRoot: false,
    current: "pending",
  });
  assert.equal(next, "pending");
});

test("nextRenderStateFromError falls back only for non-streaming real errors", () => {
  assert.equal(
    nextRenderStateFromError({
      isStreaming: false,
      errorCount: 1,
      current: "pending",
    }),
    "fallback",
  );
  assert.equal(
    nextRenderStateFromError({
      isStreaming: true,
      errorCount: 1,
      current: "pending",
    }),
    "pending",
  );
  assert.equal(
    nextRenderStateFromError({
      isStreaming: false,
      errorCount: 0,
      current: "renderable",
    }),
    "renderable",
  );
});

test("shouldRenderMarkdownFallback only triggers for settled fallback state", () => {
  assert.equal(
    shouldRenderMarkdownFallback({ isStreaming: false, renderState: "fallback" }),
    true,
  );
  assert.equal(
    shouldRenderMarkdownFallback({ isStreaming: false, renderState: "pending" }),
    false,
  );
  assert.equal(
    shouldRenderMarkdownFallback({ isStreaming: true, renderState: "fallback" }),
    false,
  );
});
