/**
 * Continue from what the server keeps of a run that met the page's round limit, in a tab that has
 * nothing of it. The bodies are what `scripts/record_round_limit_fixture.py` recorded from a real
 * mount, whose last round makes two page calls.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import {
  FORGET_LISTS,
  RemoteConversationStore,
  STOPPED_AT,
  TELL_STOP,
} from "../src/core/remote_conversation_store.js";
import recorded from "./fixtures/round_limit.json";
import { notices, settle, shadow } from "./helpers/filling_chat.js";
import { continues, press, records, statuses } from "./helpers/reloaded_chat.js";
import {
  type Answer,
  freshTab,
  openPage,
  RoundLimitServer,
  stream,
  THREAD,
  toTheLastField,
  toTheLimit,
} from "./helpers/round_limit_server.js";
import { refused as failing } from "./helpers/scripted_rounds.js";

const DECLINED = "featured: User declined the action.";
const RESULTS = ['title: "filled"', 'slug: "filled"', 'status: "filled"', DECLINED];
const text = (el: AgUiChat): string => shadow(el).textContent ?? "";

const frame = (event: object): string => `data: ${JSON.stringify(event)}`;

/** A `PATCH` answered once it is let. */
function held(server: RoundLimitServer, answer: Answer = recorded.answer): () => Promise<void> {
  let let_: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    let_ = resolve;
  });
  server.tell = () => gate.then(() => answer);
  return async () => {
    let_();
    await settle();
  };
}

let server: RoundLimitServer;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  server = new RoundLimitServer();
  freshTab();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([
  ["with the messages kept in the browser", {}],
  ["with them kept out of it", { "data-threads-cache": "false" }],
  ["with detached runs, whose thread is listed as waiting", { "data-detach-runs": "" }],
] as const)("another tab, %s", (_, attributes) => {
  it("offers Continue, which runs no page tool twice", async () => {
    const before = await openPage(attributes);
    await toTheLimit(before.el);
    expect(before.filled).toEqual(["title", "slug", "status"]);

    freshTab();
    const { el, filled } = await openPage(attributes);

    expect(statuses(el)).toEqual(["done", "done", "done", "declined"]);
    expect(notices(el).map(({ textContent }) => textContent)).toEqual([
      expect.stringContaining("limit of 3 steps"),
    ]);
    expect(continues(el)).toHaveLength(1);

    await press(el);

    expect(server.asked).toHaveLength(4);
    expect(server.results(3)).toEqual(RESULTS);
    expect(filled).toEqual([]);
    expect(text(el)).toContain("All four fields are filled.");
    expect(continues(el)).toEqual([]);
  });
});

it("tells the server the run, the limit and the last round's results, and how each call ended", async () => {
  const { el } = await openPage();
  await toTheLimit(el);

  expect(server.told).toHaveLength(1);
  const [{ url, body }] = server.told as [(typeof server.told)[0]];
  const results = recorded.told.results.map((result) => ({ ...result, id: expect.any(String) }));
  expect(url).toBe(`/agent/threads/${THREAD}/`);
  expect(body).toEqual({ ...recorded.told, results });
  expect(records()).toEqual([]);
});

it("leaves out a result of the last round that the server gave itself", async () => {
  const looked = [
    {
      type: "TOOL_CALL_START",
      toolCallId: "looked",
      toolCallName: "look_up",
      parentMessageId: "id-3",
    },
    { type: "TOOL_CALL_ARGS", toolCallId: "looked", delta: "{}" },
    { type: "TOOL_CALL_END", toolCallId: "looked" },
    { type: "TOOL_CALL_RESULT", toolCallId: "looked", messageId: "m-looked", content: "Seen." },
  ];
  const last = (recorded.rounds[2] as string).split("\n\n");
  last.splice(-2, 0, ...looked.map(frame));
  server.rounds = [...recorded.rounds.slice(0, 2), last.join("\n\n")];
  const { el } = await openPage();
  await toTheLimit(el);

  expect(statuses(el)).toHaveLength(5);
  expect(server.told.map(({ body }) => body)).toMatchObject([
    { results: [{ toolCallId: "status" }, { toolCallId: "featured" }] },
  ]);
});

