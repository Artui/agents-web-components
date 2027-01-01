/** What the built-in store holds out of the tab, and the scope that holds it between two stores. */

import type { Message } from "@ag-ui/core";
import { describe, expect, it, vi } from "vitest";
import { AgentStore } from "../src/agents/agent_store.js";
import {
  type ContinueRecord,
  RELEASE_TEXT,
  SessionStorageStore,
} from "../src/core/conversation_store.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import { StorageScope } from "../src/core/storage_scope.js";

const said = (content: string): Message[] => [{ id: content, role: "user", content }];
const LEFT: ContinueRecord = {
  ending: { limit: 2 },
  turn: ["m1"],
  results: [{ id: "r1", role: "tool", toolCallId: "c1", content: "filled" }],
};

const stored = (): string => JSON.stringify({ ...sessionStorage });

function held(id = "chat") {
  const withheld = { now: true };
  const scope = new StorageScope({ id: () => id, endpoint: () => "" }, () => withheld.now);
  scope.claim();
  const store = scope.scopeStore(new SessionStorageStore(), "") as SessionStorageStore;
  scope.release();
  return { withheld, scope, store };
}

describe("SessionStorageStore, while its text is withheld", () => {
  it("keeps the thread, without its words", async () => {
    const { store } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, said("first words"));

    expect(store.isUnsent(threadId)).toBe(false);
    expect(await store.loadMessages(threadId)).toEqual(said("first words"));
    const reloaded = new SessionStorageStore("chat");
    expect(reloaded.threadId()).toBe(threadId);
    expect(reloaded.isUnsent(threadId)).toBe(false);
    expect(await reloaded.loadMessages(threadId)).toEqual([]);
    expect(await reloaded.listThreads()).toMatchObject([
      { title: "New conversation", preview: "" },
    ]);
  });

  it("lists a title given by hand over the one the words make", async () => {
    const { store, scope } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, said("first words"));
    store.renameThread(threadId, "Mine");
    expect(await store.listThreads()).toMatchObject([{ title: "Mine", preview: "first words" }]);

    scope.releaseText();
    expect(await new SessionStorageStore("chat").listThreads()).toMatchObject([
      { title: "Mine", preview: "first words" },
    ]);
  });

  it("lets go of what it held when it writes, and when it is told to forget", async () => {
    const { store, withheld } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, said("first words"));
    store.saveContinue(threadId, LEFT);
    withheld.now = false;
    store.saveMessages(threadId, said("second words"));
    expect(await store.loadMessages(threadId)).toEqual(said("second words"));

    store.saveContinue(threadId, null);
    expect(store.loadContinue(threadId)).toBeNull();
    store[RELEASE_TEXT]();
    expect(stored()).toContain("second words");
    expect(stored()).not.toContain("continue:");
  });

  it("forgets a run kept in the tab before for one it holds", () => {
    const { store, withheld } = held();
    withheld.now = false;
    store.saveContinue("t1", LEFT);
    withheld.now = true;
    store.saveContinue("t1", LEFT);

    expect(store.loadContinue("t1")).toEqual(LEFT);
    expect(stored()).not.toContain("filled");
  });

  it("has nothing to write of a run that was gone on from", () => {
    const { store } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, said("first words"));
    store.saveContinue(threadId, LEFT);
    store.saveContinue(threadId, null);
    store[RELEASE_TEXT]();

    expect(stored()).toContain("first words");
    expect(stored()).not.toContain("continue:");
  });

  it("holds none for a thread that is cleared", async () => {
    const { store } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, said("first words"));
    store.saveContinue(threadId, LEFT);
    store.clear(threadId);

    expect(await store.loadMessages(threadId)).toBeNull();
    expect(store.loadContinue(threadId)).toBeNull();
    expect(await store.listThreads()).toEqual([]);
  });
});

