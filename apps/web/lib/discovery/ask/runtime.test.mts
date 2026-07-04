import test from "node:test";
import assert from "node:assert/strict";

async function loadRuntime() {
  return import(new URL("./runtime.ts", import.meta.url).href);
}

test("inspectBrowserLocalRuntime falls back when WebGPU is unavailable", () => {
  return loadRuntime().then(({ inspectBrowserLocalRuntime }) => {
  const result = inspectBrowserLocalRuntime({
    hasWindow: true,
    hasNavigator: true,
    hasWebGpu: false,
    hasPromptApi: false,
  });

  assert.equal(result.nextState, "fallback-active");
  assert.equal(result.modelLabel, "rule-based-fallback");
  assert.match(result.detail, /Prompt API/);
  });
});

test("inspectBrowserLocalRuntime marks prompt api path ready", () => {
  return loadRuntime().then(({ inspectBrowserLocalRuntime }) => {
  const result = inspectBrowserLocalRuntime({
    hasWindow: true,
    hasNavigator: true,
    hasWebGpu: true,
    hasPromptApi: true,
  });

  assert.equal(result.nextState, "ready");
  assert.equal(result.modelLabel, "chrome-prompt-api");
  assert.match(result.detail, /Prompt API/);
  });
});

test("inspectBrowserLocalRuntime errors before client runtime is available", () => {
  return loadRuntime().then(({ inspectBrowserLocalRuntime }) => {
  const result = inspectBrowserLocalRuntime({
    hasWindow: false,
    hasNavigator: false,
    hasWebGpu: false,
    hasPromptApi: false,
  });

  assert.equal(result.nextState, "error");
  assert.equal(result.modelLabel, "client-runtime-missing");
  });
});
