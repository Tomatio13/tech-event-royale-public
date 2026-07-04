import { NextRequest, NextResponse } from "next/server";
import { buildServiceAuthHeaders } from "@/lib/gcp/idToken";

const PLANNER_URL = process.env.PLANNER_URL ?? "http://localhost:4111";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ runId: string }> },
) {
  const { runId } = await context.params;

  const response = await fetch(
    `${PLANNER_URL}/api/workflows/skill-workflow/runs/${runId}`,
    {
      cache: "no-store",
      headers: await buildServiceAuthHeaders(PLANNER_URL),
    },
  );
  if (!response.ok) {
    return NextResponse.json({ error: "run fetch failed" }, { status: 502 });
  }

  const data = await response.json();
  return NextResponse.json(data);
}
