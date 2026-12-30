/**
 * `<ag-ui-agents>` when the directory or the inbox cannot be read: the event
 * that says so, what `inboxState` answers, and that no answer is taken for a
 * read that it was not.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentsErrorDetail } from "../src/agents/types.js";
import { AGENTS_TAG, INBOX_CHANGE_EVENT } from "../src/constants.js";

defineAgents();

const DIRECTORY = "/home/agents/";
const INBOX = "/home/inbox/";
const ROW = { thread_id: "w", agent_id: "board", title: "Waits", updated_at: null, preview: "" };
const UNCHANGED = (): Response => new Response(null, { status: 304 });

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

function json(body: object, etag = '"1"'): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { ETag: etag } });
}

function provider(attributes: Record<string, string>): AgUiAgents {
  const home = document.createElement(AGENTS_TAG) as AgUiAgents;
  for (const [name, value] of Object.entries(attributes)) {
    home.setAttribute(name, value);
  }
  return home;
}

function heard(home: AgUiAgents): (AgentsErrorDetail | "change")[] {
  const events: (AgentsErrorDetail | "change")[] = [];
  home.addEventListener("ag-ui-agents-error", (event) => {
    expect([event.bubbles, event.composed]).toEqual([true, true]);
    events.push((event as CustomEvent<AgentsErrorDetail>).detail);
  });
  home.addEventListener(INBOX_CHANGE_EVENT, () => events.push("change"));
  return events;
}

/** An answer held back until it is given. */
function held(): { answer: Promise<Response>; give: (response: Response) => void } {
  let give: (response: Response) => void = () => undefined;
  const answer = new Promise<Response>((resolve) => {
    give = resolve;
  });
  return { answer, give };
}

