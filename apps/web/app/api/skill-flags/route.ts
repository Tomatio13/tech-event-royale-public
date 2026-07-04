import { NextRequest } from "next/server";
import { requireAdminApiToken } from "@/lib/adminApiAuth";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";

/**
 * /api/skill-flags — Skill ON/OFF 状態の取得・更新（poc-app へのプロキシ）
 *
 * POC7 Step6・O7。Next.js から直接 poc-app(:4222) の /skill-flags を叩くと
 * CORS に引っかかるため、サーバ側でプロキシする。
 *
 * GET  → 現在の ON/OFF 一覧を取得
 * POST → 個別 Skill の ON/OFF を切り替え（body: {skillName, enabled}）
 */
const INSIGHT_URL = process.env.INSIGHT_URL ?? "http://localhost:4222";

export async function GET() {
  try {
    const res = await fetch(`${INSIGHT_URL}/skill-flags`, {
      headers: await buildServiceAuthHeaders(INSIGHT_URL),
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

export async function POST(req: NextRequest) {
  const authError = requireAdminApiToken(req);
  if (authError) return authError;

  try {
    const body = await req.json();
    const headers = await buildServiceAuthHeaders(INSIGHT_URL, {
      "Content-Type": "application/json",
    });
    const res = await fetch(`${INSIGHT_URL}/skill-flags`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      return Response.json(data, { status: res.status });
    }
    return Response.json(data);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 },
    );
  }
}
