import test from "node:test";
import assert from "node:assert/strict";

import { isDemoIndexName, toPrimaryIndexName } from "./index-name.ts";

test("isDemoIndexName returns true only for demo indices", () => {
  assert.equal(isDemoIndexName("discovery_events_snapshot_demo"), true);
  assert.equal(isDemoIndexName("discovery_events_snapshot"), false);
  assert.equal(isDemoIndexName(""), false);
  assert.equal(isDemoIndexName(undefined), false);
});

test("toPrimaryIndexName strips only the demo suffix", () => {
  assert.equal(
    toPrimaryIndexName("discovery_events_snapshot_demo"),
    "discovery_events_snapshot",
  );
  assert.equal(toPrimaryIndexName("discovery_sync_log_demo"), "discovery_sync_log");
  assert.equal(toPrimaryIndexName("discovery_events_snapshot"), null);
  assert.equal(toPrimaryIndexName(undefined), null);
});