beforeEach(() => {
  document.body.replaceChildren();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("<ag-ui-agents> directory that cannot be read", () => {
  it("says so on each failed read, and not on a 304", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(new Response("no", { status: 500 }))
      .mockResolvedValueOnce(new Response("{", { status: 200 }))
      .mockResolvedValueOnce(json({ agents: [] }))
      .mockResolvedValueOnce(UNCHANGED());
    const home = provider({ "data-agents-url": DIRECTORY });
    const events = heard(home);
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    for (let more = 0; more < 4; more += 1) {
      await home.refresh();
    }

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(events).toEqual([
      { during: "directory", status: 0 },
      { during: "directory", status: 500 },
      { during: "directory", status: 200 },
    ]);
  });

  it("says nothing of a failure that a later read overtook", async () => {
    const first = held();
    fetchMock.mockReturnValueOnce(first.answer).mockResolvedValueOnce(json({ agents: [] }));
    const home = provider({ "data-agents-url": DIRECTORY });
    const events = heard(home);
    document.body.append(home);
    await home.refresh();
    first.give(new Response("no", { status: 500 }));
    await vi.advanceTimersByTimeAsync(0);

    expect(events).toEqual([]);
  });
});

describe("<ag-ui-agents> inbox that cannot be read", () => {
  it("is loading until read, and tells an outage once for each status it has", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("no", { status: 500 }))
      .mockResolvedValueOnce(new Response("no", { status: 500 }))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(json({ threads: [ROW] }))
      .mockResolvedValueOnce(new Response("no", { status: 500 }))
      .mockResolvedValue(UNCHANGED());
    const home = provider({ "data-inbox-url": INBOX });
    const events = heard(home);
    const states = [home.inboxState];
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    states.push(home.inboxState);
    for (let polls = 0; polls < 6; polls += 1) {
      await vi.advanceTimersByTimeAsync(5000);
      states.push(home.inboxState);
    }

    expect(states).toEqual([
      "loading",
      "failed",
      "failed",
      "failed",
      "read",
      "failed",
      "read",
      "read",
    ]);
    // The first 304 ends an outage, which is a change; the next one is none.
    expect(events).toEqual([
      { during: "inbox", status: 500 },
      { during: "inbox", status: 0 },
      "change",
      { during: "inbox", status: 500 },
      "change",
    ]);
    expect(home.inbox.map((row) => row.threadId)).toEqual(["w"]);
  });

  it("reads the inbox at once on refresh, and not without a URL", async () => {
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 503 }));
    const home = provider({ "data-inbox-url": INBOX });
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    fetchMock.mockResolvedValueOnce(json({ threads: [ROW] }));
    await home.refresh();

    expect(home.inboxState).toBe("read");
    expect(home.inbox).toHaveLength(1);

    home.setAttribute("data-inbox-url", "");
    await home.refresh();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("goes on polling after a getHeaders that threw", async () => {
    fetchMock.mockResolvedValue(json({ threads: [ROW] }));
    const home = provider({ "data-inbox-url": INBOX });
    let ready = false;
    home.getHeaders = () => {
      if (!ready) {
        throw new Error("no session yet");
      }
      return {};
    };
    const events = heard(home);
    // On the tree without the fix the throw escapes the poll and ends the watch.
    const escaped = vi.fn();
    process.on("unhandledRejection", escaped);
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    ready = true;
    await vi.advanceTimersByTimeAsync(5000);
    process.off("unhandledRejection", escaped);

    expect(home.inbox).toHaveLength(1);
    expect(events).toEqual([{ during: "inbox", status: 0 }, "change"]);
  });

  it("asks for the rows again after an answer that a disconnect dropped", async () => {
    const first = held();
    fetchMock.mockImplementation(async (_url, init) =>
      "If-None-Match" in (init?.headers ?? {}) ? UNCHANGED() : json({ threads: [ROW] }),
    );
    fetchMock.mockReturnValueOnce(first.answer);
    const home = provider({ "data-inbox-url": INBOX });
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    home.remove();
    first.give(json({ threads: [ROW] }));
    await vi.advanceTimersByTimeAsync(0);
    const whileAway = home.inbox;
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);

    expect(home.inbox.map((row) => row.threadId)).toEqual(["w"]);
    expect(whileAway).toEqual([]);
  });

  it("tells of no change when the URL moves before any read", async () => {
    fetchMock.mockReturnValue(new Promise<Response>(() => undefined));
    const home = provider({ "data-inbox-url": INBOX });
    const events = heard(home);
    document.body.append(home);
    home.setAttribute("data-inbox-url", "/other/inbox/");
    await vi.advanceTimersByTimeAsync(0);

    expect(events).toEqual([]);
  });

  it("forgets the inbox of another URL, and leaves the same one alone", async () => {
    fetchMock.mockResolvedValue(json({ threads: [ROW] }));
    const home = provider({ "data-inbox-url": INBOX });
    const events = heard(home);
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    fetchMock.mockReset();
    fetchMock.mockReturnValue(new Promise<Response>(() => undefined));

    home.setAttribute("data-inbox-url", INBOX);
    await vi.advanceTimersByTimeAsync(0);
    expect(home.inbox).toHaveLength(1);

    home.setAttribute("data-inbox-url", "/other/inbox/");
    await vi.advanceTimersByTimeAsync(0);
    expect([home.inboxState, home.inbox.length]).toEqual(["loading", 0]);
    expect(events).toEqual(["change", "change"]);
    expect(fetchMock).toHaveBeenLastCalledWith("/other/inbox/", { headers: {} });
  });

  it("drops a refresh that a stream's frame overtook", async () => {
    const late = held();
    let send: (frame: string) => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        send = (frame) => controller.enqueue(new TextEncoder().encode(frame));
      },
    });
    fetchMock.mockImplementation((_url, init) =>
      "Accept" in (init?.headers ?? {})
        ? Promise.resolve(
            new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } }),
          )
        : late.answer,
    );
    const home = provider({ "data-inbox-url": INBOX, "data-inbox-transport": "stream" });
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    const refreshed = home.refresh();
    send(`id: "2"\ndata: ${JSON.stringify({ threads: [ROW] })}\n\n`);
    await vi.advanceTimersByTimeAsync(0);
    late.give(json({ threads: [] }));
    await refreshed;

    expect(home.inbox.map((row) => row.threadId)).toEqual(["w"]);
  });
});
