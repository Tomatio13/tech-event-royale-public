const METADATA_IDENTITY_BASE =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity";

async function fetchMetadataIdToken(audience: string): Promise<string | null> {
  try {
    const url = `${METADATA_IDENTITY_BASE}?audience=${encodeURIComponent(audience)}&format=full`;
    const res = await fetch(url, {
      headers: { "Metadata-Flavor": "Google" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const token = (await res.text()).trim();
    return token || null;
  } catch {
    return null;
  }
}

export async function buildServiceAuthHeaders(
  audienceBaseUrl: string,
  init?: HeadersInit,
): Promise<Headers> {
  const headers = new Headers(init);
  const token = await fetchMetadataIdToken(audienceBaseUrl);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return headers;
}