describe("no Continue in another tab", () => {
  const open = async (stands: RoundLimitServer["stands"]): Promise<AgUiChat> => {
    server.stands = stands;
    return (await openPage()).el;
  };

  it.each([
    ["a run still going", recorded.going],
    ["a run that waits on an approval", recorded.parked],
    ["a run that ended by itself", recorded.done],
    ["a run stopped, which left its calls open", recorded.before],
  ])("for %s", async (_, stands) => {
    const el = await open(stands);
    expect(text(el)).toContain("Fill the form.");
    expect(continues(el)).toEqual([]);
  });

  it("for a stop of a kind this page does not know", async () => {
    const { detail } = recorded.after;
    const stopped = { ...detail.body.stopped, reason: "budget" };
    const el = await open({
      ...recorded.after,
      detail: { ...detail, body: { ...detail.body, stopped } },
    });
    expect(continues(el)).toEqual([]);
  });

  it("where another page's run asks for an approval by now", async () => {
    const el = await open({ ...recorded.after, row: recorded.parked.row });
    expect(continues(el)).toEqual([]);
  });
});

it("offers Continue by the thread's own word, though the list says that it waits", async () => {
  server.stands = recorded.after;
  const { el } = await openPage({ "data-thread-status": "poll" });
  el.newChat();
  await settle();
  await el.switchThread(THREAD);
  await settle();
  expect(continues(el)).toHaveLength(1);
});

it("says this chat's own limit where the server has none", async () => {
  const { detail } = recorded.after;
  const stopped = { run_id: "r3", reason: "round-limit" };
  server.stands = {
    ...recorded.after,
    detail: { ...detail, body: { ...detail.body, stopped } },
  };
  const { el } = await openPage({ "data-max-tool-rounds": "7" });
  expect(text(el)).toContain("limit of 7 steps");
});

describe("a server that does not take the results", () => {
  it.each([
    ["one from before it could", recorded.older.answer],
    ...Object.entries(recorded.refused),
  ])("leaves them in this tab: %s", async (_, answer) => {
    server.tell = () => Promise.resolve(answer);
    const before = await openPage();
    await toTheLimit(before.el);
    expect(records()).toHaveLength(1);

    before.el.remove();
    const { el, filled } = await openPage();
    expect(statuses(el)).toEqual(["done", "done", "done", "declined"]);
    await press(el);

    expect(server.results(3)).toEqual(RESULTS);
    expect(filled).toEqual([]);
    expect(records()).toEqual([]);
  });

  it.each([
    ["one from before it could", recorded.older.answer],
    ...Object.entries(recorded.refused),
  ])("is not told again when Continue fails: %s", async (_, answer) => {
    server.tell = () => Promise.resolve(answer);
    const { el } = await openPage();
    await toTheLimit(el);
    server.after.push(failing);
    await press(el);

    expect(continues(el)).toHaveLength(1);
    expect(server.told).toHaveLength(1);
    expect(records()).toHaveLength(1);
  });
});

describe("a continued run that fails", () => {
  const unheard: Answer = { status: 503, body: {} };

  it("before it started tells the server again, if that never answered", async () => {
    server.tell = () => Promise.resolve(unheard);
    const { el } = await openPage();
    await toTheLimit(el);
    expect(records()).toHaveLength(1);
    server.tell = () => Promise.resolve(recorded.answer);
    server.after.push(failing);
    await press(el);

    expect(server.told).toHaveLength(2);
    expect(server.told[1]?.body).toEqual(server.told[0]?.body);
    expect(records()).toEqual([]);
  });

  it("before it started leaves the server's word, and nothing in this tab", async () => {
    const { el } = await openPage();
    await toTheLimit(el);
    server.after.push(failing);
    await press(el);

    expect(server.told).toHaveLength(1);
    expect(records()).toEqual([]);
  });

  it.each([
    ["never answered", unheard],
    ["had taken the results", recorded.answer],
  ])("once it started is kept in this tab, as no reason there fits: %s", async (_, answer) => {
    server.tell = () => Promise.resolve(answer);
    const { el } = await openPage();
    await toTheLimit(el);
    const run = { threadId: THREAD, runId: "r4" };
    const events = [
      { type: "RUN_STARTED", ...run },
      { type: "RUN_ERROR", message: "Broke." },
    ];
    server.after.push(() => stream(events.map((one) => `${frame(one)}\n\n`).join("")));
    await press(el);

    expect(server.told).toHaveLength(1);
    expect(records()).toHaveLength(1);
  });
});

