import { describe, expect, it } from "vitest";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import type { ThreadsChat } from "../src/threads/types.js";

describe("ThreadsChat", () => {
  it("is satisfied by an object with only the four original members", () => {
    const chat: ThreadsChat = Object.assign(document.createElement("div"), {
      threadId: "t1" as string | null,
      conversationStore: new SessionStorageStore("type"),
      switchThread: () => Promise.resolve(),
      deleteThread: () => undefined,
    });
    expect(chat.renameThread).toBeUndefined();
    expect(chat.formatRelativeTime).toBeUndefined();
  });
});
