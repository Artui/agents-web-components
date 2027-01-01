import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import type { PollWait } from "../src/index.js";

defineChat();

const fetchMock = vi.fn();

// Reusable across calls, unlike a Response's body; `headers` as a real one has them.
function ok(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => body,
  } as unknown as Response;
}

function notOk(): Response {
  return {
    ok: false,
    status: 500,
    headers: new Headers(),
    json: async () => ({}),
  } as unknown as Response;
}

/** A 200 whose body isn't JSON (e.g. a proxy's HTML error page). */
function badJson(): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => {
      throw new SyntaxError("Unexpected token < in JSON");
    },
  } as unknown as Response;
}

/** Drain microtasks so a fire-and-forget mutation's fetch settles. */
async function flush(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await Promise.resolve();
  }
}

describe("RemoteConversationStore", () => {
  beforeEach(() => {
    sessionStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists threads from the endpoint, mapping the wire shape", async () => {
    fetchMock.mockResolvedValue(
      ok({
        threads: [
          {
            thread_id: "t1",
            title: "Trip",
            updated_at: "2026-06-24T00:00:00+00:00",
            preview: "hi",
          },
          { thread_id: "t2", title: "Other", updated_at: null, preview: "" },
        ],
      }),
    );
    const store = new RemoteConversationStore("https://x/threads", () => ({ "X-CSRF": "tok" }));
    const metas = await store.listThreads();
    // URL gets a trailing slash; the live headers ride along.
    expect(fetchMock).toHaveBeenCalledWith("https://x/threads/", {
      headers: { "X-CSRF": "tok" },
      cache: "no-store",
    });
    expect(metas).toEqual([
      {
        threadId: "t1",
        title: "Trip",
        updatedAt: Date.parse("2026-06-24T00:00:00+00:00"),
        preview: "hi",
      },
      // A null `updated_at` maps to NaN (a neutral "no meaningful age" signal),
      // not epoch 0 — which `relativeTime` would render as "~2950w ago".
      { threadId: "t2", title: "Other", updatedAt: Number.NaN, preview: "" },
    ]);
  });

  it("keeps a URL that already ends in a slash and defaults headers to empty", async () => {
    fetchMock.mockResolvedValue(ok({ threads: [] }));
    await new RemoteConversationStore("https://x/threads/").listThreads();
    expect(fetchMock).toHaveBeenCalledWith("https://x/threads/", {
      headers: {},
      cache: "no-store",
    });
  });

  it("treats a missing threads field as an empty list", async () => {
    fetchMock.mockResolvedValue(ok({}));
    expect(await new RemoteConversationStore("https://x/threads/").listThreads()).toEqual([]);
  });

  it.each([
    { when: "the index responds not-ok", respond: () => fetchMock.mockResolvedValue(notOk()) },
    {
      when: "a network error",
      respond: () => fetchMock.mockRejectedValue(new Error("offline")),
    },
    {
      when: "a 200 with an unreadable body",
      respond: () => fetchMock.mockResolvedValue(badJson()),
    },
  ])("falls back to the local list on $when", async ({ respond }) => {
    const local = new SessionStorageStore();
    local.saveMessages("t1", [{ role: "user", content: "local" }] as never);
    respond();
    const store = new RemoteConversationStore("https://x/threads/", () => ({}), local);
    expect((await store.listThreads()).map((m) => m.threadId)).toEqual(["t1"]);
  });

  it("loads a thread's messages from the endpoint", async () => {
    fetchMock.mockResolvedValue(
      ok({ thread_id: "t1", messages: [{ id: "m", role: "user", content: "hi" }] }),
    );
    const store = new RemoteConversationStore("https://x/threads/", () => ({ k: "v" }));
    expect(await store.loadMessages("t1")).toEqual([{ id: "m", role: "user", content: "hi" }]);
    expect(fetchMock).toHaveBeenCalledWith("https://x/threads/t1/", { headers: { k: "v" } });
  });

  it.each([
    ["no key", {}],
    ["null", { guides_offered: null }],
    ["a string", { guides_offered: "refund-policy" }],
  ])("knows no guides for a thread whose history has %s for guides_offered", async (_, extra) => {
    fetchMock.mockResolvedValue(ok({ thread_id: "t1", messages: [], ...extra }));
    const store = new RemoteConversationStore("https://x/threads/");
    expect(await store.loadMessages("t1")).toEqual([]);
    expect(store.guidesOffered("t1")).toBeNull();
  });

  it("does not ask the server for a thread the local store just minted", async () => {
    // Every first visit spent a request to be told 404, and logged one in the
    // console of a page where nothing had gone wrong.
    const local = new SessionStorageStore();
    const minted = local.threadId();

    expect(
      await new RemoteConversationStore("https://x/threads/", () => ({}), local).loadMessages(
        minted,
      ),
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for it once something has been sent in it", async () => {
    const local = new SessionStorageStore();
    const minted = local.threadId();
    local.saveMessages(minted, [{ id: "m", role: "user", content: "hi" }] as never);
    fetchMock.mockResolvedValue(ok({ messages: [{ id: "m", role: "user", content: "hi" }] }));

    await new RemoteConversationStore("https://x/threads/", () => ({}), local).loadMessages(minted);

    expect(fetchMock).toHaveBeenCalledWith(`https://x/threads/${minted}/`, { headers: {} });
  });

  it("asks for a thread it did not mint, which is how another device's thread loads", async () => {
    // The narrow predicate matters here: "no local messages" is not the same
    // claim as "new". A drawer row from another device has neither.
    const local = new SessionStorageStore();
    fetchMock.mockResolvedValue(
      ok({ messages: [{ id: "m", role: "user", content: "elsewhere" }] }),
    );

    const store = new RemoteConversationStore("https://x/threads/", () => ({}), local);
    expect(await store.loadMessages("from-another-device")).toEqual([
      { id: "m", role: "user", content: "elsewhere" },
    ]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("asks again after a minted thread is cleared and re-minted, having saved once", async () => {
    // `clear` drops the marker, so the next mint is the only thing that can set
    // it: a cleared-then-reused id must not inherit the old answer.
    const local = new SessionStorageStore();
    const first = local.threadId();
    local.saveMessages(first, [{ id: "m", role: "user", content: "hi" }] as never);
    const store = new RemoteConversationStore("https://x/threads/", () => ({}), local);

    expect(store.isUnsent(first)).toBe(false);
    local.clear(first);
    expect(store.isUnsent(first)).toBe(false);
    expect(store.isUnsent(local.threadId())).toBe(true);
  });

  it("newThread mints locally and tells the server nothing", async () => {
    const local = new SessionStorageStore();
    const first = local.threadId();
    const store = new RemoteConversationStore("https://x/threads/", () => ({}), local);

    const second = store.newThread();
    await flush();

    expect(second).not.toBe(first);
    expect(local.threadId()).toBe(second);
    expect(store.isUnsent(second)).toBe(true);
    // A thread reaches the server when its first message is persisted. Until
    // then a new chat is a local fact, and the one it left is untouched.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports nothing unsent when the wrapped store cannot tell", () => {
    const store = new RemoteConversationStore("https://x/threads/");
    expect(store.isUnsent("anything")).toBe(false);
  });

  it("returns null when a loaded thread has no messages", async () => {
    fetchMock.mockResolvedValue(ok({ thread_id: "t1" }));
    expect(await new RemoteConversationStore("https://x/threads/").loadMessages("t1")).toBeNull();
  });

  it.each([
    { when: "a load responds not-ok", respond: () => fetchMock.mockResolvedValue(notOk()) },
    {
      when: "a 200 with an unreadable body",
      respond: () => fetchMock.mockResolvedValue(badJson()),
    },
  ])("falls back to local messages on $when", async ({ respond }) => {
    const local = new SessionStorageStore();
    local.saveMessages("t1", [{ id: "c", role: "user", content: "cached" }] as never);
    respond();
    const store = new RemoteConversationStore("https://x/threads/", () => ({}), local);
    expect(await store.loadMessages("t1")).toEqual([{ id: "c", role: "user", content: "cached" }]);
  });

  it.each([
    ["answers 503", () => fetchMock.mockResolvedValueOnce(notOk()), true],
    [
      "answers 401",
      () => fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 })),
      true,
    ],
    ["is out of reach", () => fetchMock.mockRejectedValueOnce(new Error("offline")), true],
    ["sends no JSON", () => fetchMock.mockResolvedValueOnce(badJson()), true],
    [
      "does not know the thread",
      () => fetchMock.mockResolvedValueOnce(new Response("{}", { status: 404 })),
      false,
    ],
    ["holds nothing of it", () => fetchMock.mockResolvedValueOnce(ok({ messages: [] })), false],
  ])("says whether the last load failed when the server %s", async (_, respond, failed) => {
    const store = new RemoteConversationStore("https://x/threads/");
    respond();
    await store.loadMessages("t1");
    expect(store.loadFailed("t1")).toBe(failed);
    expect(store.loadFailed("t2")).toBe(false);

    fetchMock.mockResolvedValueOnce(ok({ messages: [] }));
    await store.loadMessages("t1");
    expect(store.loadFailed("t1")).toBe(false);
  });

  it.each([
    ["holds the thread", () => ok({ messages: [] })],
    ["does not know it", () => new Response("{}", { status: 404 })],
  ])("forgets an earlier load's failure once a later one hears the server %s", async (_, then) => {
    const answers: ((response: Response) => void)[] = [];
    fetchMock.mockImplementation(() => new Promise<Response>((resolve) => answers.push(resolve)));
    const store = new RemoteConversationStore("https://x/threads/");
    const first = store.loadMessages("t1");
    const second = store.loadMessages("t1");
    await flush();

    answers[0]?.(notOk());
    await first;
    answers[1]?.(then());
    await second;

    expect(store.loadFailed("t1")).toBe(false);
  });

  it("falls back to local messages on a network error", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    const store = new RemoteConversationStore("https://x/threads/");
    expect(await store.loadMessages("absent")).toBeNull();
  });

  it("carries a live credentials mode on both reads and writes", async () => {
    let mode: RequestCredentials | undefined;
    fetchMock.mockResolvedValue(ok({ threads: [] }));
    const store = new RemoteConversationStore(
      "https://x/threads/",
      () => ({}),
      new SessionStorageStore(),
      () => mode,
    );

    await store.listThreads();
    expect(fetchMock.mock.calls[0]?.[1]).not.toHaveProperty("credentials");

    // Configured after the store was wired, as a host ref does.
    mode = "include";
    await store.listThreads();
    await store.loadMessages("t1");
    store.renameThread("t1", "Renamed");
    store.clear("t2");
    await flush();

    for (const call of fetchMock.mock.calls.slice(1)) {
      expect(call[1]).toMatchObject({ credentials: "include" });
    }
  });

  it("renames optimistically and PATCHes the server", async () => {
    fetchMock.mockResolvedValue(
      ok({ threads: [{ thread_id: "t1", title: "Old", updated_at: null, preview: "" }] }),
    );
    const store = new RemoteConversationStore("https://x/threads/", () => ({ h: "1" }));
    store.renameThread("t1", "Renamed");
    expect(fetchMock).toHaveBeenCalledWith("https://x/threads/t1/", {
      method: "PATCH",
      headers: { h: "1", "content-type": "application/json" },
      body: JSON.stringify({ title: "Renamed" }),
    });
    // The server list still says "Old"; the optimistic overlay shows "Renamed".
    const [meta] = await store.listThreads();
    expect(meta?.title).toBe("Renamed");
  });

  it("deletes optimistically and DELETEs the server", async () => {
    fetchMock.mockResolvedValue(
      ok({
        threads: [
          { thread_id: "t1", title: "A", updated_at: null, preview: "" },
          { thread_id: "t2", title: "B", updated_at: null, preview: "" },
        ],
      }),
    );
    const store = new RemoteConversationStore("https://x/threads/");
    store.clear("t1");
    expect(fetchMock).toHaveBeenCalledWith("https://x/threads/t1/", {
      method: "DELETE",
      headers: {},
      body: null,
    });
    // The server still lists t1; the optimistic overlay drops it.
    expect((await store.listThreads()).map((m) => m.threadId)).toEqual(["t2"]);
  });

  it("tolerates a failed server mutation", async () => {
    fetchMock.mockRejectedValue(new Error("net down"));
    const store = new RemoteConversationStore("https://x/threads/");
    expect(() => store.renameThread("t1", "x")).not.toThrow();
    expect(() => store.clear("t1")).not.toThrow();
    await flush(); // let the rejected mutations settle (the catch swallows them)
  });

  it("delegates the client-only operations to the local store", () => {
    const local = new SessionStorageStore();
    const store = new RemoteConversationStore("https://x/threads/", () => ({}), local);
    store.setActiveThread("t9");
    expect(store.threadId()).toBe("t9");
    store.saveMessages("t9", [{ id: "m", role: "user", content: "hi" }] as never);
    store.saveCheckpoint("t9", { toolCallId: "c1" });
    expect(store.loadCheckpoint("t9")).toEqual({ toolCallId: "c1" });
  });
  describe("the thread on screen before the server lists it", () => {
    function bodiless(): RemoteConversationStore {
      return new RemoteConversationStore(
        "https://x/threads/",
        () => ({}),
        new SessionStorageStore(),
        () => undefined,
        false,
      );
    }

    it("lists it with its own title, ahead of the server rows", async () => {
      const store = bodiless();
      const id = store.threadId();
      store.saveMessages(id, [{ id: "m", role: "user", content: "/summarize_draw" }] as never);
      fetchMock.mockResolvedValue(
        ok({ threads: [{ thread_id: "old", title: "Old", updated_at: null, preview: "" }] }),
      );
      const metas = await store.listThreads();
      expect(metas.map((meta) => [meta.threadId, meta.title, meta.preview])).toEqual([
        [id, "Summarize draw", ""],
        ["old", "Old", ""],
      ]);
      expect(metas[0]?.updatedAt).toBeGreaterThan(0);
    });

    it("names a thread with no user text yet as a new conversation", async () => {
      const store = bodiless();
      const id = store.threadId();
      store.saveMessages(id, [{ id: "m", role: "assistant", content: "hello" }] as never);
      fetchMock.mockResolvedValue(ok({ threads: [] }));
      expect((await store.listThreads()).map((meta) => meta.title)).toEqual(["New conversation"]);
    });

    it("gives way to the server row once the server lists it", async () => {
      const store = bodiless();
      const id = store.threadId();
      store.saveMessages(id, [{ id: "m", role: "user", content: "book a flight" }] as never);
      fetchMock.mockResolvedValue(
        ok({ threads: [{ thread_id: id, title: "Flights", updated_at: null, preview: "p" }] }),
      );
      expect((await store.listThreads()).map((meta) => meta.title)).toEqual(["Flights"]);
    });

    it("carries a rename made before the server lists it", async () => {
      const store = bodiless();
      const id = store.threadId();
      store.saveMessages(id, [{ id: "m", role: "user", content: "book a flight" }] as never);
      fetchMock.mockResolvedValue(ok({ threads: [] }));
      store.renameThread(id, "Trip");
      expect((await store.listThreads()).map((meta) => meta.title)).toEqual(["Trip"]);
    });

    it("lists nothing for a thread not on screen, unsent or deleted", async () => {
      const store = bodiless();
      const left = store.threadId();
      store.saveMessages(left, [{ id: "m", role: "user", content: "left" }] as never);
      store.newThread();
      fetchMock.mockResolvedValue(ok({ threads: [] }));
      expect(await store.listThreads()).toEqual([]);

      store.setActiveThread(left);
      store.clear(left);
      expect(await store.listThreads()).toEqual([]);
    });
  });

  describe("the local message cache", () => {
    /** Every key and value in `sessionStorage`, as one string. */
    function dumpStorage(): string {
      const lines: string[] = [];
      for (let index = 0; index < sessionStorage.length; index += 1) {
        const key = sessionStorage.key(index);
        lines.push(`${key}=${key === null ? "" : sessionStorage.getItem(key)}`);
      }
      return lines.join("\n");
    }

    it("mirrors message bodies locally by default", async () => {
      const local = new SessionStorageStore();
      const store = new RemoteConversationStore("https://x/threads/", () => ({}), local);
      store.saveMessages("t9", [{ id: "m", role: "user", content: "regulated" }] as never);
      expect(dumpStorage()).toContain("regulated");
    });

    it("writes no message body when the cache is turned off", () => {
      const local = new SessionStorageStore();
      const store = new RemoteConversationStore(
        "https://x/threads/",
        () => ({}),
        local,
        () => undefined,
        false,
      );
      store.saveMessages("t9", [{ id: "m", role: "user", content: "regulated" }] as never);
      expect(dumpStorage()).not.toContain("regulated");
    });

    it("still marks the thread sent, so its history restores after a reload", async () => {
      const local = new SessionStorageStore();
      const store = new RemoteConversationStore(
        "https://x/threads/",
        () => ({}),
        local,
        () => undefined,
        false,
      );
      const id = store.threadId();
      expect(store.isUnsent(id)).toBe(true);

      store.saveMessages(id, [{ id: "m", role: "user", content: "regulated" }] as never);

      // `isUnsent` short-circuits the restore fetch, so a thread that stayed
      // "unsent" would never be reloaded from the server at all.
      expect(store.isUnsent(id)).toBe(false);
      fetchMock.mockResolvedValue(ok({ messages: [{ id: "m", role: "user", content: "back" }] }));
      expect(await store.loadMessages(id)).toEqual([{ id: "m", role: "user", content: "back" }]);
    });
  });
});