describe("the next run", () => {
  it.each([
    ["stored", recorded.answer],
    ["refused", recorded.older.answer],
  ])("waits until the results are %s, a queued message's too", async (_, answer) => {
    const answerIt = held(server, answer);
    const { el } = await openPage();
    const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
    const decline = await toTheLastField(el);
    input.value = "And then?";
    input.dispatchEvent(new Event("input"));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    decline.click();
    await settle();

    expect(server.told).toHaveLength(1);
    expect(server.asked).toHaveLength(3);

    await answerIt();

    expect(server.asked).toHaveLength(4);
    expect(server.asked[3]?.messages.at(-1)).toMatchObject({ role: "user", content: "And then?" });
    expect(server.results(3)).toEqual(RESULTS);
  });

  it("goes after ten seconds with no answer", async () => {
    held(server);
    const { el } = await openPage();
    const decline = await toTheLastField(el);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    decline.click();
    await vi.advanceTimersByTimeAsync(100);
    continues(el)[0]?.click();
    await vi.advanceTimersByTimeAsync(9_800);
    expect(server.asked).toHaveLength(3);
    expect(server.told[0]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(200);

    expect(server.asked).toHaveLength(4);
    expect(server.told[0]?.signal?.aborted).toBe(true);
  });

  it("is not sent at all once it is stopped", async () => {
    const answerIt = held(server);
    const { el } = await openPage();
    await toTheLimit(el);
    await press(el);
    void el.stop();
    await settle();
    expect(shadow(el).querySelector(".stopped-note")).not.toBeNull();
    await answerIt();

    expect(server.asked).toHaveLength(3);
  });

  it("is stopped at once by a Stop in the tick of its Continue", async () => {
    held(server);
    const { el } = await openPage();
    await toTheLimit(el);
    continues(el)[0]?.click();
    void el.stop();
    await settle();

    expect(el.hasAttribute("data-running")).toBe(false);
    expect(shadow(el).querySelector(".stopped-note")).not.toBeNull();
    expect(server.asked).toHaveLength(3);
  });
});

describe("what the store reads of a thread", () => {
  const load = async (store: RemoteConversationStore): Promise<readonly Message[]> =>
    (await store.loadMessages(THREAD)) ?? [];

  it("goes before what this tab kept, until the thread goes on", async () => {
    const local = new MemoryStore();
    const record = { ending: { limit: 3 }, turn: [], results: [] };
    const store = new RemoteConversationStore("/agent/threads/", undefined, local);
    store.saveContinue(THREAD, record);
    expect(local.loadContinue(THREAD)).toEqual(record);

    server.stands = recorded.after;
    await load(store);
    expect(store[STOPPED_AT](THREAD)).toBe(3);
    expect(local.loadContinue(THREAD)).toBeNull();
    store.saveContinue(THREAD, record);
    expect(local.loadContinue(THREAD)).toBeNull();

    server.stands = recorded.going;
    await load(store);
    expect(store[STOPPED_AT](THREAD)).toBeUndefined();
  });

  it("has how each call ended, off its error where that is all there is", async () => {
    const call = { role: "tool", content: "" };
    const messages = [
      { ...call, error: "interrupted", metadata: { answered_by: "person" } },
      { ...call, error: "No such field." },
      { ...call, error: "denied", metadata: { outcome: "failed" } },
      call,
    ];
    const { detail } = recorded.after;
    server.stands = { ...recorded.after, detail: { ...detail, body: { messages } } };
    const read = await load(new RemoteConversationStore("/agent/threads/"));

    expect(read.map(({ metadata }) => metadata)).toEqual([
      { answered_by: "person", outcome: "interrupted" },
      { outcome: "failed" },
      { outcome: "failed" },
      undefined,
    ]);
  });
});

describe("while the server is being told", () => {
  it("the thread opened again waits for it, and offers Continue", async () => {
    const answerIt = held(server);
    const { el } = await openPage({ "data-threads-cache": "false" });
    await toTheLimit(el);
    el.newChat();
    await settle();
    void el.switchThread(THREAD);
    await settle();
    expect(continues(el)).toEqual([]);
    await answerIt();

    expect(statuses(el)).toEqual(["done", "done", "done", "declined"]);
    expect(continues(el)).toHaveLength(1);
  });

  it.each([
    ["a switch of thread", (el: AgUiChat) => void el.switchThread("other")],
    ["a change of person", (el: AgUiChat) => el.setAttribute("user-key", "bob")],
    ["the element leaving the page", (el: AgUiChat) => el.remove()],
  ])("the thread opened again is not read after %s", async (_, leave) => {
    const answerIt = held(server);
    const { el } = await openPage({ "user-key": "ada" });
    await el.switchThread(THREAD);
    await toTheLimit(el);
    el.newChat();
    await settle();
    const store = el.conversationStore;
    store.saveCheckpoint(THREAD, { toolCallId: "gone" });
    void el.switchThread(THREAD);
    await settle();
    server.read.length = 0;
    leave(el);
    await settle();
    await answerIt();

    expect(server.read).not.toContain(`/agent/threads/${THREAD}/`);
    // A Stop of the run it would have resumed, which leaving the page is not.
    expect(store.loadCheckpoint(THREAD) === null).toBe(el.isConnected);
  });

  const stop = { runId: "r3", limit: 3, results: [] };
  const kept = { ending: { error: { message: "Broke." } }, turn: [], results: [] };

  it("an answer that comes after a later run started is ignored", async () => {
    const answerIt = held(server);
    const local = new MemoryStore();
    const store = new RemoteConversationStore("/agent/threads/", undefined, local);
    const telling = store[TELL_STOP](THREAD, stop);
    store.saveContinue(THREAD, null);
    store.saveContinue(THREAD, kept);
    await answerIt();
    await telling;

    expect(store[STOPPED_AT](THREAD)).toBeUndefined();
    expect(local.loadContinue(THREAD)).toEqual(kept);
  });

  it("an answer that comes after a later stop was told leaves the count to that one", async () => {
    const first = held(server);
    const local = new MemoryStore();
    const store = new RemoteConversationStore("/agent/threads/", undefined, local);
    const telling = store[TELL_STOP](THREAD, stop);
    store.saveContinue(THREAD, null);
    store.saveContinue(THREAD, kept);
    const second = held(server);
    const tellingAgain = store[TELL_STOP](THREAD, { ...stop, limit: 5 });
    await first();
    await telling;
    expect(local.loadContinue(THREAD)).toEqual(kept);

    await second();
    await tellingAgain;

    expect(store[STOPPED_AT](THREAD)).toBe(5);
    expect(local.loadContinue(THREAD)).toBeNull();
  });

  it("the next person's record stays, whatever the answer", async () => {
    const answerIt = held(server);
    const local = new MemoryStore();
    const store = new RemoteConversationStore("/agent/threads/", undefined, local);
    const telling = store[TELL_STOP](THREAD, { runId: "r3", limit: 3, results: [] });
    store[FORGET_LISTS]();
    const theirs = { ending: { limit: 5 }, turn: [], results: [] };
    store.saveContinue(THREAD, theirs);
    await answerIt();
    await telling;

    expect(store[STOPPED_AT](THREAD)).toBeUndefined();
    expect(local.loadContinue(THREAD)).toEqual(theirs);
  });

  it("a limit not met before the person left is not told", async () => {
    const { el } = await openPage({ "user-key": "ada" });
    await el.switchThread(THREAD);
    const decline = await toTheLastField(el);
    el.setAttribute("user-key", "bob");
    decline.click();
    await settle();

    expect(server.told).toEqual([]);
    expect(server.asked).toHaveLength(3);
  });

  it("another person's sign-in is not used for these results", async () => {
    const answerIt = held(server, { status: 401, body: {} });
    const { el } = await openPage({ "user-key": "ada" }, (chat) => {
      chat.retryUnauthorized = true;
      chat.getHeaders = () => ({ "X-User": chat.getAttribute("user-key") ?? "" });
    });
    await el.switchThread(THREAD);
    await toTheLimit(el);
    el.setAttribute("user-key", "bob");
    await settle();
    await answerIt();

    expect(server.told.map(({ headers }) => headers.get("X-User"))).toEqual(["ada"]);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("declined");
  });
});
