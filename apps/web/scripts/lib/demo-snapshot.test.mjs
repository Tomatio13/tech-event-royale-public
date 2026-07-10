import test from "node:test";
import assert from "node:assert/strict";
import { buildDemoSyncLog, toDemoSnapshot } from "./demo-snapshot.mjs";

test("toDemoSnapshot keeps venue fields while anonymizing user-visible text", () => {
  const source = {
    event_id: "12345",
    title: "Real Event Title",
    url: "https://connpass.com/event/12345/",
    catch_copy: "real catch",
    description_plain: "real description",
    organizer: "Real Group",
    place: "渋谷スクランブルスクエア",
    address: "東京都渋谷区",
    prefecture: "東京都",
    area: "東京",
    started_at: "2026-07-15T10:00:00+09:00",
    updated_at: "2026-07-10T10:00:00+09:00",
    accepted: 120,
    waiting: 12,
    limit: 150,
    lat: 35.0,
    lon: 139.0,
    tags_inferred: ["AI", "Cloud"],
    snapshot_at: "2026-07-03T00:00:00.000Z",
  };

  const demo = toDemoSnapshot(source, {
    snapshotAt: "2026-07-03T09:00:00.000Z",
  });

  assert.equal(demo.event_id.startsWith("demo-"), true);
  assert.notEqual(demo.title, source.title);
  assert.match(demo.title, /渋谷スクランブルスクエア/);
  assert.notEqual(demo.organizer, source.organizer);
  assert.notEqual(demo.url, source.url);
  assert.match(demo.url, /^https:\/\/example\.com\/demo-events\//);
  assert.equal(demo.place, source.place);
  assert.equal(demo.address, source.address);
  assert.equal(demo.area, source.area);
  assert.equal(demo.lat, source.lat);
  assert.equal(demo.lon, source.lon);
  assert.notEqual(demo.description_plain, source.description_plain);
  assert.deepEqual(demo.tags_inferred, source.tags_inferred);
  assert.equal(demo.accepted, source.accepted);
  assert.equal(demo.snapshot_at, "2026-07-03T09:00:00.000Z");
});

test("toDemoSnapshot keeps online venue fields as-is", () => {
  const demo = toDemoSnapshot({
    event_id: "67890",
    title: "Online Event",
    organizer: "Real Group",
    area: "オンライン",
    place: "オンライン配信",
    address: "オンライン開催",
    lat: null,
    lon: null,
    tags_inferred: ["Community"],
  });

  assert.equal(demo.place, "オンライン配信");
  assert.equal(demo.address, "オンライン開催");
  assert.equal(demo.lat, null);
  assert.equal(demo.lon, null);
});

test("toDemoSnapshot generates distinct titles for different source events", () => {
  const left = toDemoSnapshot({
    event_id: "left-1",
    title: "Source A",
    area: "東京",
    place: "渋谷スクランブルスクエア",
    started_at: "2026-07-15T10:00:00+09:00",
    tags_inferred: ["AI"],
  });
  const right = toDemoSnapshot({
    event_id: "right-2",
    title: "Source B",
    area: "東京",
    place: "渋谷スクランブルスクエア",
    started_at: "2026-07-15T10:00:00+09:00",
    tags_inferred: ["AI"],
  });

  assert.notEqual(left.title, right.title);
});

test("buildDemoSyncLog creates a success entry for ops views", () => {
  const entry = buildDemoSyncLog({
    eventCount: 42,
    syncedAt: "2026-07-03T09:00:00.000Z",
    durationMs: 321,
  });

  assert.deepEqual(entry, {
    synced_at: "2026-07-03T09:00:00.000Z",
    status: "success",
    event_count: 42,
    duration_ms: 321,
    error: undefined,
  });
});