describe("RemoteConversationStore with an async header source", () => {
  const auth = async (): Promise<Record<string, string>> => ({ Authorization: "Bearer t" });
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
  const sent = (): (string | null)[] =>
    fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Authorization"));

  beforeEach(() => {
    sessionStorage.clear();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      ok({
        threads: [{ thread_id: "t1", title: "T", updated_at: null, status: "idle" }],
        messages: [],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the resolved header on the list, the detail, a rename, a delete and a read", async () => {
    const store = new RemoteConversationStore("https://x/threads/", auth);
    await store.listThreads();
    await store.loadMessages("t1");
    store.renameThread("t1", "Trip");
    store.clear("t1");
    store.markRead("t1");
    await settle();
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method ?? "GET"])).toEqual([
      ["https://x/threads/", "GET"],
      ["https://x/threads/t1/", "GET"],
      ["https://x/threads/t1/", "PATCH"],
      ["https://x/threads/t1/", "DELETE"],
      ["https://x/threads/t1/read/", "POST"],
    ]);
    expect(sent()).toEqual(Array(5).fill("Bearer t"));
  });

  it("sends nothing when the source rejects, reading the list as unavailable", async () => {
    const store = new RemoteConversationStore("https://x/threads/", () =>
      Promise.reject(new Error("refresh failed")),
    );
    expect(await store.listThreads()).toEqual([]);
    store.renameThread("t1", "Trip");
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("a chat given a RemoteConversationStore built with its own wait", () => {
  beforeEach(() => {
    sessionStorage.clear();
    document.body.innerHTML = "";
    fetchMock.mockReset().mockResolvedValue(ok({ threads: [] }));
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A store as a host builds one, and a wait that is over only when the test calls `run`. */
  function built() {
    const runs: (() => void)[] = [];
    const cancel = vi.fn();
    const wait: PollWait = (run) => {
      runs.push(run);
      return cancel;
    };
    const store = new RemoteConversationStore(
      "https://x/threads/",
      () => ({}),
      new SessionStorageStore(),
      () => "same-origin",
      true,
      () => false,
      wait,
    );
    return { store, runs, cancel };
  }

  function chatElement(attributes: Record<string, string> = {}): AgUiChat {
    const chat = document.createElement("ag-ui-chat") as AgUiChat;
    for (const [name, value] of Object.entries({
      endpoint: "/agent/",
      "data-poll-interval": "1",
      ...attributes,
    })) {
      chat.setAttribute(name, value);
    }
    return chat;
  }

  const listings = (url: string): number =>
    fetchMock.mock.calls.filter(([called]) => called === url).length;

  it("waits as the store says between polls, whatever data-poll-interval says", async () => {
    const { store, runs, cancel } = built();
    const chat = chatElement();
    chat.conversationStore = store;
    chat.setAttribute("data-thread-status", "poll");
    document.body.append(chat);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(listings("https://x/threads/")).toBe(1);
    expect(runs).toHaveLength(1);

    runs[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(listings("https://x/threads/")).toBe(2);
    expect(runs).toHaveLength(2);

    expect(cancel).not.toHaveBeenCalled();
    chat.remove();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("polls on data-poll-interval instead where the element has a data-threads-url", async () => {
    const { store, runs } = built();
    const chat = chatElement({ "data-threads-url": "https://x/own/" });
    chat.conversationStore = store;
    chat.setAttribute("data-thread-status", "poll");
    document.body.append(chat);

    await vi.advanceTimersByTimeAsync(2500);
    expect(listings("https://x/own/")).toBeGreaterThan(2);
    expect(runs).toHaveLength(0);
  });

  it("is watched at once when assigned after the watch started, and polled once a wait", async () => {
    const { store, runs } = built();
    const chat = chatElement({
      "data-thread-status": "poll",
      "data-threads-url": "https://x/own/",
    });
    document.body.append(chat);
    await vi.advanceTimersByTimeAsync(0);
    const before = listings("https://x/own/");
    chat.conversationStore = store;
    await vi.advanceTimersByTimeAsync(10_000);

    expect(listings("https://x/own/")).toBe(before);
    expect(listings("https://x/threads/")).toBe(1);
    expect(runs).toHaveLength(1);
    chat.remove();
  });
});
