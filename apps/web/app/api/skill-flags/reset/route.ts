import { NextRequest } from "next/server";
import { requireAdminApiToken } from "@/lib/adminApiAuth";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";

/**
 * /api/skill-flags/reset — 全 Skill を ON にリセット
 *
 * ES Agent / Connect Agent / Web 直実行のローカル Skill をまとめて初期化する。
 */
const INSIGHT_URL =
  process.env.ES_AGENT_URL ??
  process.env.INSIGHT_URL ??
  "http://localhost:4222";
const CONNECT_URL = process.env.CONNECT_URL ?? "http://localhost:4333";

async function fetchFlags(
  url: string,
): Promise<Record<string, boolean> | null> {
  try {
    const res = await fetch(`${url}/skill-flags`, {
      headers: await buildServiceAuthHeaders(url),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { flags?: Record<string, boolean> };
    return data.flags ?? null;
  } catch {
    return null;
  }
}

async function buildMergedFlags(): Promise<Record<string, boolean>> {
  const [insightFlags, connectFlags] = await Promise.all([
    fetchFlags(INSIGHT_URL),
    fetchFlags(CONNECT_URL),
  ]);
  return {
    ...(insightFlags ?? {}),
    ...(connectFlags ?? {}),
  };
}

async function resetRemoteFlags(url: string): Promise<void> {
  const headers = await buildServiceAuthHeaders(url);
  const res = await fetch(`${url}/skill-flags/reset`, {
    method: "POST",
    headers,
  });
  if (!res.ok) {
    throw new Error(`skill-flags reset failed: ${url}`);
  }
}

export async function POST(request: NextRequest) {
  const authError = requireAdminApiToken(request);
  if (authError) return authError;

  try {
    await Promise.all([resetRemoteFlags(INSIGHT_URL), resetRemoteFlags(CONNECT_URL)]);
    return Response.json({
      flags: await buildMergedFlags(),
      message: "全 Skill を ON にリセットしました",
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
