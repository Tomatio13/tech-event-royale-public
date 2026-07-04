import { NextRequest, NextResponse } from "next/server";
import { applyThreadSessionCookie, getOrCreateThreadSessionId } from "@/lib/threadSession";
import { threadStore } from "@/lib/threadStore";

/**
 * POST /api/threads/create — スレッド作成
 * body: { messages: OpenAIMessage[] }（react-headless が messageFormat.toApi で変換済み）
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const session = getOrCreateThreadSessionId(req);
  const thread = threadStore.create(session.sessionId, { messages: body.messages });
  return applyThreadSessionCookie(NextResponse.json(thread), session);
}
