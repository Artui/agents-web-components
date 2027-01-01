import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { FORGET_LISTS, RemoteConversationStore } from "../src/core/remote_conversation_store.js";

const ROW = { thread_id: "t1", title: "Flights", updated_at: "2026-12-14T12:00:00Z", preview: "" };

const listed = (rows: readonly object[], headers: Record<string, string> = {}): Response =>
  Response.json({ threads: rows }, { headers });
const titles = async (from: RemoteConversationStore): Promise<string[]> =>
  (await from.listThreads()).map((row) => row.title);

describe("what a store forgets of the person who left", () => {
  let local: SessionStorageStore;
  let remote: RemoteConversationStore;
  let list: (init: RequestInit) => Response | Promise<Response>;
  let sent: string[];

  beforeEach(() => {
    local = new SessionStorageStore();
    remote = new RemoteConversationStore("/threads/", () => ({}), local);
    list = () => listed([ROW]);
    sent = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (init.method === undefined) {
        return list(init);
      }
      sent.push(`${init.method} ${url}`);
      return Response.json({});
    });
  });

  const down = (): Response => new Response(null, { status: 500 });

  it("keeps no list of theirs that answers afterwards", async () => {
    let answer = (_: Response): void => {};
    list = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    const late = remote.listThreads();
    await Promise.resolve();
    remote[FORGET_LISTS]();
    answer(listed([ROW]));
    await late;
    list = down;
    expect(await titles(remote)).toEqual([]);
  });

  it("does not ask whether their list still holds", async () => {
    list = () => listed([ROW], { ETag: '"ann"' });
    await remote.listThreads();
    remote[FORGET_LISTS]();
    list = (init) =>
      "If-None-Match" in (init.headers as Record<string, string>)
        ? new Response(null, { status: 304 })
        : listed([]);
    expect(await titles(remote)).toEqual([]);
  });

  it("gives a shared conversation the server's title, not the one they gave it", async () => {
    remote.renameThread("t1", "Private");
    await remote.changeRefused("t1");
    remote[FORGET_LISTS]();
    expect(await titles(remote)).toEqual(["Flights"]);
  });

  it("lists no conversation they had begun that the server does not list", async () => {
    remote.setActiveThread("t9");
    remote.saveMessages("t9", [{ id: "u1", role: "user", content: "Private" }]);
    expect(await titles(remote)).toEqual(["Private", "Flights"]);
    remote[FORGET_LISTS]();
    expect(await titles(remote)).toEqual(["Flights"]);
  });

  it("marks nothing as read for the next person that they had read", async () => {
    remote.markRead("t1");
    remote[FORGET_LISTS]();
    list = () => listed([{ ...ROW, status: "idle", last_read_at: null }]);
    await remote.listThreads();
    expect(sent).toEqual([]);
  });

  it("answers a list that fails with no row of the tab's", async () => {
    remote.saveMessages("t9", [{ id: "u1", role: "user", content: "Private" }]);
    list = down;
    expect(await titles(remote)).toEqual(["Private"]);
    remote[FORGET_LISTS]();
    expect(await titles(remote)).toEqual([]);
  });
});
