import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiToken } from "@/lib/adminApiAuth";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";

const PLANNER_URL = process.env.PLANNER_URL ?? "http://localhost:4111";

export async function POST(request: NextRequest) {
  const authError = requireAdminApiToken(request);
  if (authError) return authError;

  const { runId } = await request.json();
  const headers = await buildServiceAuthHeaders(PLANNER_URL, {
    "Content-Type": "application/json",
  });

  const response = await fetch(
    `${PLANNER_URL}/api/workflows/skill-workflow/resume?runId=${runId}`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        resumeData: { approved: true, comment: "LGTM" },
      }),
    },
  );
  if (!response.ok) {
    return NextResponse.json({ error: "resume failed" }, { status: 502 });
  }

  return NextResponse.json({ ok: true });
}
