/** A run the server starts on the thread on screen, found by the thread watch or a poll. */

import { HttpAgent, type Message } from "@ag-ui/client";
import { describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import recorded from "./fixtures/detached_runs.json";
import listedRows from "./fixtures/thread_status.json";
import {
  composerSend,
  mount,
  replays,
  settle,
  shadow,
  startLiveRun,
  transcriptText,
  useDetachedChat,
} from "./helpers/detached_chat.js";
import {
  finishedRun,
  type Live,
  live,
  replayHalves,
  type Server,
  sse,
  THREADS,
} from "./helpers/detached_server.js";
import {
  answers,
  approveButton,
  count,
  endServerRun,
  idleRow,
  listRow,
  loads,
  parkOnApproval,
  poll,
  SERVER_RUN_PAGE,
  screen,
} from "./helpers/detached_threads.js";

useDetachedChat();

/** A thread list frame naming `threadId` running, as the recorded row while a run works. */
function listRunning(server: Server, threadId: string, etag: string): void {
  const row = { ...listedRows.rowWhileRunning, thread_id: threadId };
  server.threadList?.push(`id: "${etag}"\ndata: ${JSON.stringify({ threads: [row] })}\n\n`);
}

/** Open `t4` idle on its first turn, then have the server start the run a report woke on it. */
async function openThenWake(el: AgUiChat, server: Server): Promise<void> {
  server.stored.set("t4", [
    { id: "u-r6", role: "user", content: "First question" },
    { id: "id-3", role: "assistant", content: "partial answer and the rest" },
  ]);
  await el.switchThread("t4");
  await settle();
  server.running.add("t4");
  server.pages.set("t4", SERVER_RUN_PAGE);
  server.replays.push(() => sse(recorded.secondTurnReplay));
}

describe("a run the server starts on the thread on screen, under data-thread-status", () => {
  it("is joined when the watch lists the thread running, and drawn to its end", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    listRunning(server, "t4", "e1");
    await settle();

    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t4/events/?after=0"]);
    expect(answers(el)).toBe(2);
    expect(el.running).toBe(false);
  });

  it("is not joined while the chat drives its own run, nor once that run ended and still lists running", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await el.switchThread("t1");
    const stream = await startLiveRun(el, server);
    const asked = server.to("events/").length;
    listRunning(server, "t1", "e1");
    await settle();
    expect(server.to("events/").length).toBe(asked);

    stream.push(replayHalves()[1]);
    stream.end();
    await settle();
    expect(el.running).toBe(false);
    listRunning(server, "t1", "e2");
    await settle();

    expect(server.to("events/").length).toBe(asked + 2);
    expect(replays(server)).toEqual([]);
    expect(el.running).toBe(false);
  });

  it("sends a turn typed during the joined run once that run has ended", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    const full = recorded.secondTurnReplay;
    const cut = full.lastIndexOf("\n\n", full.indexOf("RUN_FINISHED")) + 2;
    let replay: Live | undefined;
    server.replays.splice(0, 1, (init) => {
      replay = live(init, full.slice(0, cut));
      return replay.response;
    });
    listRunning(server, "t4", "e1");
    await settle();
    expect(el.running).toBe(true);
    const input = shadow(el).querySelector<HTMLTextAreaElement>(".input");
    if (input === null) {
      throw new Error("no composer");
    }
    input.value = "And another";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    server.starts.push(() => sse(finishedRun("r8", "the next answer")));
    server.running.delete("t4");
    replay?.push(full.slice(cut));
    replay?.end();
    await settle();

    expect(server.starts_().length).toBe(1);
    expect(transcriptText(el)).toContain("the next answer");
  });

  it("is joined once, not again when a later list still says running", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    listRunning(server, "t4", "e1");
    await settle();
    listRunning(server, "t4", "e2");
    await settle();

    expect(replays(server).length).toBe(1);
  });

  it("is not joined once the person moved on while the server was asked", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    let answer!: () => void;
    server.probeHold = new Promise((resolve) => {
      answer = resolve;
    });
    listRunning(server, "t4", "e1");
    await settle();
    el.newChat();
    answer();
    await settle();

    expect(replays(server)).toEqual([]);
    expect(el.running).toBe(false);
  });

  it("is joined when a run of the server's own follows the chat's run that ended", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await el.switchThread("t4");
    server.running.add("t4");
    server.pages.set("t4", { ...SERVER_RUN_PAGE, run_id: "r1" });
    server.starts.push(() => sse(finishedRun("r1", "partial answer and the rest", "t4")));
    await el.sendMessage("First question");
    await settle();
    expect(el.running).toBe(false);
    expect(answers(el)).toBe(1);
    server.pages.set("t4", SERVER_RUN_PAGE);
    server.replays.push(() => sse(recorded.secondTurnReplay));
    listRunning(server, "t4", "e1");
    await settle();

    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t4/events/?after=0"]);
    expect(answers(el)).toBe(2);
    expect(el.running).toBe(false);
  });

  it("is joined once the chat is idle, when the watch listed it running while the chat was busy", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await el.switchThread("t4");
    await settle();
    const finished = finishedRun("r1", "partial answer and the rest", "t4");
    const cut = finished.indexOf('data: {"type":"RUN_FINISHED');
    let stream: Live | undefined;
    server.starts.push((init) => {
      server.running.add("t4");
      stream = live(init, finished.slice(0, cut));
      return stream.response;
    });
    void el.sendMessage("First question");
    await settle();
    expect(el.running).toBe(true);
    server.pages.set("t4", SERVER_RUN_PAGE);
    server.replays.push(() => sse(recorded.secondTurnReplay));
    listRunning(server, "t4", "e1");
    await settle();
    expect(replays(server)).toEqual([]);
    stream?.push(finished.slice(cut));
    stream?.end();
    await settle();

    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t4/events/?after=0"]);
    expect(el.running).toBe(false);
  });

  it("is joined when the server's run is already going by the time the chat's own has ended", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await el.switchThread("t4");
    server.running.add("t4");
    server.pages.set("t4", SERVER_RUN_PAGE);
    server.starts.push(() => sse(finishedRun("r1", "partial answer and the rest", "t4")));
    await el.sendMessage("First question");
    await settle();
    expect(el.running).toBe(false);
    server.replays.push(() => sse(recorded.secondTurnReplay));
    listRunning(server, "t4", "e1");
    await settle();

    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t4/events/?after=0"]);
    expect(answers(el)).toBe(2);
  });

  it("is restored when the watch lists the thread waiting, offering the approval it parked on", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    const row = parkOnApproval(server);
    listRow(server, row, "e1");
    await settle();

    expect(approveButton(el)).toBeInstanceOf(HTMLButtonElement);
    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(replays(server)).toEqual([]);
    expect(el.running).toBe(true);
  });

  it("is not restored again when a later list still says waiting, nor once the person stopped the offer", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    const row = parkOnApproval(server);
    listRow(server, row, "e1");
    await settle();
    const loads = (): number => server.calls.filter((call) => call.url === `${THREADS}t4/`).length;
    const loaded = loads();
    shadow(el)
      .querySelector(".input")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();
    expect(el.running).toBe(false);
    listRow(server, row, "e2");
    await settle();

    expect(loads()).toBe(loaded);
  });

  it("keeps what the person sent within one ArrowUp when it restores a parked thread", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await el.switchThread("t4");
    server.starts.push(() => sse(finishedRun("r1", "partial answer and the rest", "t4")));
    composerSend(el, "First question");
    await settle();
    const row = parkOnApproval(server);
    listRow(server, row, "e1");
    await settle();
    expect(approveButton(el)).toBeInstanceOf(HTMLButtonElement);
    const input = shadow(el).querySelector<HTMLTextAreaElement>(".input");
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));

    expect(input?.value).toBe("First question");
  });

  it("is not joined when the person sent while the server was asked", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    let answer!: () => void;
    server.probeHold = new Promise((resolve) => {
      answer = resolve;
    });
    listRunning(server, "t4", "e1");
    await settle();
    let stream: Live | undefined;
    server.starts.push((init) => {
      stream = live(
        init,
        finishedRun("r8", "the next answer", "t4").split('data: {"type":"RUN_FINISHED')[0] ?? "",
      );
      return stream.response;
    });
    composerSend(el, "And another");
    await settle();
    answer();
    await settle();

    expect(el.running).toBe(true);
    expect(server.starts_().length).toBe(1);
    expect(replays(server)).toEqual([]);
    stream?.end();
  });

  it("is not looked for when another thread lists running, and is drawn if over by the time it is", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    await openThenWake(el, server);
    listRunning(server, "t9", "e1");
    await settle();
    expect(server.to("events/").length).toBe(1);

    endServerRun(server);
    listRunning(server, "t4", "e2");
    await settle();

    expect(replays(server)).toEqual([]);
    expect(transcriptText(el)).toContain("The report is in");
  });

  it("is not looked for without data-detach-runs", async () => {
    const { el, server } = mount({ "data-thread-status": "stream" });
    await openThenWake(el, server);
    listRunning(server, "t4", "e1");
    await settle();

    expect(server.to("events/")).toEqual([]);
  });

  it("is not joined by an agent that cannot connect", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    el.agentFactory = (options) =>
      new HttpAgent({
        url: options.endpoint,
        threadId: "t4",
        fetch: (url, init) => fetch(url, init),
      });
    await openThenWake(el, server);
    listRunning(server, "t4", "e1");
    await settle();

    expect(replays(server)).toEqual([]);
    expect(el.running).toBe(false);
  });
});

