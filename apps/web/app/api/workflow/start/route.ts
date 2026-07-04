import { NextRequest, NextResponse } from "next/server";
import { requireAdminApiToken } from "@/lib/adminApiAuth";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";

const PLANNER_URL = process.env.PLANNER_URL ?? "http://localhost:4111";

export async function POST(request: NextRequest) {
  const authError = requireAdminApiToken(request);
  if (authError) return authError;

  const { request: userRequest } = await request.json();
  const headers = await buildServiceAuthHeaders(PLANNER_URL, {
    "Content-Type": "application/json",
  });

  const createResponse = await fetch(
    `${PLANNER_URL}/api/workflows/skill-workflow/create-run`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    },
  );
  if (!createResponse.ok) {
    return NextResponse.json({ error: "create-run failed" }, { status: 502 });
  }

  const { runId } = await createResponse.json();

  const startResponse = await fetch(
    `${PLANNER_URL}/api/workflows/skill-workflow/start?runId=${runId}`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ inputData: { request: userRequest } }),
    },
  );
  if (!startResponse.ok) {
    return NextResponse.json({ error: "start failed" }, { status: 502 });
  }

  return NextResponse.json({ runId });
}
