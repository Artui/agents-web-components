/**
 * Opening a thread that waits for an approval while the request for what it waits on fails.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { PARKED, ParkedThreadServer, parkedCard, THREADS } from "./helpers/parked_thread_server.js";

defineChat();

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function interval(): Promise<void> {
  await vi.advanceTimersByTimeAsync(5000);
  await settle();
}

async function push(server: ParkedThreadServer): Promise<void> {
  server.pushList();
  await settle();
}

interface Following {
  readonly by: string;
  readonly attrs: Record<string, string>;
  readonly check: (server: ParkedThreadServer) => Promise<void>;
}

const WITH_RUN_ROUTES: readonly Following[] = [
  {
    by: 'data-thread-status="stream"',
    attrs: { "data-detach-runs": "", "data-thread-status": "stream" },
    check: push,
  },
  {
    by: 'data-thread-status="poll"',
    attrs: { "data-detach-runs": "", "data-thread-status": "poll" },
    check: interval,
  },
  {
    by: "data-poll-runs",
    attrs: { "data-detach-runs": "", "data-poll-runs": "" },
    check: interval,
  },
];

const FOLLOWING: readonly Following[] = [
  ...WITH_RUN_ROUTES,
  {
    by: 'data-thread-status="stream" without data-detach-runs',
    attrs: { "data-thread-status": "stream" },
    check: push,
  },
  {
    by: 'data-thread-status="poll" without data-detach-runs',
    attrs: { "data-thread-status": "poll" },
    check: interval,
  },
];

async function mounted(
  attrs: Record<string, string>,
  server: ParkedThreadServer,
): Promise<AgUiChat> {
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  await settle();
  return el;
}

/** A chat that opens the parked thread, with the thread list out of reach meanwhile when `down`. */
async function opened(
  attrs: Record<string, string>,
  down: boolean,
  before: (server: ParkedThreadServer) => void = () => undefined,
): Promise<{ el: AgUiChat; server: ParkedThreadServer }> {
  const server = new ParkedThreadServer();
  before(server);
  const el = await mounted(attrs, server);
  server.listDown = down;
  await el.switchThread(PARKED);
  await settle();
  server.listDown = false;
  return { el, server };
}

/** A server with no run store: rows without a status, and no run log for the thread. */
function listNoStatus(server: ParkedThreadServer): void {
  const { status: _status, interrupts: _interrupts, last_read_at: _read, ...row } = server.row;
  server.row = row;
  server.log = null;
}

function transcript(el: AgUiChat): string {
  return el.shadowRoot?.querySelector(".messages")?.textContent ?? "";
}