describe("a host's own store under a chat that follows", () => {
  it.each([
    ["answers null", (): Promise<null> => Promise.resolve(null)],
    ["rejects", (): Promise<null> => Promise.reject(new Error("offline"))],
  ])("keeps the transcript when its load %s, and draws at a later check", async (_, nothing) => {
    let refuse = false;
    let stored: Message[] = [];
    const { el, server } = mount(
      { "data-detach-runs": "", "data-poll-runs": "" },
      {
        threadId: () => "t4",
        loadMessages: () => (refuse ? nothing() : Promise.resolve(stored)),
        saveMessages: () => {},
        loadCheckpoint: () => null,
        saveCheckpoint: () => {},
        clear: () => {},
        listThreads: () => Promise.resolve([]),
        setActiveThread: () => {},
        renameThread: () => {},
      },
    );
    endServerRun(server, "r6", "the first answer");
    stored = server.stored.get("t4") as Message[];
    await el.reload();
    await settle();
    expect(transcriptText(el)).toContain("the first answer");
    const before = screen(el);
    endServerRun(server);
    stored = server.stored.get("t4") as Message[];
    refuse = true;
    await poll();

    expect(screen(el)).toBe(before);

    refuse = false;
    await poll();
    expect(count(el, "The report is in")).toBe(1);
  });
});

