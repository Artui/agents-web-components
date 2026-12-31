import { beforeEach, describe, expect, it } from "vitest";
import { type ContinueRecord, SessionStorageStore } from "../src/core/conversation_store.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";

const RECORD: ContinueRecord = {
  ending: { limit: 3 },
  turn: ["a1"],
  results: [{ id: "r1", role: "tool", toolCallId: "c1", content: "Ada's address" }],
};

const kept = (): string => JSON.stringify({ ...sessionStorage });

const remote = (cacheMessages: boolean): RemoteConversationStore =>
  new RemoteConversationStore(
    "data:application/json,{}#",
    undefined,
    new SessionStorageStore("help"),
    undefined,
    cacheMessages,
  );

beforeEach(() => {
  sessionStorage.clear();
});

describe.each([
  ["SessionStorageStore", () => new SessionStorageStore("help")],
  ["MemoryStore", () => new MemoryStore()],
  ["RemoteConversationStore", () => remote(true)],
] as const)("%s", (_, make) => {
  it("keeps a run to go on from for its own thread, until it is told to forget it", () => {
    const store = make();
    expect(store.loadContinue("t1")).toBeNull();
    store.saveContinue("t1", RECORD);
    expect(store.loadContinue("t1")).toEqual(RECORD);
    expect(store.loadContinue("t2")).toBeNull();
    store.saveContinue("t1", null);
    expect(store.loadContinue("t1")).toBeNull();
  });

  it("forgets it with the thread", () => {
    const store = make();
    store.saveContinue("t1", RECORD);
    store.saveContinue("t2", RECORD);
    store.clear("t1");
    expect(store.loadContinue("t1")).toBeNull();
    expect(store.loadContinue("t2")).toEqual(RECORD);
  });
});

describe("a store that is emptied", () => {
  it("purge leaves no result behind, and touches no other namespace", () => {
    new SessionStorageStore("help").saveContinue("t1", RECORD);
    new SessionStorageStore("other").saveContinue("t1", RECORD);
    SessionStorageStore.purge("help");
    expect(new SessionStorageStore("help").loadContinue("t1")).toBeNull();
    expect(new SessionStorageStore("other").loadContinue("t1")).toEqual(RECORD);
    SessionStorageStore.purge("other");
    expect(kept()).not.toContain("Ada");
  });

  it("adopt moves it, and leaves no copy", () => {
    new SessionStorageStore("").saveContinue("t1", RECORD);
    SessionStorageStore.adopt("", "ada");
    expect(new SessionStorageStore("").loadContinue("t1")).toBeNull();
    expect(new SessionStorageStore("ada").loadContinue("t1")).toEqual(RECORD);
  });

  it("clear with no thread empties a MemoryStore of it", () => {
    const store = new MemoryStore();
    store.saveContinue("t1", RECORD);
    store.clear();
    expect(store.loadContinue("t1")).toBeNull();
  });
});

describe("RemoteConversationStore with cacheMessages off", () => {
  it("writes none", () => {
    remote(false).saveContinue("t1", RECORD);
    expect(kept()).not.toContain("Ada");
  });

  it("forgets one kept while it was on", () => {
    remote(true).saveContinue("t1", RECORD);
    expect(kept()).toContain("Ada");
    expect(remote(false).loadContinue("t1")).toBeNull();
    expect(kept()).not.toContain("Ada");
  });
});
