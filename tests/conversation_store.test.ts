import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { writeStoredItem } from "../src/core/write_stored_item.js";

describe("SessionStorageStore", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("generates a thread id once and reuses it", () => {
    const store = new SessionStorageStore();
    const id = store.threadId();
    expect(id).not.toBe("");
    expect(store.threadId()).toBe(id);
  });

  it("round-trips the message history", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ id: "m1", role: "user", content: "hi" }] as never);
    expect(await store.loadMessages("t1")).toEqual([{ id: "m1", role: "user", content: "hi" }]);
  });

  it("returns null when no history is stored", async () => {
    expect(await new SessionStorageStore().loadMessages("absent")).toBeNull();
  });

  it("returns null for corrupt stored JSON", async () => {
    sessionStorage.setItem("agents-web-components:messages:t1", "{not valid json");
    expect(await new SessionStorageStore().loadMessages("t1")).toBeNull();
  });

  it("sets, reads, and clears the navigation checkpoint", () => {
    const store = new SessionStorageStore();
    expect(store.loadCheckpoint("t1")).toBeNull();
    store.saveCheckpoint("t1", { toolCallId: "tc9" });
    expect(store.loadCheckpoint("t1")).toEqual({ toolCallId: "tc9" });
    store.saveCheckpoint("t1", null);
    expect(store.loadCheckpoint("t1")).toBeNull();
  });

  it("clear forgets the history, checkpoint, and thread id", async () => {
    const store = new SessionStorageStore();
    const id = store.threadId();
    store.saveMessages(id, [{ id: "m", role: "user", content: "x" }] as never);
    store.saveCheckpoint(id, { toolCallId: "tc" });

    store.clear(id);

    expect(await store.loadMessages(id)).toBeNull();
    expect(store.loadCheckpoint(id)).toBeNull();
    expect(store.threadId()).not.toBe(id);
  });

  it("lists nothing before any messages are saved", async () => {
    expect(await new SessionStorageStore().listThreads()).toEqual([]);
  });

  it("registers a thread with a derived title + preview on save", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [
      { id: "u1", role: "user", content: "  book a   flight " },
      { id: "a1", role: "assistant", content: "Sure — where to?" },
    ] as never);

    const [meta, ...rest] = await store.listThreads();
    expect(rest).toEqual([]);
    expect(meta?.threadId).toBe("t1");
    expect(meta?.title).toBe("book a flight"); // first user message, whitespace collapsed
    expect(meta?.preview).toBe("Sure — where to?"); // latest message
    expect(meta?.updatedAt).toBeGreaterThan(0);
  });

  it("orders threads newest-first by updatedAt", async () => {
    vi.useFakeTimers();
    const store = new SessionStorageStore();
    vi.setSystemTime(1000);
    store.saveMessages("old", [{ role: "user", content: "first" }] as never);
    vi.setSystemTime(2000);
    store.saveMessages("new", [{ role: "user", content: "second" }] as never);
    vi.useRealTimers();
    expect((await store.listThreads()).map((t) => t.threadId)).toEqual(["new", "old"]);
  });

  it("re-saving refreshes the preview and re-derives an underived title", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ role: "user", content: "book a flight" }] as never);
    store.saveMessages("t1", [
      { role: "user", content: "book a flight" },
      { role: "user", content: "actually, cancel it" },
    ] as never);

    const [meta] = await store.listThreads();
    expect(meta?.title).toBe("book a flight"); // first user message, unchanged
    expect(meta?.preview).toBe("actually, cancel it"); // latest message
  });

  it("rename freezes the title against later saves; missing thread is a no-op", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ role: "user", content: "book a flight" }] as never);
    store.renameThread("t1", "Trip planning");
    store.renameThread("absent", "ignored"); // no such thread → no-op
    store.saveMessages("t1", [
      { role: "user", content: "book a flight" },
      { role: "user", content: "and a hotel" },
    ] as never);

    const threads = await store.listThreads();
    expect(threads.map((t) => t.threadId)).toEqual(["t1"]);
    expect(threads[0]?.title).toBe("Trip planning"); // rename sticks
    expect(threads[0]?.preview).toBe("and a hotel");
  });

  it("setActiveThread makes a thread the active id", () => {
    const store = new SessionStorageStore();
    store.setActiveThread("chosen");
    expect(store.threadId()).toBe("chosen");
  });

  it("deleting a non-active thread leaves the active conversation intact", () => {
    const store = new SessionStorageStore();
    const active = store.threadId();
    store.saveMessages("other", [{ role: "user", content: "x" }] as never);
    store.clear("other");
    expect(store.threadId()).toBe(active); // active pointer untouched
  });

  it("falls back to a default title and empty preview without user text", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ role: "user", content: "" }] as never);
    const [meta] = await store.listThreads();
    expect(meta?.title).toBe("New conversation");
    expect(meta?.preview).toBe("");
  });

  it("ignores non-string message content when deriving metadata", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ role: "assistant", content: null }] as never);
    const [meta] = await store.listThreads();
    expect(meta?.title).toBe("New conversation");
    expect(meta?.preview).toBe("");
  });

  it("titles a thread opened by a bare skill token with the token in words", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ role: "user", content: "/summarize_draw" }] as never);
    store.saveMessages("t2", [{ role: "user", content: " /fix-it-now " }] as never);
    store.saveMessages("t3", [{ role: "user", content: "/summarize_draw this page" }] as never);
    const titles = Object.fromEntries(
      (await store.listThreads()).map((meta) => [meta.threadId, meta.title]),
    );
    expect(titles).toEqual({
      t1: "Summarize draw",
      t2: "Fix it now",
      t3: "/summarize_draw this page",
    });
  });

  it("keeps the reply's raw text as the preview, for the drawer to strip once", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [
      { id: "m1", role: "user", content: "What is the total?" },
      { id: "m2", role: "assistant", content: "## Summary\n\n- **Total** is `42`" },
    ] as never);
    const [meta] = await store.listThreads();
    expect(meta?.preview).toBe("## Summary\n\n- **Total** is `42`");
  });

  it("previews the earlier message when the latest one is only an image", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [
      { id: "m1", role: "user", content: "Draw it" },
      { id: "m2", role: "assistant", content: "![chart](https://example.com/c.png)" },
    ] as never);
    const [meta] = await store.listThreads();
    expect(meta?.preview).toBe("Draw it");
  });

  it("previews what the person or the agent wrote, never a tool's raw answer", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [
      { id: "m1", role: "user", content: "Look up invoice 7" },
      { id: "m2", role: "assistant", content: "", toolCalls: [] },
      { id: "m3", role: "tool", toolCallId: "c1", content: '{"items":[{"id":7}]}' },
    ] as never);
    const [meta] = await store.listThreads();
    expect(meta?.preview).toBe("Look up invoice 7");
  });

  it("previews the agent's reply after a tool and a system message", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [
      { id: "m1", role: "user", content: "Look up invoice 7" },
      { id: "m2", role: "assistant", content: "Found it." },
      { id: "m3", role: "tool", toolCallId: "c1", content: "raw tool output" },
      { id: "m4", role: "system", content: "internal note" },
    ] as never);
    const [meta] = await store.listThreads();
    expect(meta?.preview).toBe("Found it.");
  });

  it("previews nothing for a thread of tool and system messages only", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [
      { id: "m1", role: "tool", toolCallId: "c1", content: '{"items":[{' },
      { id: "m2", role: "system", content: "internal note" },
    ] as never);
    const [meta] = await store.listThreads();
    expect(meta?.preview).toBe("");
  });

  it("truncates long titles and previews with an ellipsis", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ role: "user", content: "x".repeat(150) }] as never);
    const [meta] = await store.listThreads();
    expect(meta?.title).toHaveLength(60);
    expect(meta?.title.endsWith("…")).toBe(true);
    expect(meta?.preview).toBe("x".repeat(150));
  });

  it("cuts a very long preview source with an ellipsis", async () => {
    const store = new SessionStorageStore();
    store.saveMessages("t1", [{ role: "user", content: "x".repeat(1500) }] as never);
    const [meta] = await store.listThreads();
    expect(meta?.preview).toHaveLength(1000);
    expect(meta?.preview.endsWith("…")).toBe(true);
  });

  it("newThread mints a fresh active id, leaving the thread it replaces alone", async () => {
    const store = new SessionStorageStore();
    const first = store.threadId();
    store.saveMessages(first, [{ id: "m1", role: "user", content: "hi" }] as never);

    const second = store.newThread();

    expect(second).not.toBe(first);
    expect(store.threadId()).toBe(second);
    // The point of the method: the previous conversation is still readable and
    // still listed, which is what makes the drawer able to offer it back.
    expect(await store.loadMessages(first)).toHaveLength(1);
    expect((await store.listThreads()).map((thread) => thread.threadId)).toEqual([first]);
  });

  it("marks a newThread id unsent, so a server is not asked about it", () => {
    const store = new SessionStorageStore();
    const id = store.newThread();
    expect(store.isUnsent(id)).toBe(true);
    store.saveMessages(id, [{ id: "m1", role: "user", content: "hi" }] as never);
    expect(store.isUnsent(id)).toBe(false);
  });

  describe("namespacing", () => {
    it("scopes keys per namespace so two stores don't collide", () => {
      const a = new SessionStorageStore("app-a");
      const b = new SessionStorageStore("app-b");
      a.setActiveThread("ta");
      b.setActiveThread("tb");
      expect(a.threadId()).toBe("ta");
      expect(b.threadId()).toBe("tb");
      // Neither writes the un-namespaced key.
      expect(sessionStorage.getItem("agents-web-components:thread")).toBeNull();
      expect(sessionStorage.getItem("agents-web-components@app-a:thread")).toBe("ta");
    });

    it("keeps namespaced thread indexes separate", async () => {
      const a = new SessionStorageStore("app-a");
      const b = new SessionStorageStore("app-b");
      a.saveMessages("t1", [{ role: "user", content: "in a" }] as never);
      expect((await a.listThreads()).map((t) => t.threadId)).toEqual(["t1"]);
      expect(await b.listThreads()).toEqual([]);
    });

    it("leaves un-namespaced keys alone when a namespaced store is built", async () => {
      const global = new SessionStorageStore();
      global.setActiveThread("t1");
      global.saveMessages("t1", [{ role: "user", content: "hello" }] as never);

      const store = new SessionStorageStore("app-a");
      expect(store.threadId()).not.toBe("t1");
      expect(await store.loadMessages("t1")).toBeNull();
      expect(sessionStorage.getItem("agents-web-components:thread")).toBe("t1");
    });
  });
  describe("purge and adopt", () => {
    it("purge forgets everything the namespace holds", async () => {
      const store = new SessionStorageStore("app-a");
      const id = store.threadId();
      store.saveMessages(id, [{ role: "user", content: "secret" }] as never);
      store.saveCheckpoint(id, { toolCallId: "tc1" });

      SessionStorageStore.purge("app-a");

      expect(await store.loadMessages(id)).toBeNull();
      expect(store.loadCheckpoint(id)).toBeNull();
      expect(await store.listThreads()).toEqual([]);
      expect(sessionStorage.getItem("agents-web-components@app-a:thread")).toBeNull();
    });

    it("purge cannot reach another namespace, or keys it does not own", () => {
      const other = new SessionStorageStore("app-b");
      other.setActiveThread("kept");
      // The element's own chrome keys share the global root, and the host's keys
      // share the origin. Neither is the store's to delete.
      sessionStorage.setItem("agents-web-components:theme", "dark");
      sessionStorage.setItem("agents-web-components@app-a:something-else", "not mine");
      sessionStorage.setItem("shop:cart", "keep me");

      SessionStorageStore.purge("app-a");

      expect(other.threadId()).toBe("kept");
      expect(sessionStorage.getItem("agents-web-components:theme")).toBe("dark");
      expect(sessionStorage.getItem("agents-web-components@app-a:something-else")).toBe("not mine");
      expect(sessionStorage.getItem("shop:cart")).toBe("keep me");
    });

    it("adopt moves a conversation between namespaces, marker and all", async () => {
      const source = new SessionStorageStore("app-a");
      const unsent = source.threadId();
      source.saveMessages("t1", [{ role: "user", content: "hello" }] as never);

      SessionStorageStore.adopt("app-a", "app-b");

      const destination = new SessionStorageStore("app-b");
      expect(destination.threadId()).toBe(unsent);
      expect(await destination.loadMessages("t1")).toEqual([{ role: "user", content: "hello" }]);
      // The "nothing sent here yet" marker travels too: left behind, it would
      // make a server-backed store ask for history it has already been told
      // cannot exist.
      expect(destination.isUnsent(unsent)).toBe(true);
      expect(await source.loadMessages("t1")).toBeNull();
    });

    it("adopt keeps a value already at the destination and clears the source", () => {
      new SessionStorageStore("app-b").setActiveThread("kept");
      new SessionStorageStore("app-a").setActiveThread("stray");

      SessionStorageStore.adopt("app-a", "app-b");

      expect(new SessionStorageStore("app-b").threadId()).toBe("kept");
      expect(sessionStorage.getItem("agents-web-components@app-a:thread")).toBeNull();
    });
  });

  describe("a browser that refuses to write", () => {
    it("keeps going, and says so once", () => {
      const store = new SessionStorageStore();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      failEveryWrite();

      expect(() =>
        store.saveMessages("t1", [{ role: "user", content: "x" }] as never),
      ).not.toThrow();
      expect(() =>
        store.saveMessages("t1", [{ role: "user", content: "y" }] as never),
      ).not.toThrow();

      // A full quota stays full: one warning, not one per persisted turn.
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it("says so once per store, not once per page", () => {
      const first = new SessionStorageStore("app-a");
      const second = new SessionStorageStore("app-b");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      failEveryWrite();

      for (const store of [first, second, first, second]) {
        store.setActiveThread("t1");
      }

      expect(warn).toHaveBeenCalledTimes(2);
    });

    it("says so once per adopt, however many keys it moves", () => {
      // Two keys under one namespace, one under the other: once per call is two
      // warnings, where once per key would be three and once per page one.
      new SessionStorageStore("app-a").saveMessages("t1", [
        { role: "user", content: "x" },
      ] as never);
      new SessionStorageStore("app-x").setActiveThread("t1");
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      failEveryWrite();

      SessionStorageStore.adopt("app-a", "app-b");
      SessionStorageStore.adopt("app-x", "app-y");

      expect(warn).toHaveBeenCalledTimes(2);
    });

    it("says so on every refusal when the caller keeps no report", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      failEveryWrite();

      writeStoredItem("k", "1");
      writeStoredItem("k", "2");

      expect(warn).toHaveBeenCalledTimes(2);
    });
  });
});

/**
 * Make every `sessionStorage` write throw, as an exhausted quota does.
 *
 * happy-dom hands out `Storage`'s methods through a proxy, so neither an
 * instance nor a prototype spy is ever consulted; replace the global.
 */
function failEveryWrite(): void {
  const real = sessionStorage;
  vi.stubGlobal(
    "sessionStorage",
    new Proxy(real, {
      get(target, property) {
        if (property === "setItem") {
          return () => {
            throw new DOMException("exceeded the quota", "QuotaExceededError");
          };
        }
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    }),
  );
}
