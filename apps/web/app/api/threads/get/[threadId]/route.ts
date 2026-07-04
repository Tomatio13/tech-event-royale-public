import { NextRequest, NextResponse } from "next/server";
import { applyThreadSessionCookie, getOrCreateThreadSessionId } from "@/lib/threadSession";
import { threadStore } from "@/lib/threadStore";

/**
 * GET /api/threads/get/:threadId — 個別スレッドのメッセージ一覧取得
 * react-headless の loadThread が呼ぶ。戻り値は Message[]（fromApi で変換される）。
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ threadId: string }> },
) {
  const session = getOrCreateThreadSessionId(req);
  const { threadId } = await params;
  const messages = threadStore.get(session.sessionId, threadId);
  // OpenAI 形式で返す（messageFormat=openAIMessageFormat の fromApi が期待する形状）
  return applyThreadSessionCookie(
    NextResponse.json(messages.map((m) => ({ role: m.role, content: m.content }))),
    session,
  );
}