function send(el: AgUiChat, text: string): void {
  const input = el.shadowRoot?.querySelector<HTMLTextAreaElement>(".input");
  if (!input) {
    throw new Error("expected a composer");
  }
  input.value = text;
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

describe.each(FOLLOWING)("a waiting thread opened while its list fails, under $by", (way) => {
  it("does not say the run ended, and asks for the approval at the next check", async () => {
    const { el, server } = await opened(way.attrs, true);
    expect(parkedCard(el)).toMatchObject({ status: "pending", buttons: [] });
    expect(transcript(el)).not.toContain("Not finished");
    expect(el.running).toBe(false);

    await way.check(server);
    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
    expect(transcript(el)).not.toContain("Not finished");
    expect(el.running).toBe(true);
  });

  it("keeps asking while the list still fails", async () => {
    const { el, server } = await opened(way.attrs, true);
    server.listDownAfterProbe = true;
    server.listDown = way.attrs["data-detach-runs"] === undefined;
    await way.check(server);
    await way.check(server);
    expect(parkedCard(el)).toMatchObject({ status: "pending", buttons: [] });

    server.listDownAfterProbe = false;
    server.listDown = false;
    await way.check(server);
    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
  });

  it("looks again after a check whose load of the thread failed", async () => {
    const { el, server } = await opened(way.attrs, true);
    server.loadDown = true;
    await way.check(server);
    expect(parkedCard(el)).toMatchObject({ status: "pending", buttons: [] });

    server.loadDown = false;
    await way.check(server);
    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
  });

  it("says the call did not finish once a check finds the run over, and looks no more", async () => {
    const { el, server } = await opened(way.attrs, true);
    server.end();
    await way.check(server);
    expect(parkedCard(el)).toMatchObject({ status: "interrupted", buttons: [] });
    expect(transcript(el)).toContain("Not finished: the run ended or moved on");

    const loads = server.loads();
    await way.check(server);
    expect(server.loads()).toBe(loads);
  });

  it("sends a message at once, answering the call as not finished, and looks no more", async () => {
    const { el, server } = await opened(way.attrs, true);
    server.start = ((start) => (runId: string) => {
      server.end();
      server.log = { runId, status: "idle" };
      return start(runId);
    })(server.start);
    send(el, "And the next one");
    await settle();

    const [body] = server.starts();
    expect(server.starts()).toHaveLength(1);
    expect(body?.["resume"]).toBeUndefined();
    expect(body?.["messages"]).toMatchObject([
      { role: "user" },
      { role: "assistant" },
      { role: "tool", toolCallId: "call-1", content: expect.stringContaining("Not finished") },
      { role: "user", content: "And the next one" },
    ]);
    expect(parkedCard(el).status).toBe("interrupted");
    expect(transcript(el)).toContain("On to the next.");

    const loads = server.loads();
    await way.check(server);
    expect(server.loads()).toBe(loads);
  });

  it("keeps a message that failed on screen rather than looking for the approval", async () => {
    const { el, server } = await opened(way.attrs, true);
    server.start = () => new Response(null, { status: 500 });
    send(el, "And the next one");
    await settle();
    await way.check(server);

    expect(transcript(el)).toContain("And the next one");
    expect(el.shadowRoot?.querySelector(".message--failed")).not.toBeNull();
    expect(server.loads()).toBe(1);
  });

  it("asks for nothing more of a run with no approval waiting", async () => {
    const { el, server } = await opened(way.attrs, false, (made) => made.end());
    expect(parkedCard(el).status).toBe("interrupted");
    const asked = [server.loads(), server.listings()];
    expect(asked[0]).toBe(1);
    await way.check(server);

    expect(server.loads()).toBe(asked[0]);
    // The poll of the list itself, and no other.
    const polls = way.attrs["data-thread-status"] === "poll" ? 1 : 0;
    expect(server.listings()).toBe((asked[1] ?? 0) + polls);
  });

  it("draws a thread of a server that lists no status as it did, and loads it once", async () => {
    const { el, server } = await opened(way.attrs, false, listNoStatus);
    expect(parkedCard(el).status).toBe("interrupted");
    await way.check(server);

    expect(server.loads()).toBe(1);
  });

  it("settles the call once a list says the server keeps no status", async () => {
    const { el, server } = await opened(way.attrs, true, listNoStatus);
    await way.check(server);
    expect(parkedCard(el).status).toBe("interrupted");

    const loads = server.loads();
    await way.check(server);
    expect(server.loads()).toBe(loads);
  });
});

describe.each(WITH_RUN_ROUTES)("a thread opened while its list fails, under $by", (way) => {
  it.each([
    ["is over", { runId: "r3", status: "idle" }],
    ["failed", { runId: "r3", status: "failed" }],
    ["is not there", null],
  ])("says the call did not finish when the run log says the run %s", async (_name, log) => {
    const { el, server } = await opened(way.attrs, true, (made) => {
      made.end();
      made.log = log;
      // After the thread and the list have answered, so the card waits for it.
      made.logDelay = 10;
    });
    expect(parkedCard(el).status).toBe("interrupted");
    await way.check(server);
    expect(server.loads()).toBe(1);
  });

  it("reports no end of a run that was over by the time its log first answered", async () => {
    const { el, server } = await opened(way.attrs, true, (made) => {
      made.log = "down";
    });
    const heard = vi.fn();
    el.addEventListener(RUN_FINISHED_EVENT, heard);
    expect(parkedCard(el).status).toBe("pending");
    server.end();
    await way.check(server);

    expect(parkedCard(el).status).toBe("interrupted");
    expect(heard).not.toHaveBeenCalled();
  });

  it("settles the call once the run log says there is no run", async () => {
    const { el, server } = await opened(way.attrs, true, (made) => {
      made.log = "down";
    });
    server.end();
    server.log = null;
    await way.check(server);

    expect(parkedCard(el).status).toBe("interrupted");
  });
});

it("leaves the call open with nothing to follow the runs, until the thread is opened again", async () => {
  const { el, server } = await opened({}, true);
  await interval();
  expect(parkedCard(el)).toMatchObject({ status: "pending", buttons: [] });
  expect(server.loads()).toBe(1);

  el.newChat();
  await el.switchThread(PARKED);
  await settle();
  expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
});

const WATCHING = FOLLOWING.filter(({ attrs }) => attrs["data-thread-status"] !== undefined);

describe.each(WATCHING)("a waiting thread whose list fails once, under $by", (way) => {
  it("draws the approval of a list that came before the messages did, with no other list", async () => {
    const server = new ParkedThreadServer();
    server.loadDelay = 7000;
    const el = await mounted(way.attrs, server);
    server.listDown = true;
    const opening = el.switchThread(PARKED);
    await settle();
    server.listDown = false;
    await way.check(server);
    expect(parkedCard(el).text).toBe("(no card)");

    await vi.advanceTimersByTimeAsync(20_000);
    await opening;
    await settle();
    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
  });
});

const WITHOUT_RUN_ROUTES = WATCHING.filter(({ attrs }) => attrs["data-detach-runs"] === undefined);

const queuedChips = (el: AgUiChat) =>
  [...(el.shadowRoot?.querySelectorAll(".queued-chip") ?? [])].map((chip) => chip.textContent);

describe.each(WITHOUT_RUN_ROUTES)("a message typed while such a thread loads, under $by", (way) => {
  /** The parked thread still loading, slowly, once a list came after its approvals had failed. */
  async function loading(): Promise<{ el: AgUiChat; server: ParkedThreadServer }> {
    const server = new ParkedThreadServer();
    server.loadDelay = 7000;
    const el = await mounted(way.attrs, server);
    server.listDown = true;
    void el.switchThread(PARKED);
    await settle();
    server.listDown = false;
    await way.check(server);
    return { el, server };
  }

  it("stays in the row beside the approval, and goes out after it is answered", async () => {
    const { el, server } = await loading();
    send(el, "And the next one");
    await vi.advanceTimersByTimeAsync(20_000);
    await settle();
    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
    expect(queuedChips(el)).toEqual(["And the next one"]);
    expect(server.starts()).toHaveLength(0);

    [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".approval-btn") ?? [])]
      .find((button) => button.textContent === "Approve")
      ?.click();
    await vi.advanceTimersByTimeAsync(20_000);
    await settle();
    expect(queuedChips(el)).toEqual([]);
    expect(server.starts()[0]?.["resume"]).toBeDefined();
    expect(server.starts().at(-1)?.["messages"]).toContainEqual(
      expect.objectContaining({ role: "user", content: "And the next one" }),
    );
  });

  it("goes out once the thread cannot be loaded again, however slowly that fails", async () => {
    const { el, server } = await loading();
    send(el, "And the next one");
    // Past the first load, and into the one that follows it.
    await vi.advanceTimersByTimeAsync(8000);
    server.loadDown = true;
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();

    expect(server.loads()).toBe(2);
    expect(queuedChips(el)).toEqual([]);
    expect(server.starts()).toHaveLength(1);
  });

  it("waits in the row when the thread could not be loaded at all", async () => {
    const { el, server } = await loading();
    server.loadDown = true;
    send(el, "And the next one");
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();

    expect(queuedChips(el)).toEqual(["And the next one"]);
    expect(server.starts()).toHaveLength(0);
  });

  it("is shown in the row when it is typed after a host's own message was stopped", async () => {
    const { el } = await loading();
    void el.sendMessage("From the page");
    await settle();
    void el.stop();
    await vi.advanceTimersByTimeAsync(20_000);
    send(el, "And the next one");
    await settle();

    expect(queuedChips(el)).toEqual(["And the next one"]);
  });
});

describe.each(WATCHING.filter(({ attrs }) => attrs["data-detach-runs"] !== undefined))(
  "a waiting thread whose run log fails at the next check, under $by",
  (way) => {
    it("draws the approval from the list, with no other list", async () => {
      const { el, server } = await opened(way.attrs, true);
      server.log = "down";
      await way.check(server);

      expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
    });
  },
);
