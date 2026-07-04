const METADATA_IDENTITY_BASE =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity'

async function fetchMetadataIdToken(audience: string): Promise<string | null> {
  try {
    const url = `${METADATA_IDENTITY_BASE}?audience=${encodeURIComponent(audience)}&format=full`
    const res = await fetch(url, {
      headers: { 'Metadata-Flavor': 'Google' },
      cache: 'no-store',
    })
    if (!res.ok) return null
    const token = (await res.text()).trim()
    return token || null
  } catch {
    return null
  }
}

function audienceFromUrl(input: string | URL): string {
  const url = typeof input === 'string' ? new URL(input) : input
  return url.origin
}

export async function fetchWithGoogleIdToken(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const targetUrl =
    input instanceof Request ? input.url : typeof input === 'string' ? input : input.toString()
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  const token = await fetchMetadataIdToken(audienceFromUrl(targetUrl))
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  return fetch(input, { ...init, headers })
}
