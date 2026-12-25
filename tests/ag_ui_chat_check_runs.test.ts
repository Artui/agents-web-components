/** How often the chat checks for runs (`data-poll-interval`), and a check the page asks for (`checkRuns()`). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, THREADS_CHANGE_EVENT } from "../src/constants.js";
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
  vi.restoreAllMocks();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function build(attrs: Record<string, string>): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return el;
}

/** A chat showing the thread, whose first run is over. */
async function opened(
  attrs: Record<string, string>,
): Promise<{ el: AgUiChat; server: ParkedThreadServer }> {
  const server = new ParkedThreadServer();
  server.end();
  server.log = { runId: "r1", status: "idle" };
  server.messages = [{ id: "u-r1", role: "user", content: "First question" }];
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = build(attrs);
  document.body.appendChild(el);
  await settle();
  await el.switchThread(PARKED);
  await settle();
  return { el, server };
}

/** A later run the server started and ended by itself. */
function endLater(server: ParkedThreadServer): void {
  server.log = { runId: "r2", status: "idle" };
  server.messages = [
    ...server.messages,
    { id: "m-r2", role: "assistant", content: "The report is in" },
  ];
}

function probes(server: ParkedThreadServer): number {
  return server.calls.filter(({ url }) => url.includes("/events/")).length;
}

function transcript(el: AgUiChat): string {
  return el.shadowRoot?.querySelector(".messages")?.textContent ?? "";
}

const DETACHED = { "data-detach-runs": "" };

describe("checkRuns()", () => {
  it("draws a run that ended, with no timer and no watch, and says it asked", async () => {
    const { el, server } = await opened(DETACHED);
    endLater(server);
    expect(await el.checkRuns()).toBe(true);
    await settle();

    expect(transcript(el)).toContain("The report is in");
    expect(server.loads()).toBe(2);
    const calls = server.calls.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(server.calls.length).toBe(calls);
  });

  it("offers the approval a run waits on", async () => {
    const { el, server } = await opened(DETACHED);
    const parked = new ParkedThreadServer();
    server.log = parked.log;
    server.row = parked.row;
    server.messages = parked.messages;
    await el.checkRuns();
    await settle();

    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
  });

  it("draws an approval that a failed request left unknown", async () => {
    const server = new ParkedThreadServer();
    server.listDown = true;
    vi.stubGlobal("fetch", vi.fn(server.handle));
    const el = build(DETACHED);
    document.body.appendChild(el);
    await settle();
    await el.switchThread(PARKED);
    await settle();
    expect(parkedCard(el)).toMatchObject({ status: "pending", buttons: [] });

    server.listDown = false;
    expect(await el.checkRuns()).toBe(true);
    await settle();
    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);

    const loaded = server.loads();
    await el.checkRuns();
    await settle();
    expect(server.loads()).toBe(loaded);
  });

  it("makes one request for two calls, and another for a call after they are answered", async () => {
    const { el, server } = await opened(DETACHED);
    const asked = probes(server);
    server.logDelay = 100;
    const first = el.checkRuns();
    await vi.advanceTimersByTimeAsync(50);
    const second = el.checkRuns();
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(probes(server)).toBe(asked + 1);

    await el.checkRuns();
    expect(probes(server)).toBe(asked + 2);
  });

  it("sends nothing while the chat is busy, and says so", async () => {
    const { el, server } = await opened(DETACHED);
    const asked = probes(server);
    const sending = el.sendMessage("Next");
    expect(await el.checkRuns()).toBe(false);
    await sending;
    await settle();

    expect(probes(server)).toBe(asked);
    expect(await el.checkRuns()).toBe(true);
  });

  it("sends nothing for a chat that is not on the page, and nothing is joined there", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await build({}).checkRuns()).toBe(false);
    expect(warn).not.toHaveBeenCalled();

    const { el, server } = await opened(DETACHED);
    endLater(server);
    server.logDelay = 50;
    const loaded = server.loads();
    const check = el.checkRuns();
    el.remove();
    await check;
    await settle();
    expect(server.loads()).toBe(loaded);

    const asked = probes(server);
    expect(await el.checkRuns()).toBe(false);
    expect(probes(server)).toBe(asked);
  });

  it("sends nothing for a thread nothing was sent in", async () => {
    const server = new ParkedThreadServer();
    vi.stubGlobal("fetch", vi.fn(server.handle));
    const el = build(DETACHED);
    document.body.appendChild(el);
    await settle();
    const calls = server.calls.length;

    expect(await el.checkRuns()).toBe(false);
    expect(server.calls.length).toBe(calls);
  });

  it.each([
    ["data-detach-runs", { "data-thread-status": "poll" }],
    ["data-threads-url", { "data-detach-runs": "" }],
  ])("sends nothing without %s, and warns once, naming it", async (missing, attrs) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const server = new ParkedThreadServer();
    server.end();
    vi.stubGlobal("fetch", vi.fn(server.handle));
    const el = build(attrs);
    el.removeAttribute(missing);
    document.body.appendChild(el);
    await el.switchThread(PARKED);
    await settle();
    const calls = server.calls.length;

    expect(await el.checkRuns()).toBe(false);
    expect(await el.checkRuns()).toBe(false);
    expect(server.calls.length).toBe(calls);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[0])).toMatch(new RegExp(`checkRuns.*${missing}`));
  });

  it("asks the run log alone under data-thread-status, whose next list draws nothing twice", async () => {
    const { el, server } = await opened({ ...DETACHED, "data-thread-status": "stream" });
    const changed = vi.fn();
    el.addEventListener(THREADS_CHANGE_EVENT, changed);
    const calls = server.calls.length;
    await el.checkRuns();
    await settle();
    expect(server.calls.slice(calls).map(({ url }) => url)).toEqual([
      `${THREADS}${PARKED}/events/?after=0&limit=1`,
    ]);

    endLater(server);
    await el.checkRuns();
    await settle();
    expect(transcript(el)).toContain("The report is in");
    expect(changed).not.toHaveBeenCalled();

    const loaded = server.loads();
    server.pushList();
    await settle();
    expect(changed).toHaveBeenCalledOnce();
    expect(server.loads()).toBe(loaded);
  });
});

