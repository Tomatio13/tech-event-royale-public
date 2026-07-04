/**
 * インメモリ スレッドストア（POC 用・サーバプロセス内で保持）。
 *
 * OpenUI react-headless の URL-based thread API 規約に対応:
 *   GET    /api/threads/get                → { threads, hasMore, nextCursor }
 *   GET    /api/threads/get?cursor=XXX     → ページネーション
 *   POST   /api/threads/create             → Thread 作成（body: { messages }）
 *   GET    /api/threads/get/:threadId      → Message[] 取得
 *   DELETE /api/threads/delete/:id         → 削除
 *   PATCH  /api/threads/update/:id         → 更新
 *
 * 本番では Mastra Memory / DB に置き換える。
 */

import { randomUUID } from "node:crypto";

export interface ChatMessage {
  role: "user" | "assistant" | "system" | "tool";
  content: string;
}

export interface Thread {
  id: string;
  title: string;
  createdAt: string;
  messages: ChatMessage[];
}

interface ThreadStoreState {
  sessions: Map<string, Map<string, Thread>>;
}

const MAX_THREADS_PER_SESSION = 50;
const MAX_MESSAGES_PER_THREAD = 100;
const MAX_MESSAGE_CHARS = 4_000;

const store = globalThis as typeof globalThis & {
  __openuiThreads?: ThreadStoreState;
};

if (!store.__openuiThreads) {
  store.__openuiThreads = {
    sessions: new Map<string, Map<string, Thread>>(),
  };
}

const state = store.__openuiThreads;

/** メッセージ配列からタイトルを推定 */
function deriveTitle(messages: unknown[]): string {
  const first = messages?.[0] as
    | { content?: unknown; message?: { content?: unknown } }
    | undefined;
  const raw = first?.content ?? first?.message?.content;
  const text =
    typeof raw === "string"
      ? raw
      : Array.isArray(raw)
        ? raw.map((c: { text?: string }) => c?.text ?? "").join("")
        : "";
  return text ? text.slice(0, 24) : "新しいチャット";
}

function getSessionThreads(sessionId: string): Map<string, Thread> {
  let threads = state.sessions.get(sessionId);
  if (!threads) {
    threads = new Map<string, Thread>();
    state.sessions.set(sessionId, threads);
  }
  return threads;
}

function normalizeMessage(input: unknown): ChatMessage {
  const message = input as { role?: string; content?: unknown };
  const rawContent =
    typeof message.content === "string"
      ? message.content
      : Array.isArray(message.content)
        ? message.content.map((c: { text?: string }) => c?.text ?? "").join("")
        : "";

  return {
    role: (
      message.role === "assistant" ||
      message.role === "system" ||
      message.role === "tool"
        ? message.role
        : "user"
    ) as ChatMessage["role"],
    content: rawContent.slice(0, MAX_MESSAGE_CHARS),
  };
}

function enforceSessionThreadLimit(threads: Map<string, Thread>) {
  if (threads.size <= MAX_THREADS_PER_SESSION) return;
  const oldest = Array.from(threads.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  while (threads.size > MAX_THREADS_PER_SESSION && oldest.length > 0) {
    const thread = oldest.shift();
    if (thread) threads.delete(thread.id);
  }
}

export const threadStore = {
  list(
    sessionId: string,
    cursor?: string | null,
  ): { threads: Thread[]; hasMore: boolean; nextCursor?: string } {
    const all = Array.from(getSessionThreads(sessionId).values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    // POC ではページネーション不要だが cursor は無視して全件返す
    void cursor;
    return { threads: all, hasMore: false };
  },

  get(sessionId: string, threadId: string): ChatMessage[] {
    return getSessionThreads(sessionId).get(threadId)?.messages ?? [];
  },

  create(sessionId: string, input: { messages?: unknown[] }): Thread {
    const threads = getSessionThreads(sessionId);
    const id = randomUUID();
    const messages = (input.messages ?? [])
      .map((message) => normalizeMessage(message))
      .slice(-MAX_MESSAGES_PER_THREAD);
    const thread: Thread = {
      id,
      title: deriveTitle(input.messages ?? []),
      createdAt: new Date().toISOString(),
      messages,
    };
    threads.set(id, thread);
    enforceSessionThreadLimit(threads);
    return thread;
  },

  delete(sessionId: string, id: string): void {
    getSessionThreads(sessionId).delete(id);
  },

  update(
    sessionId: string,
    id: string,
    patch: Partial<Pick<Thread, "title">>,
  ): Thread | null {
    const threads = getSessionThreads(sessionId);
    const t = threads.get(id);
    if (!t) return null;
    if (patch.title) t.title = patch.title.slice(0, 120);
    threads.set(id, t);
    return t;
  },

  /** Route Handler からメッセージ送信時に呼ばれる（履歴追記用） */
  appendMessage(sessionId: string, threadId: string, msg: ChatMessage): void {
    const t = getSessionThreads(sessionId).get(threadId);
    if (!t) return;
    t.messages.push({
      role: msg.role,
      content: msg.content.slice(0, MAX_MESSAGE_CHARS),
    });
    if (t.messages.length > MAX_MESSAGES_PER_THREAD) {
      t.messages.splice(0, t.messages.length - MAX_MESSAGES_PER_THREAD);
    }
  },
};
