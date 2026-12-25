/** An offered approval answered elsewhere: with no run routes, and a run that goes on. */

import type { Interrupt, Message } from "@ag-ui/client";
import { describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ThreadMeta } from "../src/core/conversation_store.js";
import type { MissedCallsDetail } from "../src/core/events/missed_calls_detail.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import resumed from "./fixtures/resumed_run.json";
import { missed, names, type Standing, stand } from "./helpers/detached_approvals.js";
import { mount, settle, shadow, transcriptText, useDetachedChat } from "./helpers/detached_chat.js";
import { finishedRun, json, live, type Server, sse, THREADS } from "./helpers/detached_server.js";
import {
  approveButton,
  check,
  count,
  finishes,
  listRow,
  loads,
} from "./helpers/detached_threads.js";

useDetachedChat();

describe("a host's own store under a chat that offers an approval, with no run routes", () => {
  const OFFERED = "int-call-2";

  /** The chat's own run asks; then a list says `status`, and the store says what it waits on. */
  async function listed(
    status: "waiting" | "idle",
    waitingInterrupts?: () => Promise<Interrupt[]>,
  ): Promise<AgUiChat> {
    let listen: ((threads: readonly ThreadMeta[]) => void) | undefined;
    let stored: Message[] = [];
    const { el, server } = mount(
      { "data-thread-status": "stream" },
      {
        threadId: () => "t4",
        loadMessages: () => Promise.resolve(stored),
        saveMessages: (_, messages) => {
          stored = [...messages];
        },
        loadCheckpoint: () => null,
        saveCheckpoint: () => {},
        clear: () => {},
        listThreads: () => Promise.resolve([]),
        setActiveThread: () => {},
        renameThread: () => {},
        watchThreads: (listener) => {
          listen = listener;
          return () => {};
        },
        ...(waitingInterrupts === undefined ? {} : { waitingInterrupts }),
      },
    );
    await settle();
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    expect(approveButton(el)).not.toBeNull();
    listen?.([{ threadId: "t4", title: "", preview: "", updatedAt: 5, status }]);
    await settle();
    return el;
  }

  const waitsOn = (id: string) => () =>
    Promise.resolve([{ id, reason: "tool_call", toolCallId: "call-9" } as Interrupt]);

  it.each<[string, (() => Promise<Interrupt[]>) | undefined]>([
    ["cannot say on what", undefined],
    ["names nothing", () => Promise.resolve([])],
    ["fails to say", () => Promise.reject(new Error("offline"))],
    ["names this approval", waitsOn(OFFERED)],
  ])("keeps the approval when the thread still waits and the store %s", async (_, waiting) => {
    const el = await listed("waiting", waiting);

    expect(approveButton(el)).not.toBeNull();
    expect(el.running).toBe(true);
  });

  it("takes the approval away when the thread waits on another", async () => {
    const el = await listed("waiting", waitsOn("int-other"));

    expect(shadow(el).querySelector('.approval[data-tool-name="delete_invoice"]')).toBeNull();
  });

  it("takes the approval away when the thread is over and the store cannot say", async () => {
    const el = await listed("idle");

    expect(approveButton(el)).toBeNull();
  });
});