describe("StorageScope, for the text it holds", () => {
  it("writes that of the conversation in use alone, and the rest once it is back", async () => {
    const { store, scope, withheld } = held();
    store.saveMessages(store.threadId(), said("first words"));
    const agent = scope.scopeStore(new AgentStore("billing"), "");
    agent.saveMessages(agent.threadId(), said("second words"));
    withheld.now = false;
    scope.releaseText();
    expect(stored()).toContain("second words");
    expect(stored()).not.toContain("first words");

    const back = scope.scopeStore(new SessionStorageStore(), "");
    expect(await back.listThreads()).toMatchObject([{ title: "first words" }]);
    scope.releaseText();
    expect(stored()).toContain("first words");
  });

  it("moves one namespace's alone to the person named for it", async () => {
    const { store, scope } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, said("first words"));
    const agent = scope.scopeStore(new AgentStore("billing"), "");
    const other = agent.threadId();
    agent.saveMessages(other, said("second words"));
    scope.adopt("chat", "chat#ada");

    expect(await agent.loadMessages(other)).toEqual(said("second words"));
    const ada = scope.scopeStore(new SessionStorageStore(), "ada");
    expect(ada.threadId()).toBe(threadId);
    expect(await ada.loadMessages(threadId)).toEqual(said("first words"));
  });

  it("has nothing to write before there is a store of its own", () => {
    const scope = new StorageScope({ id: () => "chat", endpoint: () => "" });

    expect(() => scope.releaseText()).not.toThrow();
  });

  it("holds none unless it is told to", () => {
    const scope = new StorageScope({ id: () => "chat", endpoint: () => "" });
    const store = scope.scopeStore(new SessionStorageStore(), "");
    store.saveMessages(store.threadId(), said("first words"));

    expect(stored()).toContain("first words");
  });
});

describe("RemoteConversationStore with cacheMessages off, over a store that held text", () => {
  it("lets go of it with the first save, and of the run with the next", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("none", { status: 404 })));
    const { store, withheld } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, said("first words"));
    store.saveContinue(threadId, LEFT);
    withheld.now = false;
    const remote = new RemoteConversationStore("/threads/", undefined, store, undefined, false);
    expect(await remote.loadMessages(threadId)).toEqual(said("first words"));
    expect(remote.loadContinue(threadId)).toEqual(LEFT);
    expect(remote.loadContinue(threadId)).toEqual(LEFT);

    remote.saveMessages(threadId, said("second words"));
    remote.saveContinue(threadId, null);
    expect(await remote.loadMessages(threadId)).toEqual([]);
    expect(remote.loadContinue(threadId)).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("RemoteConversationStore with cacheMessages off, over a store that holds no text", () => {
  it("offers no run to go on from, and loads the server's messages", async () => {
    const messages = said("first words");
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ messages })));
    const local = new MemoryStore();
    const threadId = local.threadId();
    local.saveMessages(threadId, []);
    local.saveContinue(threadId, LEFT);
    const remote = new RemoteConversationStore("/threads/", undefined, local, undefined, false);

    expect(remote.loadContinue(threadId)).toBeNull();
    expect(local.loadContinue(threadId)).toBeNull();
    expect(await remote.loadMessages(threadId)).toEqual(messages);
    vi.unstubAllGlobals();
  });
});

describe("RemoteConversationStore, over a store that held more than the server has", () => {
  const first = said("first words");
  const both = [...first, ...said("second words")];

  it.each<[string, unknown, readonly Message[]]>([
    ["what is held, where it goes on from the server's", first, both],
    ["what is held, where the server names no messages", undefined, both],
    [
      "the server's, where it has as much",
      both.map((each) => ({ ...each, name: "own" })),
      both.map((each) => ({ ...each, name: "own" })),
    ],
    ["the server's, where it went another way", said("other words"), said("other words")],
    ["the server's, where it has more", [...both, ...said("third")], [...both, ...said("third")]],
  ])("loads %s", async (_, messages, loaded) => {
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ messages })));
    const { store, withheld } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, both);
    withheld.now = false;
    const remote = new RemoteConversationStore("/threads/", undefined, store, undefined, false);

    expect(await remote.loadMessages(threadId)).toMatchObject(loaded);
    vi.unstubAllGlobals();
  });

  it("loads the server's where its messages carry no ids to compare", async () => {
    const messages = [{ role: "user", content: "a" }];
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ messages })));
    const { store, withheld } = held();
    const threadId = store.threadId();
    store.saveMessages(threadId, []);
    withheld.now = false;
    const remote = new RemoteConversationStore("/threads/", undefined, store, undefined, false);

    expect(await remote.loadMessages(threadId)).toEqual(messages);
    vi.unstubAllGlobals();
  });
});