describe("data-poll-interval", () => {
  it("sets how often the run log and the thread list are polled", async () => {
    const { server } = await opened({
      ...DETACHED,
      "data-poll-runs": "",
      "data-thread-status": "poll",
      "data-poll-interval": "30",
    });
    const asked = probes(server);
    const listed = server.listings();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(probes(server)).toBe(asked);
    expect(server.listings()).toBe(listed);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(probes(server)).toBe(asked + 1);
    expect(server.listings()).toBe(listed + 1);
  });

  it("applies to the waits already running when it changes, and restarts no watch", async () => {
    const { el, server } = await opened({
      ...DETACHED,
      "data-poll-runs": "",
      "data-thread-status": "poll",
      "data-poll-interval": "600",
    });
    const changed = vi.fn();
    el.addEventListener(THREADS_CHANGE_EVENT, changed);
    const asked = probes(server);
    const listed = server.listings();
    el.setAttribute("data-poll-interval", "10");
    await settle();
    expect([probes(server), server.listings()]).toEqual([asked, listed]);

    await vi.advanceTimersByTimeAsync(10_000);
    expect([probes(server), server.listings()]).toEqual([asked + 1, listed + 1]);
    expect(changed).not.toHaveBeenCalled();
  });

  it("leaves the wait before a stream reconnects at five seconds", async () => {
    let streams = 0;
    const server = new ParkedThreadServer();
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (new Headers(init?.headers).get("accept") !== "text/event-stream") {
        return server.handle(url, init);
      }
      streams += 1;
      return new Response("", { headers: { "Content-Type": "text/event-stream" } });
    });
    document.body.appendChild(
      build({ "data-thread-status": "stream", "data-poll-interval": "600" }),
    );
    await settle();
    expect(streams).toBe(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(streams).toBe(2);
  });

  it.each(["0", "0.2", "5000", "soon"])("keeps five seconds for %s, and says so", async (value) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { el, server } = await opened({
      ...DETACHED,
      "data-poll-runs": "",
      "data-poll-interval": value,
    });
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0]?.[0])).toContain(`data-poll-interval="${value}"`);
    const asked = probes(server);
    await vi.advanceTimersByTimeAsync(5000);
    expect(probes(server)).toBe(asked + 1);

    el.setAttribute("data-poll-interval", "20");
    el.removeAttribute("data-poll-interval");
    expect(error).toHaveBeenCalledOnce();
  });

  it("starts no poll of its own", async () => {
    const { server } = await opened({ ...DETACHED, "data-poll-interval": "1" });
    const calls = server.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(server.calls.length).toBe(calls);
  });

  it("does not ask again while a slow answer to the last poll is awaited", async () => {
    const { server } = await opened({
      ...DETACHED,
      "data-poll-runs": "",
      "data-poll-interval": "1",
    });
    server.logDelay = 4500;
    const asked = probes(server);
    await vi.advanceTimersByTimeAsync(5000);
    expect(probes(server)).toBe(asked + 1);
    server.logDelay = 0;
    await vi.advanceTimersByTimeAsync(1500);
    expect(probes(server)).toBeLessThanOrEqual(asked + 3);
  });
});
