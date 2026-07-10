const DEMO_INDEX_SUFFIX = "_demo";

export function isDemoIndexName(indexName?: string | null): boolean {
  return indexName?.trim().endsWith(DEMO_INDEX_SUFFIX) ?? false;
}

export function toPrimaryIndexName(indexName?: string | null): string | null {
  const normalized = indexName?.trim();
  if (!normalized || !normalized.endsWith(DEMO_INDEX_SUFFIX)) {
    return null;
  }
  return normalized.slice(0, -DEMO_INDEX_SUFFIX.length) || null;
}
