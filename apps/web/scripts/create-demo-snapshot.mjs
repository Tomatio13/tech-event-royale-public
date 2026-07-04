#!/usr/bin/env node
import { Client } from "@elastic/elasticsearch";
import { buildDemoSyncLog, toDemoSnapshot } from "./lib/demo-snapshot.mjs";

const DEFAULT_SOURCE_INDEX =
  process.env.DISCOVERY_EVENTS_SOURCE_INDEX ?? "discovery_events_snapshot";
const DEFAULT_TARGET_INDEX =
  process.env.DISCOVERY_EVENTS_TARGET_INDEX ?? "discovery_events_snapshot_demo";
const DEFAULT_SOURCE_SYNC_LOG_INDEX =
  process.env.DISCOVERY_SYNC_LOG_SOURCE_INDEX ?? "discovery_sync_log";
const DEFAULT_TARGET_SYNC_LOG_INDEX =
  process.env.DISCOVERY_SYNC_LOG_TARGET_INDEX ?? "discovery_sync_log_demo";

const ES_NODE =
  process.env.ES_NODE ??
  process.env.ES_URL ??
  "http://localhost:9200";
const ES_API_KEY = process.env.ES_API_KEY;
const PAGE_SIZE = 500;

function readOption(name, fallback) {
  const prefix = `--${name}=`;
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  if (!match) return fallback;
  return match.slice(prefix.length);
}

function hasFlag(flag) {
  return process.argv.includes(flag);
}

function buildClient() {
  return new Client({
    node: ES_NODE,
    ...(ES_API_KEY ? { auth: { apiKey: ES_API_KEY } } : {}),
  });
}

async function readAllDocs(client, indexName) {
  const docs = [];
  let searchAfter;

  while (true) {
    const result = await client.search({
      index: indexName,
      size: PAGE_SIZE,
      sort: [
        { started_at: { order: "asc", missing: "_last" } },
        { event_id: { order: "asc" } },
      ],
      search_after: searchAfter,
      query: { match_all: {} },
    });

    const hits = result.hits?.hits ?? [];
    docs.push(
      ...hits
        .map((hit) => hit._source)
        .filter(Boolean),
    );

    if (hits.length < PAGE_SIZE) break;
    const lastSort = hits[hits.length - 1]?.sort;
    if (!lastSort?.length) break;
    searchAfter = lastSort;
  }

  return docs;
}

async function recreateIndex(client, sourceIndex, targetIndex) {
  const sourceMapping = await client.indices.getMapping({ index: sourceIndex });
  const sourceDefinition = sourceMapping[sourceIndex];
  const mappings = sourceDefinition?.mappings ?? { properties: {} };
  const exists = await client.indices.exists({ index: targetIndex });

  if (exists) {
    await client.indices.delete({ index: targetIndex });
  }

  await client.indices.create({ index: targetIndex, mappings });
}

async function writeDocs(client, indexName, docs) {
  if (docs.length === 0) return;
  const operations = docs.flatMap((doc) => [
    { index: { _index: indexName, _id: doc.event_id } },
    doc,
  ]);
  await client.bulk({ refresh: "wait_for", operations });
}

async function recreateSyncLogIndex(client, sourceIndex, targetIndex) {
  const exists = await client.indices.exists({ index: sourceIndex });
  if (!exists) return false;
  await recreateIndex(client, sourceIndex, targetIndex);
  return true;
}

async function writeSyncLog(client, indexName, entry) {
  await client.index({
    index: indexName,
    document: entry,
    refresh: "wait_for",
  });
}

async function main() {
  const sourceIndex = readOption("source-index", DEFAULT_SOURCE_INDEX);
  const targetIndex = readOption("target-index", DEFAULT_TARGET_INDEX);
  const sourceSyncLogIndex = readOption(
    "source-sync-log-index",
    DEFAULT_SOURCE_SYNC_LOG_INDEX,
  );
  const targetSyncLogIndex = readOption(
    "target-sync-log-index",
    DEFAULT_TARGET_SYNC_LOG_INDEX,
  );
  const skipSyncLog = hasFlag("--skip-sync-log");

  if (!sourceIndex.trim() || !targetIndex.trim()) {
    throw new Error("source-index と target-index は空にできません。");
  }

  const client = buildClient();
  const startedAt = Date.now();
  const snapshotAt = new Date(startedAt).toISOString();

  console.error(
    `[demo-snapshot] source=${sourceIndex} target=${targetIndex} ES=${ES_NODE}`,
  );

  const sourceExists = await client.indices.exists({ index: sourceIndex });
  if (!sourceExists) {
    throw new Error(`source index が見つかりません: ${sourceIndex}`);
  }

  const sourceDocs = await readAllDocs(client, sourceIndex);
  const demoDocs = sourceDocs.map((doc) => toDemoSnapshot(doc, { snapshotAt }));

  await recreateIndex(client, sourceIndex, targetIndex);
  await writeDocs(client, targetIndex, demoDocs);

  if (!skipSyncLog) {
    const copied = await recreateSyncLogIndex(
      client,
      sourceSyncLogIndex,
      targetSyncLogIndex,
    );
    if (copied) {
      await writeSyncLog(
        client,
        targetSyncLogIndex,
        buildDemoSyncLog({
          eventCount: demoDocs.length,
          syncedAt: snapshotAt,
          durationMs: Date.now() - startedAt,
        }),
      );
    }
  }

  console.error(
    `[demo-snapshot] wrote ${demoDocs.length} docs to ${targetIndex}`,
  );
  console.error(
    `[demo-snapshot] set DISCOVERY_EVENTS_INDEX=${targetIndex}`,
  );
  if (!skipSyncLog) {
    console.error(
      `[demo-snapshot] set DISCOVERY_SYNC_LOG_INDEX=${targetSyncLogIndex}`,
    );
  }
}

main().catch((error) => {
  console.error(
    `[demo-snapshot] failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
