/**
 * What `<ag-ui-inbox>` says while its provider has not read the inbox, cannot
 * read it, and after an answer given in place: never "Nothing needs you" of an
 * inbox nobody has read.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import { AGENTS_TAG } from "../src/constants.js";
import { type AgUiInbox, defineInbox, INBOX_TAG, type InboxProvider } from "../src/inbox.js";

defineAgents();
defineInbox();

const EMPTY = "Nothing needs you";
const LOADING = "Checking what needs you...";
const FAILED = "Could not check what needs you.";
const STALE = "Could not check for changes. This list may be out of date.";

const AGENT = { id: "board", name: "Board", description: "", endpoint: "/board/" };

function waiting(id: string, run = `run-${id}`): object {
  return {
    thread_id: id,
    agent_id: "board",
    title: `Thread ${id}`,
    updated_at: "2026-11-23T10:00:00+00:00",
    preview: "",
    status: "waiting",
    run_id: run,
    interrupts: [
      {
        id: `int-${run}`,
        reason: "tool_call",
        message: "Archive the board?",
        toolCallId: run,
        metadata: { destructive: false, kind: "approval" },
      },
    ],
  };
}

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
/** How the server answers an inbox read, and an answer given in place. */
let readInbox: () => Promise<Response>;
let resume: () => Promise<Response>;

function listing(...threads: object[]): () => Promise<Response> {
  return async () => new Response(JSON.stringify({ threads }), { status: 200 });
}

function status(code: number): () => Promise<Response> {
  return async () => new Response("{}", { status: code });
}

const never = (): Promise<Response> => new Promise(() => undefined);

async function mount(variant: "list" | "badge" = "list"): Promise<{
  home: AgUiAgents;
  inbox: AgUiInbox;
}> {
  const home = document.createElement(AGENTS_TAG) as AgUiAgents;
  home.setAttribute("data-agents-url", "/agents/");
  home.setAttribute("data-inbox-url", "/inbox/");
  const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
  inbox.variant = variant;
  home.append(inbox);
  document.body.append(home);
  await vi.advanceTimersByTimeAsync(0);
  return { home, inbox };
}

function find<T extends HTMLElement>(inbox: AgUiInbox, selector: string): T {
  return (inbox.shadowRoot as ShadowRoot).querySelector(selector) as T;
}

/** The lines on screen outside the rows: the empty, loading, failed and out-of-date text. */
function says(inbox: AgUiInbox): string[] {
  return ["empty", "loading", "failed", "stale"]
    .map((name) => find(inbox, `.${name}`))
    .filter((line) => line !== null && !line.hidden)
    .map((line) => line.textContent as string);
}

function threads(inbox: AgUiInbox): string[] {
  return inbox.items.map((item) => item.threadId);
}

