import { describe, expect, it, vi } from "vitest";
import type { ClientConversationStore, ThreadMeta } from "../src/core/conversation_store.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import { isNewcomer } from "../src/ui/welcome/is_newcomer.js";

const row = (threadId: string, more: Partial<ThreadMeta> = {}): ThreadMeta => ({
  threadId,
  title: threadId,
  updatedAt: 1,
  preview: "",
  ...more,
});

function listing(...rows: ThreadMeta[]): ClientConversationStore {
  const store = new MemoryStore();
  store.listThreads = async () => rows;
  return store;
}

const ROUTINE = { routine: { id: "r1", name: "Morning report" } };
const CHILD = { parent: { threadId: "t9", scope: null } };

describe("isNewcomer", () => {
  it("is true with no conversation, and with the open one alone", async () => {
    expect(await isNewcomer(listing(), "open")).toBe(true);
    expect(await isNewcomer(listing(row("open")), "open")).toBe(true);
  });

  it("is false with another conversation of the person's own", async () => {
    expect(await isNewcomer(listing(row("open"), row("other")), "open")).toBe(false);
  });

  it("does not count one a routine or another conversation started", async () => {
    expect(await isNewcomer(listing(row("a", ROUTINE)), "open")).toBe(true);
    expect(await isNewcomer(listing(row("b", CHILD)), "open")).toBe(true);
    expect(await isNewcomer(listing(row("a", ROUTINE), row("b", CHILD), row("c")), "open")).toBe(
      false,
    );
  });

  it("counts a row whose store hands on the server's null parent and routine", async () => {
    const nulls = { parent: null, routine: null } as unknown as Partial<ThreadMeta>;
    expect(await isNewcomer(listing(row("other", nulls)), "open")).toBe(false);
  });

  it("is false when the store rejects, or says that it could not read the list", async () => {
    const rejects = listing();
    rejects.listThreads = () => Promise.reject(new Error("down"));
    expect(await isNewcomer(rejects, "open")).toBe(false);

    const failed = listing();
    failed.listFailed = () => true;
    expect(await isNewcomer(failed, "open")).toBe(false);
  });

  it("reads parent and routine off the rows a server sends, and a first list that fails", async () => {
    const wire = (threadId: string, more: object = {}) => ({
      thread_id: threadId,
      title: threadId,
      updated_at: "2027-01-01T10:00:00+00:00",
      preview: "",
      parent: null,
      routine: null,
      ...more,
    });
    let answer = (): Response => new Response("down", { status: 503 });
    vi.stubGlobal("fetch", async () => answer());
    const store = new RemoteConversationStore("/threads/");

    expect(await isNewcomer(store, "open")).toBe(false);
    answer = () =>
      Response.json({
        threads: [
          wire("a", { routine: { id: "r1", name: "Morning report" } }),
          wire("b", { parent: { thread_id: "t9", scope: "x" } }),
        ],
      });
    expect(await isNewcomer(store, "open")).toBe(true);
    answer = () => Response.json({ threads: [wire("c")] });
    expect(await isNewcomer(store, "open")).toBe(false);
    vi.unstubAllGlobals();
  });
});
