import { NextRequest, NextResponse } from "next/server";
import { applyThreadSessionCookie, getOrCreateThreadSessionId } from "@/lib/threadSession";
import { threadStore } from "@/lib/threadStore";

/** PATCH /api/threads/update/:id — スレッド更新（title 等） */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = getOrCreateThreadSessionId(req);
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const updated = threadStore.update(session.sessionId, id, { title: body.title });
  if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 });
  return applyThreadSessionCookie(NextResponse.json(updated), session);
}
