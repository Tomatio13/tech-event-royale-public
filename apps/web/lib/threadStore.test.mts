import test from "node:test";
import assert from "node:assert/strict";

import { threadStore } from "./threadStore.ts";

test("threadStore isolates threads by session", () => {
  const first = threadStore.create("session-a", {
    messages: [{ role: "user", content: "alpha" }],
  });
  const second = threadStore.create("session-b", {
    messages: [{ role: "user", content: "beta" }],
  });

  assert.equal(threadStore.list("session-a").threads.some((t) => t.id === first.id), true);
  assert.equal(threadStore.list("session-a").threads.some((t) => t.id === second.id), false);
  assert.equal(threadStore.get("session-b", first.id).length, 0);
});

test("threadStore caps message growth per thread", () => {
  const thread = threadStore.create("session-limit", { messages: [] });

  for (let index = 0; index < 120; index += 1) {
    threadStore.appendMessage("session-limit", thread.id, {
      role: "user",
      content: `message-${index}`,
    });
  }

  const messages = threadStore.get("session-limit", thread.id);
  assert.equal(messages.length, 100);
  assert.equal(messages[0]?.content, "message-20");
  assert.equal(messages.at(-1)?.content, "message-119");
});
