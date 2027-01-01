import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";

const LISTED = [
  { thread_id: "t1", title: "Flights", updated_at: null, preview: "" },
  { thread_id: "t2", title: "Hotels", updated_at: null, preview: "" },
];

const list = (): Response => Response.json({ threads: LISTED });
const down = (): Response => new Response("<h1>down</h1>", { status: 500 });

/** A server whose list and writes are answered as each test says; a `null` is no answer. */
const server = {
  list: list as () => Response | null,
  writes: [] as ((() => Response) | null)[],
  /** What a write waits for before it is answered. */
  held: Promise.resolve(),
};

/** Keep the next writes unanswered until the function returned is called. */
function hold(): () => void {
  let release = (): void => {};
  server.held = new Promise((resolve) => {
    release = resolve;
  });
  return release;
}

const answered = (response: Response | null): Promise<Response> =>
  response === null ? Promise.reject(new TypeError("offline")) : Promise.resolve(response);

const store = (local = new SessionStorageStore()): RemoteConversationStore =>
  new RemoteConversationStore("/threads/", () => ({}), local);

const titles = async (from: RemoteConversationStore): Promise<string[]> =>
  (await from.listThreads()).map((row) => row.title);

beforeEach(() => {
  server.list = list;
  server.writes = [];
  server.held = Promise.resolve();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === undefined) {
        return answered(server.list());
      }
      const answer = server.writes.shift();
      await server.held;
      return answered(answer?.() ?? null);
    }),
  );
});

describe("the list alone, whether or not anyone asks how a request ended", () => {
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  it("keeps its rows over a failed listing", async () => {
    const remote = store();
    await remote.listThreads();
    server.list = down;
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
  });

  it("holds a row whose delete was refused", async () => {
    server.writes = [down];
    const remote = store();
    remote.clear("t1");
    await settle();
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
  });

  it("holds the title the server kept when it refused another", async () => {
    server.writes = [down];
    const remote = store();
    remote.renameThread("t1", "Trip");
    await settle();
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
  });
});

describe("a listing that fails", () => {
  it.each([
    ["a 500", down],
    ["no answer", () => null],
    ["no JSON", () => new Response("<h1>proxy</h1>")],
  ])("keeps the rows the server last listed over %s, and says so", async (_what, failure) => {
    const remote = store();
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
    expect(remote.listFailed()).toBe(false);

    server.list = failure;
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
    expect(remote.listFailed()).toBe(true);

    server.list = list;
    await remote.listThreads();
    expect(remote.listFailed()).toBe(false);
  });

  it("answers with the tab's own rows before any list came", async () => {
    server.list = down;
    const remote = store();
    remote.saveMessages("t9", [{ id: "u1", role: "user", content: "Trains" }]);
    expect(await titles(remote)).toEqual(["Trains"]);
    expect(remote.listFailed()).toBe(true);
  });

  it("does not count an empty list as one", async () => {
    server.list = () => Response.json({ threads: [] });
    const remote = store();
    expect(await titles(remote)).toEqual([]);
    expect(remote.listFailed()).toBe(false);
  });
});