describe("a thread the server renamed", () => {
  it("is not restored, though its row moved", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-thread-status": "stream" });
    endServerRun(server, "r6", "the first answer");
    await el.switchThread("t4");
    await settle();
    listRow(server, idleRow(1), "e1");
    await settle();
    listRow(server, { ...idleRow(2), title: "Renamed" }, "e2");
    await settle();

    expect(loads(server)).toBe(1);
  });
});

describe("a chat that does not follow", () => {
  it("asks nothing more of a thread once it is open, with data-detach-runs alone", async () => {
    const { el, server } = mount();
    endServerRun(server, "r6", "the first answer");
    await el.switchThread("t4");
    await settle();
    const asked = server.calls.length;
    endServerRun(server);
    await vi.advanceTimersByTimeAsync(20000);
    await settle();

    expect(server.calls.length).toBe(asked);
    expect(transcriptText(el)).not.toContain("The report is in");
  });
});

describe("data-poll-runs", () => {
  it("joins a run the server started on the thread on screen, with no thread watch", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-poll-runs": "" });
    await openThenWake(el, server);
    await vi.advanceTimersByTimeAsync(5000);
    await settle();

    expect(server.threadList).toBeNull();
    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t4/events/?after=0"]);
    expect(answers(el)).toBe(2);
  });

  it("is not joined while the chat drives its own run, nor once that run ended and still runs", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-poll-runs": "" });
    await el.switchThread("t1");
    const stream = await startLiveRun(el, server);
    const driving = server.to("events/").length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.to("events/").length).toBe(driving);

    stream.push(replayHalves()[1]);
    stream.end();
    await settle();
    expect(el.running).toBe(false);
    const asked = server.to("events/").length;
    await vi.advanceTimersByTimeAsync(5000);
    await settle();

    expect(server.to("events/").length).toBe(asked + 1);
    expect(replays(server)).toEqual([]);
    expect(el.running).toBe(false);
  });

  it("does not restore again a thread it opened parked on what it cannot offer", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-poll-runs": "" });
    const question = listedRows.listed.body.threads.find((row) => row.thread_id === "t-question");
    server.listing = [{ ...question, thread_id: "t4" }];
    server.running.add("t4");
    server.pages.set("t4", { ...recorded.probeParked.body, thread_id: "t4", run_id: "r4" });
    server.stored.set("t4", [{ id: "u-r4", role: "user", content: "Please ask me" }]);
    await el.switchThread("t4");
    await settle();
    const loads = (): number => server.calls.filter((call) => call.url === `${THREADS}t4/`).length;
    const loaded = loads();
    await vi.advanceTimersByTimeAsync(5000);
    await settle();

    expect(server.to("events/").length).toBe(2);
    expect(loads()).toBe(loaded);
  });

  it("asks nothing of a thread nothing was sent in", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-poll-runs": "" });
    await settle();
    await vi.advanceTimersByTimeAsync(10000);
    await settle();

    expect(server.to("events/")).toEqual([]);
    expect(el.running).toBe(false);
  });

  it("stops when the attribute is removed or the element leaves the page", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-poll-runs": "" });
    await openThenWake(el, server);
    el.removeAttribute("data-poll-runs");
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.to("events/").length).toBe(1);

    el.setAttribute("data-poll-runs", "");
    el.remove();
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.to("events/").length).toBe(1);
  });
});
