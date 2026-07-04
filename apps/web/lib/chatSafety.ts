import { NextRequest, NextResponse } from "next/server";

const MAX_CHAT_BODY_BYTES = 64 * 1024;
const MAX_CHAT_MESSAGES = 12;
const MAX_CHAT_MESSAGE_CHARS = 4_000;
const MAX_CHAT_THREAD_ID_CHARS = 128;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;

type ChatSafetyStore = Map<string, number[]>;

type ChatRequestBody = {
  threadId?: unknown;
  messages?: unknown;
};

function getChatSafetyStore(): ChatSafetyStore {
  const globalStore = globalThis as typeof globalThis & {
    __terChatRateLimitStore?: ChatSafetyStore;
  };

  if (!globalStore.__terChatRateLimitStore) {
    globalStore.__terChatRateLimitStore = new Map();
  }

  return globalStore.__terChatRateLimitStore;
}

function measureMessageContentLength(content: unknown): number {
  if (typeof content === "string") return content.length;
  if (!Array.isArray(content)) return 0;

  return content.reduce((total, item) => {
    if (!item || typeof item !== "object") return total;
    const text = "text" in item ? item.text : "";
    return total + (typeof text === "string" ? text.length : 0);
  }, 0);
}

function getClientAddress(req: NextRequest): string {
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim() || "unknown";
  }

  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function parseAndValidateChatBody(
  req: NextRequest,
): Promise<{ body: ChatRequestBody | null; error: NextResponse | null }> {
  const contentLengthHeader = req.headers.get("content-length");
  const contentLength = contentLengthHeader ? Number(contentLengthHeader) : 0;
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_CHAT_BODY_BYTES
  ) {
    return {
      body: null,
      error: NextResponse.json(
        { error: "chat request too large" },
        { status: 413 },
      ),
    };
  }

  const rawText = await req.text().catch(() => "");
  if (!rawText.trim()) {
    return { body: {}, error: null };
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_CHAT_BODY_BYTES) {
    return {
      body: null,
      error: NextResponse.json(
        { error: "chat request too large" },
        { status: 413 },
      ),
    };
  }

  let body: ChatRequestBody;
  try {
    const parsed = JSON.parse(rawText) as unknown;
    body =
      parsed && typeof parsed === "object"
        ? (parsed as ChatRequestBody)
        : {};
  } catch {
    return {
      body: null,
      error: NextResponse.json({ error: "invalid JSON body" }, { status: 400 }),
    };
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length > MAX_CHAT_MESSAGES) {
    return {
      body: null,
      error: NextResponse.json(
        { error: "too many chat messages" },
        { status: 400 },
      ),
    };
  }

  for (const message of messages) {
    const contentLength = measureMessageContentLength(
      message && typeof message === "object" && "content" in message
        ? message.content
        : undefined,
    );
    if (contentLength > MAX_CHAT_MESSAGE_CHARS) {
      return {
        body: null,
        error: NextResponse.json(
          { error: "chat message too long" },
          { status: 400 },
        ),
      };
    }
  }

  if (
    typeof body.threadId === "string" &&
    body.threadId.length > MAX_CHAT_THREAD_ID_CHARS
  ) {
    return {
      body: null,
      error: NextResponse.json(
        { error: "thread ID too long" },
        { status: 400 },
      ),
    };
  }

  return { body, error: null };
}

export function enforceChatRateLimit(
  req: NextRequest,
  sessionId: string,
): NextResponse | null {
  const now = Date.now();
  const clientAddress = getClientAddress(req);
  const key = clientAddress !== "unknown" ? clientAddress : sessionId;
  const store = getChatSafetyStore();
  const timestamps = (store.get(key) ?? []).filter(
    (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
  );

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    return NextResponse.json(
      { error: "too many chat requests" },
      {
        status: 429,
        headers: { "Retry-After": String(RATE_LIMIT_WINDOW_MS / 1000) },
      },
    );
  }

  timestamps.push(now);
  store.set(key, timestamps);

  if (store.size > 512) {
    for (const [storedKey, storedTimestamps] of store.entries()) {
      const fresh = storedTimestamps.filter(
        (timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS,
      );
      if (fresh.length === 0) {
        store.delete(storedKey);
      } else {
        store.set(storedKey, fresh);
      }
    }
  }

  return null;
}