describe("a delete", () => {
  it("lists the row again when the server refuses it, with the server's reason", async () => {
    server.writes = [() => Response.json({ error: "a child still runs" }, { status: 409 })];
    const remote = store();
    const answer = hold();
    remote.clear("t1");
    expect(await titles(remote)).toEqual(["Hotels"]);

    answer();
    expect(await remote.changeRefused("t1")).toEqual({ reason: "a child still runs" });
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
  });

  it.each([
    ["an HTML page", down],
    ["a JSON null", () => Response.json(null, { status: 500 })],
    ["an empty reason", () => Response.json({ error: "" }, { status: 500 })],
    ["a reason that is no text", () => Response.json({ error: { code: 1 } }, { status: 500 })],
    ["no answer", null],
  ])("is refused without a reason by %s", async (_what, answer) => {
    server.writes = [answer];
    const remote = store();
    remote.clear("t1");
    expect(await remote.changeRefused("t1")).toEqual({ reason: null });
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
  });

  it.each([
    ["made", () => new Response(null, { status: 204 })],
    ["of a thread the server no longer has", () => new Response("{}", { status: 404 })],
  ])("keeps the row away once %s", async (_what, answer) => {
    server.writes = [answer];
    const remote = store();
    remote.clear("t1");
    expect(await remote.changeRefused("t1")).toBeNull();
    expect(await titles(remote)).toEqual(["Hotels"]);
  });

  it("puts back a row of this tab, in its place, while the server answers nothing", async () => {
    server.list = () => null;
    const local = new SessionStorageStore();
    const remote = store(local);
    vi.useFakeTimers({ toFake: ["Date"], now: 1000 });
    remote.saveMessages("old", [{ id: "u1", role: "user", content: "Older" }]);
    vi.setSystemTime(2000);
    remote.saveMessages("new", [{ id: "u2", role: "user", content: "Newer" }]);
    vi.useRealTimers();
    expect(await titles(remote)).toEqual(["Newer", "Older"]);

    remote.clear("new");
    await remote.changeRefused("new");
    expect(await titles(remote)).toEqual(["Newer", "Older"]);

    // Saved to again, it is the local store's row once more, and is listed once.
    remote.saveMessages("new", [{ id: "u2", role: "user", content: "Newer" }]);
    expect(await titles(remote)).toEqual(["Newer", "Older"]);

    server.writes = [() => new Response(null, { status: 204 })];
    remote.clear("new");
    await remote.changeRefused("new");
    expect(await titles(remote)).toEqual(["Older"]);
  });
});

describe("a rename", () => {
  it("gives the row its title back when the server refuses it", async () => {
    server.writes = [() => Response.json({ error: "too long" }, { status: 400 })];
    const remote = store();
    const answer = hold();
    remote.renameThread("t1", "Trip");
    expect(await titles(remote)).toEqual(["Trip", "Hotels"]);

    answer();
    expect(await remote.changeRefused("t1")).toEqual({ reason: "too long" });
    expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
  });

  it("is refused by a 404 too: the title was not kept", async () => {
    server.writes = [() => Response.json({ error: "not found" }, { status: 404 })];
    const remote = store();
    remote.renameThread("t1", "Trip");
    expect(await remote.changeRefused("t1")).toEqual({ reason: "not found" });
  });

  it("falls back to the rename before it, and leaves a later one alone", async () => {
    const ok = (): Response => Response.json({});
    const remote = store();
    server.writes = [ok, down];
    remote.renameThread("t1", "First");
    remote.renameThread("t1", "Second");
    expect(await remote.changeRefused("t1")).toEqual({ reason: null });
    expect(await titles(remote)).toEqual(["First", "Hotels"]);

    server.writes = [down, ok];
    remote.renameThread("t1", "Third");
    remote.renameThread("t1", "Fourth");
    expect(await remote.changeRefused("t1")).toBeNull();
    expect(await titles(remote)).toEqual(["Fourth", "Hotels"]);
  });

  it("reaches the tab's own rows at once, and is kept there only once made", async () => {
    server.list = down;
    server.writes = [down, () => Response.json({})];
    const local = new SessionStorageStore();
    const remote = store(local);
    remote.saveMessages("t9", [{ id: "u1", role: "user", content: "Trains" }]);
    const answer = hold();
    remote.renameThread("t9", "Trip");
    expect(await titles(remote)).toEqual(["Trip"]);
    answer();
    await remote.changeRefused("t9");
    expect(await titles(remote)).toEqual(["Trains"]);

    remote.renameThread("t9", "Journey");
    await remote.changeRefused("t9");
    expect((await local.listThreads())[0]?.title).toBe("Journey");
  });
});

it.each([
  ["rename", (remote: RemoteConversationStore) => remote.renameThread("t1", "Trip")],
  ["delete", (remote: RemoteConversationStore) => remote.clear("t1")],
])("takes back a %s whose headers could not be read", async (_what, change) => {
  let token = true;
  const remote = new RemoteConversationStore("/threads/", () => {
    if (!token) {
      throw new Error("signed out");
    }
    return {};
  });
  await remote.listThreads();
  token = false;
  change(remote);
  expect(await remote.changeRefused("t1")).toEqual({ reason: null });
  token = true;
  expect(await titles(remote)).toEqual(["Flights", "Hotels"]);
});

it("knows of no refusal of a thread nothing was asked of", async () => {
  expect(await store().changeRefused("t1")).toBeNull();
});
