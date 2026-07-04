import { NextRequest, NextResponse } from "next/server";
import { applyThreadSessionCookie, getOrCreateThreadSessionId } from "@/lib/threadSession";
import { threadStore } from "@/lib/threadStore";

/** DELETE /api/threads/delete/:id */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = getOrCreateThreadSessionId(req);
  const { id } = await params;
  threadStore.delete(session.sessionId, id);
  return applyThreadSessionCookie(NextResponse.json({ ok: true }), session);
}
