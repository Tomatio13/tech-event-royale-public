function compactWhitespace(value: string): string {
  return value.replace(/\s+/g, '')
}

export function readCompactEnv(name: string, fallback: string): string {
  const raw = process.env[name]
  if (!raw) return fallback

  const normalized = compactWhitespace(raw)
  return normalized.length > 0 ? normalized : fallback
}

