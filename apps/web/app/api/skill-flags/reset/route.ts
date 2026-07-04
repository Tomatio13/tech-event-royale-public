import { NextRequest } from "next/server";
import { requireAdminApiToken } from "@/lib/adminApiAuth";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";

/**
 * /api/skill-flags/reset — 全 Skill を ON にリセット（poc-app へのプロキシ）
 *
 * POC7 Step6・O7。デモ初期化用。
 */
const INSIGHT_URL = process.env.INSIGHT_URL ?? "http://localhost:4222";

export async function POST(request: NextRequest) {
  const authError = requireAdminApiToken(request);
  if (authError) return authError;

  try {
    const headers = await buildServiceAuthHeaders(INSIGHT_URL);
    const res = await fetch(`${INSIGHT_URL}/skill-flags/reset`, {
      method: "POST",
      headers,
    });
    const data = await res.json();
    return Response.json(data);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
