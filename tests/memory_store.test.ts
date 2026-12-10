import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import * as index from "../src/index.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

const msg = (id: string, content: string) => ({ id, role: "user", content }) as never;

function recordWrites(): string[] {
  const writes: string[] = [];
  for (const name of ["sessionStorage", "localStorage"] as const) {
    const real = globalThis[name];
    vi.stubGlobal(name, {
      get length() {
        return real?.length ?? 0;
      },
      key: (index: number) => real?.key?.(index) ?? null,
      getItem: (key: string) => real?.getItem?.(key) ?? null,
      removeItem: (key: string) => real?.removeItem?.(key),
      clear: () => real?.clear?.(),
      setItem: (key: string, value: string) => {
        writes.push(`${name}:${key}`);
        real?.setItem?.(key, value);
      },
    });
  }
  return writes;
}

async function chatRunWith(store: ClientConversationStore): Promise<void> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("id", "memory");
  el.setAttribute("endpoint", "/agent/");
  const handle = makeFakeAgent({
    script: (emit) => {
      emit.runStart();
      emit.textEnd("an answer");
      emit.runEnd();
    },
  });
  el.agentFactory = () => handle.agent;
  el.conversationStore = store;
  document.body.appendChild(el);
  const input = el.shadowRoot?.querySelector(".input") as HTMLTextAreaElement;
  input.value = "a sensitive question";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }),
  );
  await vi.waitFor(() => expect(el.shadowRoot?.textContent).toContain("an answer"));
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("MemoryStore", () => {
  beforeAll(() => {
    defineChat();
  });
  beforeEach(() => {
    document.body.innerHTML = "";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is exported from the root entry", () => {
    expect(index.MemoryStore).toBe(MemoryStore);
  });

  it("lets a chat run a turn and writes nothing to either Web Storage", async () => {
    const writes = recordWrites();
    await chatRunWith(new MemoryStore());
    expect(writes).toEqual([]);
  });

  it("falsifier: the default store does write under the same recorder", async () => {
    const writes = recordWrites();
    await chatRunWith(new SessionStorageStore());
    expect(writes.length).toBeGreaterThan(0);
  });

  it("round-trips messages, titles, checkpoints and the thread list", async () => {
    const store = new MemoryStore();
    const id = store.threadId();
    expect(store.threadId()).toBe(id);
    expect(store.isUnsent(id)).toBe(true);
    store.saveMessages(id, [msg("m1", "hello there")]);
    expect(store.isUnsent(id)).toBe(false);
    expect(await store.loadMessages(id)).toEqual([msg("m1", "hello there")]);
    expect(await store.loadMessages("absent")).toBeNull();
    store.saveCheckpoint(id, { toolCallId: "c1" });
    expect(store.loadCheckpoint(id)).toEqual({ toolCallId: "c1" });
    store.saveCheckpoint(id, null);
    expect(store.loadCheckpoint(id)).toBeNull();
    store.saveMessages(id, [msg("m1", "hello there"), msg("m2", "again")]);
    store.renameThread(id, "Renamed");
    store.renameThread("absent", "ignored");
    store.saveMessages(id, [msg("m1", "changed")]);
    const [row, ...rest] = await store.listThreads();
    expect(rest).toEqual([]);
    expect(row?.title).toBe("Renamed");
    expect(row?.preview).toBe("changed");
  });

  it("saves the answer's raw text as the preview, markup unstripped", async () => {
    const store = new MemoryStore();
    store.saveMessages("t1", [msg("m1", "Call `__init__` first")]);
    const [row] = await store.listThreads();
    expect(row?.preview).toBe("Call `__init__` first");
  });

  it("starts a new thread without dropping the old one, and orders newest first", async () => {
    vi.spyOn(Date, "now").mockReturnValueOnce(1).mockReturnValueOnce(2);
    const store = new MemoryStore();
    const first = store.threadId();
    store.saveMessages(first, [msg("a", "first")]);
    const second = store.newThread();
    store.saveMessages(second, [msg("b", "second")]);
    expect((await store.listThreads()).map((t) => t.threadId)).toEqual([second, first]);
    store.setActiveThread(first);
    expect(store.threadId()).toBe(first);
    vi.restoreAllMocks();
  });

  it("clear(threadId) drops one thread and its active pointer", async () => {
    const store = new MemoryStore();
    const id = store.threadId();
    store.saveMessages(id, [msg("a", "x")]);
    store.saveCheckpoint(id, { toolCallId: "c" });
    const other = store.newThread();
    store.saveMessages(other, [msg("b", "y")]);
    store.clear(id);
    expect(await store.loadMessages(id)).toBeNull();
    expect(store.loadCheckpoint(id)).toBeNull();
    expect(store.threadId()).toBe(other);
    store.clear(other);
    expect(store.threadId()).not.toBe(other);
  });

  it("clear() empties everything", async () => {
    const store = new MemoryStore();
    const id = store.threadId();
    store.saveMessages(id, [msg("a", "x")]);
    store.saveCheckpoint(id, { toolCallId: "c" });
    store.clear();
    expect(await store.loadMessages(id)).toBeNull();
    expect(store.loadCheckpoint(id)).toBeNull();
    expect(await store.listThreads()).toEqual([]);
    expect(store.isUnsent(id)).toBe(false);
    expect(store.threadId()).not.toBe(id);
  });
});