describe("a run that waits for an approval, with a thread watch and no run routes", () => {
  async function opened(at: Standing): Promise<{
    el: AgUiChat;
    server: Server;
    ends: RunFinishedDetail[];
    calls: MissedCallsDetail[];
  }> {
    const { el, server } = mount({ "data-thread-status": "stream" });
    const ends = finishes(el);
    const calls = missed(el);
    stand(server, at);
    await el.switchThread("t4");
    await settle();
    return { el, server, ends, calls };
  }

  async function list(server: Server, etag: string): Promise<void> {
    listRow(server, server.listing[0], etag);
    await settle();
  }

  it("leaves once a list says it is over, and its calls are listed once", async () => {
    const { el, server, ends, calls } = await opened(resumed.parked);
    await list(server, "e1");
    expect(approveButton(el)).not.toBeNull();
    stand(server, resumed.after);
    await list(server, "e2");
    await list(server, "e3");

    expect(approveButton(el)).toBeNull();
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
    expect(server.to("events/")).toEqual([]);
  });

  it("leaves once a list says it goes on, and is drawn when one says it is over", async () => {
    const { el, server, ends, calls } = await opened(resumed.parked);
    await list(server, "e1");
    stand(server, resumed.running);
    await list(server, "e2");
    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(false);
    expect(ends).toEqual([]);
    stand(server, resumed.after);
    await list(server, "e3");
    await list(server, "e4");

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("asks for the thread once while its load is out, whatever lists come meanwhile", async () => {
    const { el, server, ends } = await opened(resumed.parked);
    await list(server, "e1");
    stand(server, resumed.after);
    const load = server.holdLoad("t4");
    const before = loads(server);
    await list(server, "e2");
    await list(server, "e3");
    expect(loads(server)).toBe(before + 1);
    load();
    await settle();

    expect(approveButton(el)).toBeNull();
    expect(ends).toHaveLength(1);
  });

  it("goes by the answer given here while the lists that came before it are looked into", async () => {
    const { el, server, ends, calls } = await opened(resumed.parked);
    await list(server, "e1");
    stand(server, resumed.after);
    const answer = server.handle;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === THREADS) {
        await held;
      }
      return answer(url, init);
    });
    await list(server, "e2");
    await list(server, "e3");
    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(el)?.click();
    await settle();
    release();
    await settle();

    expect(count(el, "the receipt is sent.")).toBe(1);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("is told of after a Stop, when the redraw before it could not say what the run waits on", async () => {
    const { el, server, ends, calls } = await opened(resumed.parked);
    await list(server, "e1");
    stand(server, resumed.after);
    const answer = server.handle;
    let asked = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      asked += url === THREADS ? 1 : 0;
      return url === THREADS && asked === 2 ? json(503, {}) : answer(url, init);
    });
    await list(server, "e2");
    expect(approveButton(el)).not.toBeNull();
    void el.stop();
    await settle();
    await list(server, "e3");

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends.map(({ outcome }) => outcome)).toEqual(["stopped"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice", "send_receipt"]);
  });

  it("stays while a list may still name the chat's own run before it waited", async () => {
    const { el, server } = await opened(resumed.before);
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    const asked = (): number => server.calls.filter(({ url }) => url === THREADS).length;
    stand(server, { ...resumed.parked, row: resumed.running.row });
    const before = asked();
    await list(server, "e1");
    expect(asked()).toBe(before);
    stand(server, resumed.parked);
    await list(server, "e2");
    expect(approveButton(el)).not.toBeNull();

    stand(server, resumed.running);
    await list(server, "e3");
    expect(approveButton(el)).toBeNull();
  });
});

