import { NextRequest, NextResponse } from "next/server";
import { applyThreadSessionCookie, getOrCreateThreadSessionId } from "@/lib/threadSession";
import { threadStore } from "@/lib/threadStore";

/**
 * GET /api/threads/get (?cursor=) — スレッド一覧
 * OpenUI react-headless URL-based thread API 規約に対応。
 */
export async function GET(req: NextRequest) {
  const session = getOrCreateThreadSessionId(req);
  const cursor = req.nextUrl.searchParams.get("cursor");
  const result = threadStore.list(session.sessionId, cursor);
  return applyThreadSessionCookie(NextResponse.json(result), session);
}
