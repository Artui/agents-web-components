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

describe("<ag-ui-agents> inbox stream that fails", () => {
  const encoder = new TextEncoder();
  const frame = (etag: string, ...threads: object[]): string =>
    `id: ${etag}\ndata: ${JSON.stringify({ threads })}\n\n`;
  const status = (code: number) => async (): Promise<Response> =>
    new Response("no", { status: code });
  const offline = (): Promise<Response> => Promise.reject(new TypeError("offline"));

  /** A stream the test writes to, ends and breaks. */
  function open(): {
    answer: () => Promise<Response>;
    send: (text: string) => void;
    end: () => void;
    drop: () => void;
  } {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(it) {
        controller = it;
      },
    });
    return {
      answer: async () =>
        new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } }),
      send: (text) => controller.enqueue(encoder.encode(text)),
      end: () => controller.close(),
      drop: () => controller.error(new TypeError("cut")),
    };
  }

  function answers(...each: (() => Promise<Response>)[]): void {
    for (const answer of each) {
      fetchMock.mockImplementationOnce(answer);
    }
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
  }

  async function watching(): Promise<{
    home: AgUiAgents;
    events: (AgentsErrorDetail | "change")[];
  }> {
    const home = provider({ "data-inbox-url": INBOX, "data-inbox-transport": "stream" });
    const events = heard(home);
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    return { home, events };
  }

  const reconnect = (): Promise<unknown> => vi.advanceTimersByTimeAsync(5000);
  const named = (): (string | null)[] =>
    fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Last-Event-ID"));

  it("tells an outage once for each status it has", async () => {
    answers(status(500), status(500), offline, async () => new Response(null, { status: 204 }));
    const { home, events } = await watching();
    expect(home.inboxState).toBe("failed");
    await reconnect();
    await reconnect();
    await reconnect();

    expect(events).toEqual([
      { during: "inbox", status: 500 },
      { during: "inbox", status: 0 },
      { during: "inbox", status: 204 },
    ]);
  });

  it("says nothing of a stream the server ends, and reopens it", async () => {
    const stream = open();
    answers(stream.answer);
    const { home, events } = await watching();
    stream.send(frame('"a"', ROW));
    stream.end();
    await reconnect();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(home.inboxState).toBe("read");
    expect(events).toEqual(["change"]);
    expect(named()).toEqual([null, '"a"']);
  });

  it("says nothing of one cut after its list, as a proxy cuts it, and reopens it", async () => {
    const first = open();
    const second = open();
    answers(first.answer, second.answer);
    const { home, events } = await watching();
    first.send(frame('"a"', ROW));
    first.drop();
    await reconnect();
    second.drop();
    await reconnect();

    expect(home.inboxState).toBe("read");
    expect(events).toEqual(["change"]);
    expect(named()).toEqual([null, '"a"', '"a"']);
  });

  it("tells of one cut before any list came", async () => {
    const stream = open();
    answers(stream.answer);
    const { home, events } = await watching();
    stream.drop();
    await vi.advanceTimersByTimeAsync(0);

    expect(home.inboxState).toBe("failed");
    expect(events).toEqual([{ during: "inbox", status: 200 }]);
  });

  it("tells of a frame it cannot read, whatever came before it", async () => {
    const stream = open();
    answers(stream.answer);
    const { home } = await watching();
    stream.send(frame('"a"', ROW));
    stream.send("data: {\n\n");
    await vi.advanceTimersByTimeAsync(0);

    expect(home.inboxState).toBe("failed");
  });

  it("keeps the rows through one that could not be reopened, and asks for the whole list again", async () => {
    const first = open();
    const second = open();
    const third = open();
    answers(first.answer, status(500), second.answer, third.answer);
    const { home, events } = await watching();
    first.send(frame('"a"', ROW));
    first.drop();
    await reconnect();
    expect([home.inboxState, home.inbox.length]).toEqual(["failed", 1]);

    await reconnect();
    // Open is not read: the state waits for the list.
    expect(home.inboxState).toBe("failed");
    second.send(frame('"a"', ROW));
    await vi.advanceTimersByTimeAsync(0);
    expect(home.inboxState).toBe("read");
    second.end();
    await reconnect();

    expect(events).toEqual(["change", { during: "inbox", status: 500 }, "change"]);
    expect(named()).toEqual([null, '"a"', null, '"a"']);
  });

  it("counts a getHeaders that threw, and goes on", async () => {
    answers(status(500));
    const home = provider({ "data-inbox-url": INBOX, "data-inbox-transport": "stream" });
    home.getHeaders = vi
      .fn(() => ({}))
      .mockImplementationOnce(() => {
        throw new Error("no token");
      });
    const events = heard(home);
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    await reconnect();

    expect(events).toEqual([
      { during: "inbox", status: 0 },
      { during: "inbox", status: 500 },
    ]);
  });

  it("tells one outage once when the watch falls back to polling, and recovers by it", async () => {
    const garbled = async (): Promise<Response> => new Response("{", { status: 200 });
    answers(garbled, garbled, async () => json({ threads: [ROW] }));
    const { home, events } = await watching();
    // The stream's own request reports it, and the poll that follows does not again.
    expect(events).toEqual([{ during: "inbox", status: 200 }]);
    await reconnect();
    expect(events).toEqual([{ during: "inbox", status: 200 }]);
    await reconnect();

    expect(home.inboxState).toBe("read");
    expect(events).toEqual([{ during: "inbox", status: 200 }, "change"]);
    expect(
      fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Accept")),
    ).toEqual(["text/event-stream", null, null]);
  });

  it("says nothing of an answer that came after the stop", async () => {
    const late = held();
    fetchMock.mockReturnValue(late.answer);
    const { home, events } = await watching();
    home.remove();
    late.give(new Response("no", { status: 500 }));
    await vi.advanceTimersByTimeAsync(0);

    expect([home.inboxState, events]).toEqual(["loading", []]);
  });

  it("asks no more once whoever hears of the failure takes it off the page", async () => {
    answers(status(500));
    const home = provider({ "data-inbox-url": INBOX, "data-inbox-transport": "stream" });
    home.addEventListener("ag-ui-agents-error", () => home.remove());
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    await reconnect();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  const accepted = (): (string | null)[] =>
    fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Accept"));

  it("reopens an open stream for the whole list when a refresh could not read it", async () => {
    const first = open();
    const second = open();
    answers(first.answer, status(502), second.answer);
    const { home, events } = await watching();
    first.send(frame('"a"', ROW));
    await vi.advanceTimersByTimeAsync(0);
    await home.refresh();
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(accepted()).toEqual(["text/event-stream", null, "text/event-stream"]);
    expect(named()).toEqual([null, null, null]);
    expect(home.inboxState).toBe("failed");
    second.send(frame('"a"', ROW));
    await vi.advanceTimersByTimeAsync(0);

    expect([home.inboxState, home.inbox.length]).toEqual(["read", 1]);
    expect(events).toEqual(["change", { during: "inbox", status: 502 }, "change"]);
  });

  it("leaves a stream that has failed to its own wait, whatever a refresh hears", async () => {
    answers(status(500), offline, status(500), status(500));
    const { home, events } = await watching();
    await home.refresh();
    await home.refresh();
    await vi.advanceTimersByTimeAsync(4999);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);

    expect(accepted()).toEqual(["text/event-stream", null, null, "text/event-stream"]);
    expect(events).toEqual([
      { during: "inbox", status: 500 },
      { during: "inbox", status: 0 },
      { during: "inbox", status: 500 },
    ]);
  });

  it("restarts once where the reopened stream fails too, then waits as before", async () => {
    const first = open();
    answers(first.answer, status(500), status(500));
    const { home, events } = await watching();
    first.send(frame('"a"', ROW));
    await vi.advanceTimersByTimeAsync(0);
    await home.refresh();
    await vi.advanceTimersByTimeAsync(4999);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(events).toEqual(["change", { during: "inbox", status: 500 }]);
  });

  it("opens no stream for a watch that fell back to polling", async () => {
    answers(async () => json({ threads: [ROW] }), status(500));
    const { home } = await watching();
    await home.refresh();
    await vi.advanceTimersByTimeAsync(0);

    expect(accepted()).toEqual(["text/event-stream", null]);
    expect(home.inboxState).toBe("failed");
  });

  it.each<[string, (home: AgUiAgents) => void, string[]]>([
    ["taken off the page", (home) => home.remove(), []],
    [
      "pointed at another inbox",
      (home) => home.setAttribute("data-inbox-url", "/other/inbox/"),
      ["/other/inbox/"],
    ],
  ])("does nothing more for a refresh that failed after it was %s", async (_, move, opened) => {
    const first = open();
    const late = held();
    answers(first.answer, () => late.answer);
    const { home, events } = await watching();
    first.send(frame('"a"', ROW));
    await vi.advanceTimersByTimeAsync(0);
    const refreshed = home.refresh();
    move(home);
    await vi.advanceTimersByTimeAsync(0);
    late.give(new Response("no", { status: 500 }));
    await refreshed;
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock.mock.calls.slice(2).map(([url]) => url)).toEqual(opened);
    expect(events.filter((event) => event !== "change")).toEqual([]);
  });

  it("opens no stream for a refresh that fails off the page", async () => {
    answers(status(500));
    const home = provider({ "data-inbox-url": INBOX, "data-inbox-transport": "stream" });
    await home.refresh();
    await vi.advanceTimersByTimeAsync(5000);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(home.inboxState).toBe("failed");
  });
});

describe("<ag-ui-agents> with no inbox to read", () => {
  it("is off until it is given one, and off again once that is taken away", async () => {
    fetchMock.mockImplementation(async () => json({ threads: [ROW] }));
    const home = provider({});
    const events = heard(home);
    document.body.append(home);
    await vi.advanceTimersByTimeAsync(0);
    expect(home.inboxState).toBe("off");

    home.setAttribute("data-inbox-url", INBOX);
    expect([home.inboxState, events]).toEqual(["loading", ["change"]]);
    await vi.advanceTimersByTimeAsync(0);
    expect(home.inboxState).toBe("read");
    home.removeAttribute("data-inbox-url");
    expect([home.inboxState, home.inbox.length, events.length]).toEqual(["off", 0, 3]);
  });

  it("tells nothing of an inbox set before it is on the page", () => {
    const home = provider({});
    const events = heard(home);
    home.setAttribute("data-inbox-url", INBOX);
    expect([home.inboxState, events]).toEqual(["loading", []]);
  });
});