/** Each listed thread, and what its row says of the answer given. */
function decisions(inbox: AgUiInbox): (string | null)[][] {
  return [...(inbox.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(".row")].map((row) => [
    row.dataset["threadId"] as string,
    row.querySelector(".decision")?.textContent ?? null,
  ]);
}

const poll = (): Promise<unknown> => vi.advanceTimersByTimeAsync(5000);

beforeEach(() => {
  document.body.replaceChildren();
  readInbox = never;
  resume = never;
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url, init) => {
    if (init?.method === "POST") {
      return resume();
    }
    return url === "/agents/" ? new Response(JSON.stringify({ agents: [AGENT] })) : readInbox();
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("<ag-ui-inbox> before and without a read", () => {
  it("never calls a slow first read empty", async () => {
    let answer: (response: Response) => void = () => undefined;
    readInbox = () => new Promise((resolve) => (answer = resolve));
    const { inbox } = await mount();
    expect(says(inbox)).toEqual([LOADING]);
    expect(inbox.hasAttribute("data-empty")).toBe(false);
    expect(inbox.getAttribute("data-count")).toBe("0");

    answer(await listing()());
    await vi.advanceTimersByTimeAsync(0);
    expect(says(inbox)).toEqual([EMPTY]);
    expect(inbox.hasAttribute("data-empty")).toBe(true);
  });

  it("never calls a 500 empty, and offers Try again, which draws the rows", async () => {
    readInbox = status(500);
    const { inbox } = await mount();
    const retry = find<HTMLButtonElement>(inbox, ".retry");
    expect(says(inbox)).toEqual([FAILED]);
    expect(inbox.hasAttribute("data-empty")).toBe(false);
    expect(retry.hidden).toBe(false);
    expect(retry.textContent).toBe("Try again");

    readInbox = listing(waiting("a"));
    retry.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(threads(inbox)).toEqual(["a"]);
    expect(says(inbox)).toEqual([]);
    expect(retry.hidden).toBe(true);
  });

  it("says it is checking while Try again is out, once however often pressed", async () => {
    readInbox = status(500);
    const { inbox } = await mount();
    const retry = find<HTMLButtonElement>(inbox, ".retry");
    let answer: (response: Response) => void = () => undefined;
    readInbox = () => new Promise((resolve) => (answer = resolve));
    fetchMock.mockClear();
    retry.click();
    retry.click();
    expect(says(inbox)).toEqual([LOADING]);
    expect(retry.hidden).toBe(false);
    expect(retry.getAttribute("aria-disabled")).toBe("true");
    expect(fetchMock.mock.calls.filter(([url]) => url === "/inbox/")).toHaveLength(1);

    answer(new Response("no", { status: 500 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(says(inbox)).toEqual([FAILED]);
    expect(retry.getAttribute("aria-disabled")).toBe("false");
  });

  it("says what was read at once, while the directory it asked for too is still out", async () => {
    readInbox = status(500);
    const { home, inbox } = await mount();
    home.setAttribute("data-agents-url", "/slow/");
    const answered = fetchMock.getMockImplementation() as typeof fetchMock;
    fetchMock.mockImplementation((url, init) => (url === "/slow/" ? never() : answered(url, init)));
    readInbox = listing();
    find(inbox, ".retry").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(says(inbox)).toEqual([EMPTY]);
  });

  it("keeps the rows it had when a later read fails, and says they may be out of date", async () => {
    readInbox = listing(waiting("a"));
    const { inbox } = await mount();
    readInbox = status(500);
    await poll();
    expect(threads(inbox)).toEqual(["a"]);
    expect(says(inbox)).toEqual([STALE]);
    expect(find(inbox, ".retry").hidden).toBe(false);
    expect(find(inbox, ".badge").getAttribute("aria-label")).toBe("Needs you: 1");
    expect(find(inbox, ".count").textContent).toBe("1");

    readInbox = listing(waiting("a"));
    await poll();
    expect(says(inbox)).toEqual([]);
  });

  it("writes no line again on a redraw, which a live region would read out again", async () => {
    readInbox = status(500);
    const { home, inbox } = await mount();
    const region = find(inbox, "[role='status']");
    const observer = new MutationObserver(() => undefined);
    observer.observe(region, { childList: true, characterData: true, subtree: true });
    home.dispatchEvent(new CustomEvent("ag-ui-agents-change"));
    expect(observer.takeRecords()).toEqual([]);
    inbox.strings = { failed: "Kaputt" };
    expect(observer.takeRecords()).not.toEqual([]);
  });

  it("reads the same of a provider it was bound to after the failure", async () => {
    readInbox = status(500);
    const { home } = await mount();
    const late = document.createElement(INBOX_TAG) as AgUiInbox;
    late.variant = "list";
    home.append(late);
    expect(says(late)).toEqual([FAILED]);
  });

  it("has the closed badge say it, with a mark for a failure alone", async () => {
    const { inbox } = await mount("badge");
    const badge = find(inbox, ".badge");
    const count = find(inbox, ".count");
    expect([badge.getAttribute("aria-label"), count.hidden]).toEqual([LOADING, true]);

    readInbox = status(500);
    inbox.provider = null;
    document.body.replaceChildren();
    const failed = (await mount("badge")).inbox;
    expect(find(failed, ".badge").getAttribute("aria-label")).toBe(FAILED);
    expect(find(failed, ".count").hidden).toBe(false);
    expect(find(failed, ".count").textContent).toBe("!");

    readInbox = listing();
    await poll();
    expect(find(failed, ".badge").getAttribute("aria-label")).toBe("Needs you: 0");
    expect(find(failed, ".count").hidden).toBe(true);
  });

  it("takes a provider without the state as read, and one that cannot refresh offers no Try again", () => {
    const own = Object.assign(document.createElement("div"), {
      inbox: [],
      agents: [],
      openThread: () => Promise.resolve(),
    }) as InboxProvider;
    const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
    inbox.variant = "list";
    document.body.append(inbox);
    expect(says(inbox)).toEqual([]);
    inbox.provider = own;
    expect(says(inbox)).toEqual([EMPTY]);

    Object.assign(own, { inboxState: "failed" });
    own.dispatchEvent(new CustomEvent("ag-ui-agents-error"));
    expect(says(inbox)).toEqual([FAILED]);
    expect(find(inbox, ".retry").hidden).toBe(true);
  });

  it("draws the loading and failed text as the fallback of a slot, which strings translate", async () => {
    readInbox = status(500);
    const { inbox } = await mount();
    inbox.strings = { loading: "Moment", failed: "Kaputt", stale: "Alt", retry: "Nochmal" };
    expect(find(inbox, ".failed > slot[name='failed']").textContent).toBe("Kaputt");
    expect(find(inbox, ".loading > slot[name='loading']").textContent).toBe("Moment");
    expect(find(inbox, ".stale").textContent).toBe("Alt");
    expect(find(inbox, ".retry").textContent).toBe("Nochmal");
  });
});

describe("<ag-ui-inbox> row answered in place", () => {
  it("says what was decided from the press until the row leaves", async () => {
    readInbox = listing(waiting("a"), waiting("b"), waiting("c"));
    const { inbox } = await mount();
    find(inbox, '[data-thread-id="a"] .approve').click();
    find(inbox, '[data-thread-id="b"] .deny').click();
    const said = [
      ["a", "Approved"],
      ["b", "Denied"],
      ["c", null],
    ];
    expect(decisions(inbox)).toEqual(said);
    await poll();
    expect(decisions(inbox)).toEqual(said);

    readInbox = listing(waiting("b"), waiting("c"));
    await poll();
    expect(decisions(inbox)).toEqual(said.slice(1));
  });

  it("sends one answer for two presses of a button that a redraw replaced", async () => {
    readInbox = listing(waiting("a"));
    const { inbox } = await mount();
    const approve = find(inbox, ".approve");
    approve.click();
    approve.click();
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  });

  it("takes the word back when the answer was too late or did not arrive", async () => {
    readInbox = listing(waiting("a"), waiting("b"));
    const { inbox } = await mount();
    resume = status(409);
    find(inbox, '[data-thread-id="a"] .approve').click();
    await vi.advanceTimersByTimeAsync(0);
    resume = status(500);
    find(inbox, '[data-thread-id="b"] .approve').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(decisions(inbox)).toEqual([
      ["a", "No longer waiting for an answer"],
      ["b", null],
    ]);
    expect(find(inbox, '[data-thread-id="b"] .answer-error')).not.toBeNull();
  });

  it("asks again when the thread is parked on another run before its row left", async () => {
    readInbox = listing(waiting("a", "run-1"));
    const { inbox } = await mount();
    find(inbox, ".approve").click();
    readInbox = listing(waiting("a", "run-2"));
    await poll();
    expect(decisions(inbox)).toEqual([["a", null]]);
    expect(find<HTMLButtonElement>(inbox, ".approve").disabled).toBe(false);
  });
});

describe("<ag-ui-inbox> over a stream that fails", () => {
  const refused = status(500);
  const said = (rows: object[]) => async (): Promise<Response> =>
    new Response(`id: "1"\ndata: ${JSON.stringify({ threads: rows })}\n\n`, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });

  async function streamed(): Promise<{ inbox: AgUiInbox; told: unknown[] }> {
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    home.setAttribute("data-inbox-url", "/inbox/");
    home.setAttribute("data-inbox-transport", "stream");
    const told: unknown[] = [];
    home.addEventListener("ag-ui-agents-error", (event) =>
      told.push((event as CustomEvent).detail),
    );
    const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
    home.append(inbox);
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    return { inbox, told };
  }

  it("says it could not check, not that it is still checking", async () => {
    readInbox = refused;
    const { inbox, told } = await streamed();
    await poll();

    expect(says(inbox)).toEqual([FAILED]);
    expect(told).toEqual([{ during: "inbox", status: 500 }]);
  });

  it("keeps its rows under the out-of-date line until the next frame", async () => {
    readInbox = said([waiting("t1")]);
    const { inbox } = await streamed();
    expect(says(inbox)).toEqual([]);

    readInbox = refused;
    await poll();
    expect([says(inbox), threads(inbox)]).toEqual([[STALE], ["t1"]]);

    readInbox = said([waiting("t1")]);
    await poll();
    expect([says(inbox), threads(inbox)]).toEqual([[], ["t1"]]);
  });
});

describe("<ag-ui-inbox> with nothing that reads it", () => {
  async function alone(home: HTMLElement | null): Promise<AgUiInbox> {
    const inbox = document.createElement(INBOX_TAG) as AgUiInbox;
    (home ?? document.body).append(inbox);
    if (home !== null) {
      document.body.append(home);
    }
    await vi.advanceTimersByTimeAsync(0);
    return inbox;
  }

  it("does not say that it is checking with no provider", async () => {
    const inbox = await alone(null);
    expect(says(inbox)).toEqual([]);
    expect(inbox.hasAttribute("data-empty")).toBe(false);
    expect(find(inbox, ".badge").getAttribute("aria-label")).toBe("Needs you");
  });

  it("does not say so with a provider that has no inbox, until it has one", async () => {
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    const inbox = await alone(home);
    expect(says(inbox)).toEqual([]);

    readInbox = never;
    home.setAttribute("data-inbox-url", "/inbox/");
    expect(says(inbox)).toEqual(["Checking what needs you..."]);
    home.setAttribute("data-inbox-url", "");
    expect(says(inbox)).toEqual([]);
  });

  it("goes by the address of a provider whose script has not run", async () => {
    const waiting = document.createElement("not-defined-yet") as unknown as AgUiAgents;
    const inbox = await alone(null);
    inbox.provider = waiting;
    expect(says(inbox)).toEqual([]);

    waiting.setAttribute("data-inbox-url", "/inbox/");
    inbox.provider = null;
    inbox.provider = waiting;
    expect(says(inbox)).toEqual(["Checking what needs you..."]);
  });
});