describe("a run that goes on elsewhere, once this chat was asked for an approval", () => {
  function denyButton(el: AgUiChat): HTMLButtonElement | null {
    return shadow(el).querySelector<HTMLButtonElement>(
      '[data-tool-name="delete_invoice"] .approval-btn--deny:not([disabled])',
    );
  }

  /** The chat's own turn, which asks for the approval. */
  async function asks(el: AgUiChat, server: Server, run = resumed.parkedRun): Promise<void> {
    server.starts.push(() => sse(run));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    expect(denyButton(el)).not.toBeNull();
  }

  /** The same asked again: another run, and calls of its own. */
  async function asksAgain(el: AgUiChat, server: Server): Promise<void> {
    await asks(el, server, resumed.parkedRun.replaceAll("call-", "again-").replaceAll("r7", "r5"));
  }

  /** The approval of a run the chat finds waiting. */
  async function finds(el: AgUiChat, server: Server): Promise<void> {
    stand(server, resumed.parked);
    await check();
    expect(denyButton(el)).not.toBeNull();
  }

  async function denies(el: AgUiChat, server: Server): Promise<void> {
    server.starts.push(() => sse(finishedRun("r8", "Left as it is.", "t4")));
    denyButton(el)?.click();
    await settle();
    expect(el.running).toBe(false);
  }

  /** The chat's own turn, stopped while it streams. */
  async function stops(el: AgUiChat, server: Server): Promise<void> {
    server.starts.push(
      (init) =>
        live(init, finishedRun("r5", "Well", "t4").split("data: ", 2).join("data: ")).response,
    );
    void el.sendMessage("Say more");
    await settle();
    await el.stop();
    await settle();
  }

  /** Whether the chat follows a run that a check finds going. */
  async function follows(el: AgUiChat, server: Server, runId = "r9"): Promise<boolean> {
    stand(server, resumed.running);
    server.pages.set("t4", { ...resumed.running.page.body, run_id: runId });
    server.replays.push((init) => live(init, replayUpTo(9)).response);
    await check();
    return el.running && approveButton(el) === null;
  }

  function replayUpTo(id: number): string {
    return resumed.resumedReplay.slice(0, resumed.resumedReplay.indexOf(`id: ${id}\n`));
  }

  it.each<[string, ((el: AgUiChat, server: Server) => Promise<void>)[]]>([
    ["was declined", [asks, denies]],
    ["was declined, a turn before one that was stopped", [asks, denies, stops]],
    ["was declined, a turn after one that was stopped", [stops, asks, denies]],
    [
      "was left by a Stop, and its run is drawn to its end",
      [
        asks,
        async (el, server) => {
          await el.stop();
          stand(server, resumed.after);
          await check();
          expect(transcriptText(el)).toContain("the receipt is sent.");
        },
      ],
    ],
    ["is on offer, a turn after one that a Stop left", [finds, async (el) => el.stop(), asksAgain]],
  ])("is followed when the approval %s", async (_, steps) => {
    const { el, server } = mount();
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    for (const step of steps) {
      await step(el, server);
    }

    expect(await follows(el, server)).toBe(true);
  });

  it("is drawn to its end when the approval was asked for by a run resumed here", async () => {
    const { el, server } = mount({ "data-detach-runs": "", "data-runs-url": "/agent/runs/" });
    const ends = finishes(el);
    const calls = missed(el);
    const answer = server.handle;
    const row = { run_id: "r6", thread_id: "t4", started_at: "2026-01-01T00:00:00+00:00" };
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/agent/resume/r6/") {
        return sse(resumed.parkedRun);
      }
      return url.startsWith("/agent/runs/")
        ? json(200, { runs: [{ ...row, parent_run_id: null, continuable: true }] })
        : answer(url, init);
    });
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    el.openCheckpoints();
    await settle();
    const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
    input.value = "Please delete invoice 7";
    shadow(el).querySelector<HTMLButtonElement>(".checkpoint-resume")?.click();
    await settle();
    stand(server, resumed.parked);
    await check();
    expect(approveButton(el)).not.toBeNull();
    stand(server, resumed.after);
    await check();

    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(false);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("writes nothing over what a host's store holds of it", async () => {
    let stored = resumed.parked.detail.body.messages as unknown as Message[];
    let waiting = resumed.parked.row.interrupts as unknown as Interrupt[];
    const saveMessages = vi.fn();
    const { el, server } = mount(undefined, {
      threadId: () => "t4",
      loadMessages: () => Promise.resolve(stored),
      waitingInterrupts: () => Promise.resolve(waiting),
      saveMessages,
      loadCheckpoint: () => null,
      saveCheckpoint: () => {},
      clear: () => {},
      listThreads: () => Promise.resolve([]),
      setActiveThread: () => {},
      renameThread: () => {},
    });
    stand(server, resumed.parked);
    await el.reload();
    await settle();
    expect(approveButton(el)).not.toBeNull();
    saveMessages.mockClear();
    stand(server, resumed.after);
    stored = resumed.after.detail.body.messages as unknown as Message[];
    waiting = [];
    await check();

    expect(approveButton(el)).toBeNull();
    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(saveMessages).not.toHaveBeenCalled();
  });
});
