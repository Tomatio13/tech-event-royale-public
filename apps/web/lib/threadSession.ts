import { randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const THREAD_SESSION_COOKIE = "ter_thread_session";

const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function getOrCreateThreadSessionId(req: NextRequest): {
  sessionId: string;
  isNew: boolean;
} {
  const existing = req.cookies.get(THREAD_SESSION_COOKIE)?.value?.trim();
  if (existing) {
    return { sessionId: existing, isNew: false };
  }

  return { sessionId: randomUUID(), isNew: true };
}

export function applyThreadSessionCookie(
  response: NextResponse,
  session: { sessionId: string; isNew: boolean },
): NextResponse {
  if (!session.isNew) return response;

  response.cookies.set({
    name: THREAD_SESSION_COOKIE,
    value: session.sessionId,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
  return response;
}
