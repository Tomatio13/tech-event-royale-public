import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const ADMIN_API_TOKEN =
  process.env.ADMIN_API_TOKEN ?? process.env.MANAGEMENT_API_TOKEN ?? "";

function safeEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  if (leftBytes.length !== rightBytes.length) return false;
  return timingSafeEqual(leftBytes, rightBytes);
}

export function requireAdminApiToken(req: NextRequest): NextResponse | null {
  if (!ADMIN_API_TOKEN) {
    return NextResponse.json(
      { error: "admin API disabled" },
      { status: 503 },
    );
  }

  const provided = req.headers.get("x-admin-token") ?? "";
  if (!provided || !safeEqual(provided, ADMIN_API_TOKEN)) {
    return NextResponse.json(
      { error: "admin authorization required" },
      { status: 401 },
    );
  }

  return null;
}
