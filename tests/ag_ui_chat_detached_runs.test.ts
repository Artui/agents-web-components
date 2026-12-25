/**
 * A run that outlives its connection (`data-detach-runs`, django-ag-ui 0.82.0+).
 *
 * Everything here runs the element's own agent, `createHttpAgent`'s, over a
 * stubbed `fetch` answering with the bodies `scripts/record_detached_fixture.py`
 * recorded from a real mount: the live stream a client left, the run log's
 * JSON page and SSE replay, the `409` a second start gets, and the cancel
 * route. Only the real client applies the enforcement and verification a
 * replay has to pass, which a fake agent would skip.
 */

import { HttpAgent, type Interrupt, type Message } from "@ag-ui/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ELEMENT_TAG,
  MISSED_CALLS_EVENT,
  RUN_FINISHED_EVENT,
  THREAD_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type {
  ClientConversationStore,
  SessionStorageStore,
  ThreadMeta,
} from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { DetachedHttpAgent } from "../src/core/detached_http_agent.js";
import type { MissedCallsDetail } from "../src/core/events/missed_calls_detail.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import type { ToolRun } from "../src/core/events/tool_run.js";
import type { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import recorded from "./fixtures/detached_runs.json";
import queued from "./fixtures/queued_start.json";
import resumed from "./fixtures/resumed_run.json";
import listedRows from "./fixtures/thread_status.json";
import { MentionsServer } from "./helpers/mentions_server.js";

const THREADS = "/agent/threads/";

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(async () => {
  // A chat still running ends here, and not in the next test's storage.
  document.body.innerHTML = "";
  await new Promise((resolve) => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface Call {
  readonly url: string;
  readonly method: string;
  readonly init: RequestInit | undefined;
}

/** A stream the test feeds frame by frame, erroring as a browser does when its request is aborted. */
interface Live {
  readonly response: Response;
  push(text: string): void;
  end(): void;
}

function live(init: RequestInit | undefined, head: string): Live {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      c.enqueue(encoder.encode(head));
    },
  });
  init?.signal?.addEventListener("abort", () => {
    try {
      controller.error(new DOMException("The operation was aborted.", "AbortError"));
    } catch {
      // Already closed.
    }
  });
  return {
    response: new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    push: (text) => controller.enqueue(encoder.encode(text)),
    end: () => controller.close(),
  };
}

function sse(body: string): Response {
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The recorded replay, cut after its streamed text so a test can hold the run open there. */
function replayHalves(): [string, string] {
  const full = recorded.replayFromStart;
  const cut = full.indexOf("TEXT_MESSAGE_END");
  const at = full.lastIndexOf("\n\n", cut) + 2;
  return [full.slice(0, at), full.slice(at)];
}

/** A fresh run the server streams to its end: a start, one answer, a finish. */
function finishedRun(runId: string, text: string, threadId = "t1"): string {
  return [
    { type: "RUN_STARTED", threadId, runId },
    { type: "TEXT_MESSAGE_START", messageId: `m-${runId}`, role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: `m-${runId}`, delta: text },
    { type: "TEXT_MESSAGE_END", messageId: `m-${runId}` },
    { type: "RUN_FINISHED", threadId, runId },
  ]
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");
}

/** The server: which threads have a run going, what each stores, and how the next requests are answered. */
class Server {
  readonly calls: Call[] = [];
  readonly running = new Set<string>();
  readonly stored = new Map<string, unknown[]>();
  readonly starts: ((init: RequestInit | undefined) => Response)[] = [];
  readonly replays: ((init: RequestInit | undefined) => Response)[] = [];
  /** How the next loads of a thread are answered, in place of what it stores. */
  readonly loadAnswers: (() => Response | Promise<Response>)[] = [];
  /** What the next probes are answered with, one each, before the thread's page. */
  readonly probeAnswers: (() => Response)[] = [];
  probeHold: Promise<void> | null = null;
  /** What the next probes wait for, one each, before {@link probeHold}. */
  readonly probeHolds: Promise<void>[] = [];
  cancelStatus = 202;
  /** A thread's probe page, where it is not the recorded `r1` one. */
  readonly pages = new Map<string, unknown>();
  /** The thread list's SSE stream, once a `data-thread-status="stream"` watch asked for it. */
  threadList: Live | null = null;
  /** The rows the thread list's JSON page answers with. */
  listing: unknown[] = [];

  handle = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    this.calls.push({ url, method: init?.method ?? "GET", init });
    if (url === "/agent/") {
      const next = this.starts.shift();
      if (next === undefined) {
        throw new Error("no start answer queued");
      }
      return next(init);
    }
    if (url === THREADS) {
      if (new Headers(init?.headers).get("accept") === "text/event-stream") {
        this.threadList = live(init, "");
        return this.threadList.response;
      }
      return json(200, { threads: this.listing });
    }
    const match = /^\/(?:agent|late)\/threads\/([^/]+)\/(events\/|cancel\/)?(\?.*)?$/.exec(url);
    if (match === null) {
      return json(404, {});
    }
    const [, thread = "", route, query = ""] = match;
    if (route === "cancel/") {
      return this.cancelStatus === 202
        ? json(202, recorded.cancelAccepted.body)
        : json(404, recorded.cancelGone.body);
    }
    if (route === "events/" && query.includes("limit=1")) {
      await (this.probeHolds.shift() ?? this.probeHold);
      const probed = this.probeAnswers.shift();
      if (probed !== undefined) {
        return probed();
      }
      if (!this.running.has(thread)) {
        return json(404, recorded.probeNeverRan.body);
      }
      return json(200, this.pages.get(thread) ?? recorded.probeRunning.body);
    }
    if (route === "events/") {
      const next = this.replays.shift();
      if (next === undefined) {
        throw new Error("no replay queued");
      }
      return next(init);
    }
    const answer = this.loadAnswers.shift();
    if (answer !== undefined) {
      return answer();
    }
    return json(200, { messages: this.stored.get(thread) ?? [] });
  };

  /** Hold the next load of a thread until the function returned is called, then answer `status`. */
  holdLoad(thread: string, status = 200): () => void {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.loadAnswers.push(async () => {
      await gate;
      return json(status, { messages: this.stored.get(thread) ?? [] });
    });
    return release;
  }

  /** Requests to `route` (`events/`, `cancel/`), in order. */
  to(route: string): Call[] {
    return this.calls.filter((call) => call.url.includes(`/${route}`));
  }

  /** The bodies the run endpoint was posted. */
  starts_(): Record<string, unknown>[] {
    return this.calls
      .filter((call) => call.url === "/agent/")
      .map((call) => JSON.parse(String(call.init?.body)) as Record<string, unknown>);
  }
}

function mount(
  attrs: Record<string, string> = { "data-detach-runs": "" },
  store?: ClientConversationStore,
): {
  el: AgUiChat;
  server: Server;
} {
  const server = new Server();
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  if (store !== undefined) {
    el.conversationStore = store;
    el.removeAttribute("data-threads-url");
  }
  document.body.appendChild(el);
  if (store !== undefined) {
    // Set once connected, so it names the run routes without wrapping the host's store.
    el.setAttribute("data-threads-url", THREADS);
  }
  return { el, server };
}

function shadow(el: AgUiChat): ShadowRoot {
  const root = el.shadowRoot;
  if (root === null) {
    throw new Error("expected a shadow root");
  }
  return root;
}

function transcriptText(el: AgUiChat): string {
  return shadow(el).querySelector(".messages")?.textContent ?? "";
}

/** Longer than the client waits for a joined run's claim to be let go before it asks again. */
async function releaseWait(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 400));
  await settle();
}

/** Long enough for the stubbed requests, the streams and the answer's frame-paced render. */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Start a run on `t1` that the server keeps going: the recorded stream up to where its client left. */
async function startLiveRun(
  el: AgUiChat,
  server: Server,
  text = "Tell me the rest",
): Promise<Live> {
  let stream: Live | undefined;
  server.starts.push((init) => {
    server.running.add("t1");
    stream = live(init, recorded.liveUntilDetach);
    return stream.response;
  });
  void el.sendMessage(text);
  await settle();
  if (stream === undefined) {
    throw new Error("the run never started");
  }
  return stream;
}

function startInit(server: Server, index = 0): RequestInit | undefined {
  return server.calls.filter((call) => call.url === "/agent/")[index]?.init;
}

function quietAgentErrors(): void {
  vi.spyOn(console, "error").mockImplementation(() => {});
}

/** The replays asked for, the probe aside. */
function replays(server: Server): Call[] {
  return server.to("events/").filter((call) => !call.url.includes("limit"));
}

function failedText(el: AgUiChat): string {
  return shadow(el).querySelector(".message--failed")?.textContent ?? "";
}

function composerSend(el: AgUiChat, text: string): void {
  const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
  if (input === null) {
    throw new Error("no composer");
  }
  input.value = text;
  shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
}

describe("a detached run", () => {
  it("is finished on screen when its thread is switched away from and back, with no cancel", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    await startLiveRun(el, server);

    await el.switchThread("t2");
    await settle();
    expect(startInit(server)?.signal?.aborted).toBe(true);
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.switchThread("t1");
    await settle();

    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(server.to("cancel/")).toEqual([]);
    expect(el.running).toBe(false);
  });

  it("asks to detach on every request round", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    el.registerTool({
      name: "pick_colour",
      description: "Let the person pick a colour.",
      parameters: { type: "object", properties: {} },
      handler: () => "blue",
    });
    server.starts.push(
      () => sse(recorded.toolRound),
      () => sse(recorded.answerRound.body as string),
    );
    await el.sendMessage("Pick a colour for me");
    await settle();

    const props = server.starts_().map((body) => body["forwardedProps"]);
    expect(props).toEqual([{ detach: true }, { detach: true }]);
    expect(transcriptText(el)).toContain("You picked it.");
  });

  it("joins the run when its thread is opened, running until the run finishes", async () => {
    const { el, server } = mount();
    await el.switchThread("t2");
    server.running.add("t1");
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    await el.switchThread("t1");
    await settle();

    expect(el.running).toBe(true);
    expect(el.hasAttribute("data-running")).toBe(true);
    const [joined] = server.to("events/").filter((call) => !call.url.includes("limit"));
    expect(new Headers(joined?.init?.headers).get("accept")).toBe("text/event-stream");
    expect(joined?.url).toBe("/agent/threads/t1/events/?after=0");
    server.running.delete("t1");
    replay?.push(rest);
    replay?.end();
    await settle();

    expect(el.running).toBe(false);
    expect(el.hasAttribute("data-running")).toBe(false);
    expect(transcriptText(el)).toContain("partial answer and the rest");
  });

  it("joins the run on the thread it restores when it is inserted again", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    await settle();
    el.remove();
    server.running.add("t1");
    server.replays.push(() => sse(recorded.replayFromStart));
    document.body.appendChild(el);
    await settle();

    expect(transcriptText(el)).toContain("partial answer and the rest");
  });

  it("draws the replay's opening snapshot in place of the stored transcript, with no notice", async () => {
    const { el, server } = mount();
    server.stored.set("t1", [
      { id: "u0", role: "user", content: "stale question" },
      { id: "a0", role: "assistant", content: "stale answer" },
    ]);
    server.running.add("t1");
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.switchThread("t1");
    await settle();

    expect(transcriptText(el)).not.toContain("stale answer");
    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(shadow(el).querySelector(".run-notice--history-replaced")).toBeNull();
    expect(shadow(el).querySelector(".run-notice--interrupted")).toBeNull();
  });

  it("draws the earlier turns a later run's snapshot carries", async () => {
    const { el, server } = mount();
    server.stored.set("t4", [{ id: "a0", role: "assistant", content: "stale answer" }]);
    server.running.add("t4");
    server.replays.push(() => sse(recorded.secondTurnReplay));
    await el.switchThread("t4");
    await settle();

    expect(transcriptText(el)).toContain("First question");
    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(transcriptText(el)).not.toContain("stale answer");
  });

  it("still only notes a snapshot that arrives in an ordinary run", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    const snapshot = {
      type: "MESSAGES_SNAPSHOT",
      messages: [{ id: "x", role: "user", content: "x" }],
    };
    server.starts.push(() =>
      sse(
        [
          { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
          snapshot,
          { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
        ]
          .map((event) => `data: ${JSON.stringify(event)}\n\n`)
          .join(""),
      ),
    );
    await el.sendMessage("hello");
    await settle();

    expect(shadow(el).querySelector(".run-notice--history-replaced")).not.toBeNull();
    expect(transcriptText(el)).toContain("hello");
  });

  it("is restored from the store alone when the factory's agent cannot connect", async () => {
    const { el, server } = mount();
    el.agentFactory = (options) =>
      new HttpAgent({
        url: options.endpoint,
        threadId: "t1",
        fetch: (url, init) => fetch(url, init),
      });
    server.stored.set("t1", [{ id: "u0", role: "user", content: "stored question" }]);
    server.running.add("t1");
    const seen: boolean[] = [];
    new MutationObserver(() => seen.push(el.hasAttribute("data-running"))).observe(el, {
      attributes: true,
      attributeFilter: ["data-running"],
    });
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/").map((call) => call.url)).toEqual([
      "/agent/threads/t1/events/?after=0&limit=1",
    ]);
    expect(seen).not.toContain(true);
    expect(transcriptText(el)).toContain("stored question");
  });

  it("does not join a run once a thread listener has moved the element on", async () => {
    const { el, server } = mount();
    server.running.add("t1");
    el.addEventListener(THREAD_EVENT, (event) => {
      if ((event as CustomEvent<{ reason: string }>).detail.reason === "switch") {
        el.newChat();
      }
    });
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/").length).toBe(1);
    expect(el.running).toBe(false);
  });

  it("does not join a run whose thread was left while the server was asked", async () => {
    const { el, server } = mount();
    server.running.add("t1");
    let answer!: () => void;
    server.probeHold = new Promise((resolve) => {
      answer = resolve;
    });
    void el.switchThread("t1");
    await settle();
    el.newChat();
    answer();
    await settle();

    expect(server.to("events/").length).toBe(1);
    expect(el.running).toBe(false);
  });
});

describe("a joined run", () => {
  it("runs a frontend tool its replay ends on, and posts the next round rather than replaying again", async () => {
    const { el, server } = mount();
    el.registerTool({
      name: "pick_colour",
      description: "Let the person pick a colour.",
      parameters: { type: "object", properties: {} },
      handler: () => "blue",
    });
    await el.switchThread("t2");
    server.running.add("t3");
    server.replays.push(() => sse(recorded.toolRound));
    server.starts.push(() => sse(recorded.answerRound.body as string));
    await el.switchThread("t3");
    await settle();

    expect(replays(server).length).toBe(1);
    expect(server.starts_().length).toBe(1);
    expect(transcriptText(el)).toContain("You picked it.");
  });

  it("does not warn about a message id it streamed itself before the Stop", async () => {
    quietAgentErrors();
    const warn = vi.spyOn(console, "warn");
    const { el, server } = mount();
    await el.switchThread("t1");
    const stream = await startLiveRun(el, server);
    stream.push(`data: ${JSON.stringify({ type: "TEXT_MESSAGE_END", messageId: "id-1" })}\n\n`);
    await settle();
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    server.starts.push(() => json(409, recorded.busyStart.body));
    server.replays.push(() => sse(recorded.replayFromStart));
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And another thing");
    await settle();

    expect(transcriptText(el)).toContain("a fresh answer");
    expect(warn.mock.calls.flat().join(" ")).not.toContain("reused message id");
  });

  it("is not joined twice when its replay is itself refused", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t2");
    server.running.add("t1");
    server.replays.push(() => json(409, { ...recorded.busyStart.body, run_id: "r2" }));
    await el.switchThread("t1");
    await settle();

    expect(replays(server).length).toBe(1);
    expect(failedText(el)).toContain("HTTP 409");
  });

  it("shows no unfinished-run notice for a stored question while its answer is still coming", async () => {
    const { el, server } = mount();
    server.stored.set("t1", [{ id: "u0", role: "user", content: "stored question" }]);
    server.running.add("t1");
    const [head] = replayHalves();
    const opening = head.slice(0, head.indexOf("\n\n") + 2);
    server.replays.push((init) => live(init, opening).response);
    await el.switchThread("t1");
    await settle();

    expect(el.running).toBe(true);
    expect(transcriptText(el)).toContain("stored question");
    expect(shadow(el).querySelector(".run-notice--interrupted")).toBeNull();
  });

  it("is not asked about when the restore resumes a navigating call", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    server.running.add("t1");
    el.conversationStore.saveCheckpoint("t1", { toolCallId: "nav-1" });
    server.starts.push(() => sse(finishedRun("r9", "resumed")));
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/")).toEqual([]);
  });

  it("reports no thread change for a thread left while the server was asked", async () => {
    const { el, server } = mount();
    server.running.add("t1");
    let answer!: () => void;
    server.probeHold = new Promise((resolve) => {
      answer = resolve;
    });
    const reported: string[] = [];
    el.addEventListener(THREAD_EVENT, (event) => {
      reported.push((event as CustomEvent<{ threadId: string }>).detail.threadId);
    });
    void el.switchThread("t1");
    await settle();
    el.newChat();
    const left = reported.length;
    answer();
    await settle();

    expect(reported.slice(left)).not.toContain("t1");
  });

  it("sends a turn the composer parked during the restore once it has ended", async () => {
    const { el, server } = mount();
    const { answer, finish } = await openWhileRunning(server, el);
    composerSend(el, "typed turn");
    answer();
    await settle();
    expect(server.starts_()).toEqual([]);
    server.starts.push(() => sse(finishedRun("r9", "the typed answer")));
    await finish();

    expect(server.starts_().map(lastUserTurn)).toEqual(["typed turn"]);
  });
});

describe("Stop on a detached run", () => {
  it("posts the thread's cancel with the element's headers and credentials, then aborts", async () => {
    const { el, server } = mount({ "data-detach-runs": "", credentials: "include" });
    el.getHeaders = () => ({ "X-CSRFToken": "fresh" });
    await el.switchThread("t1");
    await startLiveRun(el, server);
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();

    const [cancel] = server.to("cancel/");
    expect(cancel?.url).toBe("/agent/threads/t1/cancel/");
    expect(cancel?.method).toBe("POST");
    expect(cancel?.init?.headers).toMatchObject({ "X-CSRFToken": "fresh" });
    expect(cancel?.init?.credentials).toBe("include");
    expect(startInit(server)?.signal?.aborted).toBe(true);
    expect(shadow(el).querySelector(".stopped-note")).not.toBeNull();
  });

  it("says nothing when the run had already ended (a 404)", async () => {
    const { el, server } = mount();
    server.cancelStatus = 404;
    const errors = vi.spyOn(console, "error");
    await el.switchThread("t1");
    await startLiveRun(el, server);
    const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
    input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle();

    expect(server.to("cancel/").length).toBe(1);
    expect(errors).not.toHaveBeenCalled();
    expect(shadow(el).querySelector(".message--failed")).toBeNull();
  });

  it("is posted for the thread on screen when it is deleted mid-run, and not when idle", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    el.deleteThread("t1");
    await settle();
    expect(server.to("cancel/")).toEqual([]);

    await el.switchThread("t1");
    await startLiveRun(el, server);
    el.deleteThread("t1");
    await settle();
    expect(server.to("cancel/").map((call) => call.url)).toEqual(["/agent/threads/t1/cancel/"]);
  });
});

describe("a start refused because a run holds the thread", () => {
  it("joins the run, keeps the turn queued, and sends it once that run has ended", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    await startLiveRun(el, server);
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    expect(server.to("cancel/").length).toBe(1);

    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
    if (input === null) {
      throw new Error("no composer");
    }
    input.value = "And another thing";
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();

    expect(el.running).toBe(true);
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toContain("And another thing");
    expect(server.starts_().length).toBe(2);
    replay?.push(rest);
    replay?.end();
    await settle();

    const bodies = server.starts_();
    expect(bodies.length).toBe(3);
    const messages = bodies[2]?.["messages"] as { role: string; content: unknown }[];
    expect(messages.at(-1)).toMatchObject({ role: "user", content: "And another thing" });
    expect(messages.filter((message) => message.content === "And another thing").length).toBe(1);
    expect(transcriptText(el)).toContain("a fresh answer");
    expect(el.running).toBe(false);
  });

  it("fails on a second refusal naming the same run rather than replaying it again", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => json(409, recorded.busyStart.body),
      () => json(409, recorded.busyStart.body),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.sendMessage("first");
    await settle();
    await releaseWait();

    expect(server.starts_().length).toBe(3);
    expect(server.to("events/").filter((call) => !call.url.includes("limit")).length).toBe(1);
    expect(shadow(el).querySelector(".message--failed")?.textContent).toContain(
      "the thread has a run in progress",
    );
  });

  it("sends the parked turn once when the server lets go of the joined run a moment late", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => json(409, recorded.busyStart.body),
      () => sse(finishedRun("r9", "the parked answer")),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.sendMessage("first");
    await settle();
    await releaseWait();

    expect(failedText(el)).toBe("");
    expect(transcriptText(el)).toContain("the parked answer");
    expect(server.starts_().map(lastUserTurn)).toEqual(["first", "first", "first"]);
    const messages = server.starts_()[2]?.["messages"] as { content: unknown }[];
    expect(messages.filter((message) => message.content === "first").length).toBe(1);
    expect(replays(server).length).toBe(1);
    expect(errors).not.toHaveBeenCalledWith(expect.stringContaining("run in progress"));
  });

  it("joins the run for a host action, with no turn to send again", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.run({ forwardedProps: { action: "approve" } });
    await settle();

    expect(server.starts_()[0]?.["forwardedProps"]).toEqual({ action: "approve", detach: true });
    expect(transcriptText(el)).toContain("partial answer and the rest");
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("keeps a refused turn's attachments, and sends them with it once that run has ended", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    const file = { id: "f1", name: "a.png", mime: "image/png", size: 1 };
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    void el.sendMessage("Describe this", [file]);
    await settle();
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("Describe this");
    replay?.push(rest);
    replay?.end();
    await settle();

    const messages = server.starts_()[1]?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)).toMatchObject({
      content: "Describe this",
      metadata: { attachments: [file] },
    });
  });

  it("keeps a refused turn's mentions, and sends and marks them once that run has ended", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    const ana = { id: "42", kind: "person", label: "Ana Silva", text: "@Ana Silva" };
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    void el.sendMessage("Ask @Ana Silva", { mentions: [ana] });
    await settle();
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("Ask @Ana Silva");
    replay?.push(rest);
    replay?.end();
    await settle();

    const messages = server.starts_()[1]?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)?.metadata).toEqual({ mentions: [ana] });
    expect(shadow(el).querySelector(".mention")?.textContent).toBe("@Ana Silva");
  });

  it("queues a refused turn that had only attachments under its files' names", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    const [head, rest] = replayHalves();
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, head);
      return replay.response;
    });
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    void el.sendMessage("", [
      { id: "f1", name: "a.png", mime: "image/png", size: 1 },
      { id: "f2", name: "b.pdf", mime: "application/pdf", size: 1 },
    ]);
    await settle();
    expect(shadow(el).querySelector(".queued-chip")?.textContent).toBe("a.png, b.pdf");
    replay?.push(rest);
    replay?.end();
    await settle();

    expect(transcriptText(el)).toContain("a fresh answer");
    const messages = server.starts_()[1]?.["messages"] as { metadata?: unknown }[];
    expect(messages.at(-1)).toMatchObject({
      content: "",
      metadata: { attachments: [{ id: "f1" }, { id: "f2" }] },
    });
  });

  it("is an error for an agent that cannot connect", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    el.agentFactory = (options) =>
      new HttpAgent({
        url: options.endpoint,
        threadId: "t1",
        fetch: (url, init) => fetch(url, init),
      });
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("the thread has a run in progress");
    expect(replays(server)).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("is an error when the refusal names another thread", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(409, { ...recorded.busyStart.body, thread_id: "t9" }));
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("the thread has a run in progress");
    expect(replays(server)).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it.each([
    ["a 500 that names the thread and a run", () => json(500, recorded.busyStart.body), "HTTP 500"],
    ["a 409 that names no run", () => json(409, { thread_id: "t1" }), "HTTP 409"],
    ["a 409 whose body is text", () => new Response("busy", { status: 409 }), "HTTP 409: busy"],
    ["a 409 whose body is null", () => json(409, null), "HTTP 409: null"],
  ])("is an error, not a reattach, for %s", async (_name, answer, shown) => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(answer);
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain(shown);
    expect(replays(server)).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("is the failure itself when the request fails with something that is not an Error", async () => {
    quietAgentErrors();
    const { el } = mount();
    el.agentFactory = (options) =>
      new DetachedHttpAgent({
        url: options.endpoint,
        fetch: () => Promise.reject("offline"),
        eventsUrl: "/agent/threads/t1/events/",
      });
    await el.switchThread("t1");
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("offline");
  });

  it("is an error when a later request after the joined run fails, not a second reattach", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => json(500, { error: "boom" }),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    void el.sendMessage("first");
    await settle();

    expect(server.starts_().length).toBe(2);
    expect(replays(server).length).toBe(1);
    expect(failedText(el)).toContain("HTTP 500");
  });
});

/** Open `t1` while its run goes on, holding the server's answer to the probe until `answer()`. */
async function openWhileRunning(
  server: Server,
  el: AgUiChat,
): Promise<{
  answer: () => void;
  finish: () => Promise<void>;
}> {
  await el.switchThread("t2");
  server.running.add("t1");
  let answer!: () => void;
  server.probeHold = new Promise((resolve) => {
    answer = resolve;
  });
  const [head, rest] = replayHalves();
  let replay: Live | undefined;
  server.replays.push((init) => {
    replay = live(init, head);
    return replay.response;
  });
  void el.switchThread("t1");
  await settle();
  return {
    answer,
    finish: async () => {
      server.running.delete("t1");
      replay?.push(rest);
      replay?.end();
      await settle();
    },
  };
}

function lastUserTurn(body: Record<string, unknown> | undefined): unknown {
  const messages = (body?.["messages"] ?? []) as { role: string; content: unknown }[];
  return messages.filter((message) => message.role === "user").at(-1)?.content;
}

describe("a host send made while the restore joins a run", () => {
  it("waits for the joined run and is sent after it, ahead of a turn the composer parked", async () => {
    const { el, server } = mount();
    const { answer, finish } = await openWhileRunning(server, el);
    let sent: boolean | undefined;
    void el.sendMessage("host turn").then((result) => {
      sent = result;
    });
    const input = shadow(el).querySelector<HTMLTextAreaElement>("textarea");
    if (input === null) {
      throw new Error("no composer");
    }
    input.value = "typed turn";
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    answer();
    await settle();

    expect(el.running).toBe(true);
    expect(sent).toBeUndefined();
    expect(server.starts_()).toEqual([]);
    server.starts.push(
      () => sse(finishedRun("r8", "the host's answer")),
      () => sse(finishedRun("r9", "the typed answer")),
    );
    await finish();

    expect(sent).toBe(true);
    expect(server.starts_().map(lastUserTurn)).toEqual(["host turn", "typed turn"]);
    expect(transcriptText(el)).toContain("the typed answer");
  });

  it("is not sent when the joined run is stopped", async () => {
    const { el, server } = mount();
    const { answer } = await openWhileRunning(server, el);
    const sent = el.sendMessage("host turn");
    answer();
    await settle();
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();

    expect(await sent).toBe(false);
    await settle();
    expect(server.starts_()).toEqual([]);
  });

  it("is not sent when New chat is pressed during the joined run", async () => {
    const { el, server } = mount();
    const { answer } = await openWhileRunning(server, el);
    const sent = el.sendMessage("host turn");
    answer();
    await settle();
    el.newChat();

    expect(await sent).toBe(false);
    await settle();
    expect(server.starts_()).toEqual([]);
  });
});

describe("a start a queued mount answers with its ids", () => {
  it("follows the run log, renders the run, and keeps the turn for the next request", async () => {
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => json(queued.queuedStart.status, queued.queuedStart.body));
    server.replays.push(() => sse(queued.queuedReplay));
    await el.sendMessage("Queue this one");
    await settle();

    expect(failedText(el)).toBe("");
    expect(transcriptText(el)).toContain("Queue this one");
    expect(transcriptText(el)).toContain("queued answer");
    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t1/events/?after=0"]);
    expect(el.running).toBe(false);
    server.starts.push(() => sse(finishedRun("r9", "the next answer")));
    await el.sendMessage("And then");
    await settle();

    const messages = server.starts_()[1]?.["messages"] as { role: string; content: unknown }[];
    expect(messages.map((message) => [message.role, message.content])).toEqual([
      ["user", "Queue this one"],
      ["assistant", "queued answer"],
      ["user", "And then"],
    ]);
  });
});

describe("a data-threads-url set after the element connected", () => {
  it("is not warned about before the element connects", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("data-threads-url", "/late/threads/");

    expect(warn).not.toHaveBeenCalled();
  });

  it("is where the next reattach and cancel go", async () => {
    quietAgentErrors();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { el, server } = mount();
    await el.switchThread("t1");
    server.starts.push(() => sse(finishedRun("r8", "a first answer")));
    await el.sendMessage("hello");
    await settle();
    el.setAttribute("data-threads-url", "/late/threads/");
    el.setAttribute("data-threads-url", "/late/threads/");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(
      "The next run replay and cancel go to the new URL, but the thread list",
    );

    server.starts.push(
      () => json(409, recorded.busyStart.body),
      () => sse(finishedRun("r9", "a later answer")),
    );
    server.replays.push(() => sse(recorded.replayFromStart));
    await el.sendMessage("again");
    await settle();
    expect(replays(server).map((call) => call.url)).toEqual(["/late/threads/t1/events/?after=0"]);

    await startLiveRun(el, server);
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    expect(server.to("cancel/").map((call) => call.url)).toEqual(["/late/threads/t1/cancel/"]);
  });
});

describe("without data-detach-runs", () => {
  it("asks nothing, sends no detach, and a switch or a Stop cancels by aborting as before", async () => {
    const { el, server } = mount({});
    await el.switchThread("t1");
    await startLiveRun(el, server);
    shadow(el).querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    await startLiveRun(el, server);
    await el.switchThread("t2");
    await el.switchThread("t1");
    await settle();

    expect(server.to("events/")).toEqual([]);
    expect(server.to("cancel/")).toEqual([]);
    expect(server.starts_().map((body) => body["forwardedProps"])).toEqual([{}, {}]);
    expect(startInit(server, 0)?.signal?.aborted).toBe(true);
    expect(startInit(server, 1)?.signal?.aborted).toBe(true);
  });

  it("does nothing without data-threads-url either", async () => {
    const server = new Server();
    vi.stubGlobal("fetch", vi.fn(server.handle));
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-detach-runs", "");
    document.body.appendChild(el);
    server.starts.push(() => sse(finishedRun("r1", "ok")));
    await el.sendMessage("hello");
    await settle();

    expect(server.starts_()[0]?.["forwardedProps"]).toEqual({});
    expect(server.to("events/")).toEqual([]);
  });

  it("joins the run on a 409 when detachRuns is set after the first turn", async () => {
    const { el, server } = mount({});
    await el.switchThread("t1");
    server.starts.push(() => sse(finishedRun("r1", "first answer")));
    await el.sendMessage("first");
    await settle();
    el.detachRuns = true;
    server.starts.push(() => json(409, recorded.busyStart.body));
    server.replays.push(() => sse(recorded.replayFromStart));
    server.starts.push(() => sse(finishedRun("r9", "a fresh answer")));
    composerSend(el, "And another thing");
    await settle();

    expect(replays(server).length).toBe(1);
    expect(failedText(el)).toBe("");
    expect(transcriptText(el)).toContain("a fresh answer");
  });

  it("shows a 409 as an error, and joins nothing", async () => {
    quietAgentErrors();
    const { el, server } = mount({});
    await el.switchThread("t1");
    server.starts.push(() => json(409, recorded.busyStart.body));
    await el.sendMessage("first");
    await settle();

    expect(failedText(el)).toContain("the thread has a run in progress");
    expect(server.to("events/")).toEqual([]);
    expect(shadow(el).querySelector(".queued-chip")).toBeNull();
  });

  it("reflects the detachRuns property as the attribute", () => {
    const { el } = mount({});
    expect(el.detachRuns).toBe(false);
    el.detachRuns = true;
    expect(el.hasAttribute("data-detach-runs")).toBe(true);
    el.detachRuns = false;
    expect(el.hasAttribute("data-detach-runs")).toBe(false);
  });
});

/** The second run's probe page: the recorded shape, naming the run `secondTurnReplay` replays. */
const SERVER_RUN_PAGE = { ...recorded.probeRunning.body, thread_id: "t4", run_id: "r7" };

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

/** The recorded row of a thread parked on an approval, as `threadId`. */
function parkedRow(threadId: string): Record<string, unknown> {
  const row = listedRows.listed.body.threads.find((listed) => listed.thread_id === "t-approve");
  return { ...row, thread_id: threadId };
}

/** Park `t4` on an approval: its row, its run log page and the turn its store now holds. */
function parkOnApproval(server: Server): Record<string, unknown> {
  const row = parkedRow("t4");
  server.listing = [row];
  server.running.add("t4");
  server.pages.set("t4", { ...recorded.probeParked.body, thread_id: "t4", run_id: "r3" });
  server.stored.set("t4", [...(server.stored.get("t4") ?? []), ...listedRows.approvalHistory]);
  return row;
}

function listRow(server: Server, row: unknown, etag: string): void {
  server.threadList?.push(`id: "${etag}"\ndata: ${JSON.stringify({ threads: [row] })}\n\n`);
}

/** A run the server started on `t4` and ended before anyone looked: its page, and what it stored. */
function endServerRun(server: Server, runId = "r7", text = "The report is in"): void {
  server.running.add("t4");
  server.pages.set("t4", { ...recorded.probeIdle.body, thread_id: "t4", run_id: runId });
  server.stored.set("t4", [
    ...(server.stored.get("t4") ?? []),
    { id: `m-${runId}`, role: "assistant", content: text },
  ]);
}

/** The recorded row of a thread at rest, as `t4`, last written at second `at`. */
function idleRow(at: number): Record<string, unknown> {
  const row = listedRows.listed.body.threads.find((listed) => listed.thread_id === "t-read");
  return { ...row, thread_id: "t4", updated_at: `2026-01-01T00:00:0${at}.000000+00:00` };
}

/** How many times `t4` was loaded from the store. */
function loads(server: Server): number {
  return server.calls.filter((call) => call.url === `${THREADS}t4/`).length;
}

function approveButton(el: AgUiChat): HTMLButtonElement | null {
  return shadow(el).querySelector<HTMLButtonElement>(
    '[data-tool-name="delete_invoice"] .approval-btn--approve',
  );
}

function answers(el: AgUiChat): number {
  return transcriptText(el).split("partial answer and the rest").length - 1;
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

async function poll(): Promise<void> {
  await vi.advanceTimersByTimeAsync(5000);
  await settle();
}

function count(el: AgUiChat, text: string): number {
  return transcriptText(el).split(text).length - 1;
}

function screen(el: AgUiChat): string {
  return shadow(el).querySelector(".messages")?.innerHTML ?? "";
}

async function check(): Promise<void> {
  void document.querySelector<AgUiChat>(ELEMENT_TAG)?.checkRuns();
  await settle();
}

/** The three ways a chat follows, each with a check of the open thread that a test asks for. */
const FOLLOWING = [
  {
    by: "data-thread-status",
    attrs: { "data-detach-runs": "", "data-thread-status": "stream" },
    look: async (server: Server, at: number): Promise<void> => {
      listRow(server, idleRow(at), `e${at}`);
      await settle();
    },
    /** The list the watch hands on next, with the open thread's row as it was. */
    lookAgain: async (server: Server, at: number): Promise<void> => {
      listRow(server, idleRow(at), `e${at}-again`);
      await settle();
    },
    lookParked: async (server: Server, at: number): Promise<void> => {
      listRow(server, parkedRow("t4"), `p${at}`);
      await settle();
    },
    lookRunning: async (server: Server, at: number): Promise<void> => {
      listRow(server, { ...idleRow(at), status: "running" }, `r${at}`);
      await settle();
    },
  },
  {
    by: "data-poll-runs",
    attrs: { "data-detach-runs": "", "data-poll-runs": "" },
    look: poll,
    lookAgain: poll,
    lookParked: poll,
    lookRunning: poll,
  },
  {
    by: "checkRuns()",
    attrs: { "data-detach-runs": "" },
    look: check,
    lookAgain: check,
    lookParked: check,
    lookRunning: check,
  },
];

/** Every end of a run the chat reports from now on. */
function finishes(el: AgUiChat): RunFinishedDetail[] {
  const heard: RunFinishedDetail[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) =>
    heard.push((event as CustomEvent<RunFinishedDetail>).detail),
  );
  return heard;
}

/** A call a run made on `t4` and its answer, in the shape the recorded history holds one. */
function storeCall(server: Server, id: string, name: string, args = "{}"): void {
  const [, turn] = listedRows.approvalHistory;
  const [call] = turn?.toolCalls ?? [];
  server.stored.set("t4", [
    ...(server.stored.get("t4") ?? []),
    {
      ...turn,
      id: `m-${id}`,
      toolCalls: [{ ...call, id, function: { name, arguments: args } }],
    },
    { id: `t-${id}`, role: "tool", toolCallId: id, content: "done" },
  ]);
}

describe.each(FOLLOWING)(
  "a run the server starts and ends between two checks, under $by",
  (way) => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** A chat showing `t4` on the run it was opened on, `r6`, over. */
    async function opened(
      attrs: Record<string, string> = {},
      mentions?: MentionsServer,
    ): Promise<{ el: AgUiChat; server: Server }> {
      const { el, server } = mount({ ...way.attrs, ...attrs });
      if (mentions !== undefined) {
        vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
          String(url).startsWith("/agent/mentions/")
            ? mentions.fetch(url, init)
            : server.handle(url, init),
        );
      }
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      endServerRun(server, "r6", "the first answer");
      await el.switchThread("t4");
      await settle();
      return { el, server };
    }

    it("is drawn in the open chat, once", async () => {
      const { el, server } = await opened();
      await way.look(server, 1);
      expect(loads(server)).toBe(1);

      endServerRun(server);
      await way.look(server, 2);
      expect(transcriptText(el)).toContain("the first answer");
      expect(transcriptText(el)).toContain("The report is in");
      expect(el.running).toBe(false);

      await way.look(server, 3);
      await way.look(server, 4);
      expect(loads(server)).toBe(2);
      expect(replays(server)).toEqual([]);
    });

    it("is reported as finished once it is drawn, once, with the calls it made", async () => {
      const { el, server } = await opened();
      storeCall(server, "call-early", "early_tool");
      endServerRun(server, "r7", "the second answer");
      await way.look(server, 1);
      el.registerTool({
        name: "open_page",
        description: "",
        parameters: { type: "object", properties: {} },
        handler: () => undefined,
      });
      const heard = finishes(el);
      const drawn: boolean[] = [];
      el.addEventListener(RUN_FINISHED_EVENT, () =>
        drawn.push(transcriptText(el).includes("The report is in")),
      );
      storeCall(server, "call-1", "delete_invoice");
      storeCall(server, "call-2", "open_page");
      storeCall(server, "call-3", "load_capability", '{"id":"billing"}');
      endServerRun(server, "r8");
      await way.look(server, 2);
      await way.look(server, 3);
      await way.look(server, 4);

      expect(heard).toEqual([
        {
          threadId: "t4",
          tools: [
            { name: "delete_invoice", side: "server" },
            { name: "open_page", side: "client" },
          ],
          invalidated: [],
          outcome: "completed",
        },
      ]);
      expect(drawn).toEqual([true]);
    });

    it("is reported as failed when its log says so", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      endServerRun(server);
      server.pages.set("t4", { ...recorded.probeIdle.body, run_id: "r7", status: "failed" });
      await way.look(server, 1);

      expect(heard).toEqual([{ threadId: "t4", tools: [], invalidated: [], outcome: "failed" }]);
    });

    it("is reported on a thread that had no run when it was opened", async () => {
      const { el, server } = mount(way.attrs);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      await el.switchThread("t4");
      await settle();
      const heard = finishes(el);
      endServerRun(server);
      await way.look(server, 1);

      expect(heard).toHaveLength(1);
    });

    it("is not reported when it ended before the thread was opened", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      await way.look(server, 1);
      await way.look(server, 2);

      expect(heard).toEqual([]);
    });

    it("is not reported when it may have ended before, since the log did not answer then", async () => {
      const { el, server } = mount(way.attrs);
      const heard = finishes(el);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      endServerRun(server, "r6", "the first answer");
      server.probeAnswers.push(() => json(503, {}));
      await el.switchThread("t4");
      await settle();
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 1);
      await way.lookAgain(server, 1);
      await way.look(server, 2);
      expect(loads(server)).toBe(3);
      expect(heard).toEqual([]);

      endServerRun(server);
      await way.look(server, 3);
      expect(heard).toHaveLength(1);
    });

    it("is reported after a redraw whose own look at the log went unanswered", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      endServerRun(server);
      const page = server.pages.get("t4");
      server.probeAnswers.push(
        () => json(200, page),
        () => json(503, {}),
      );
      await way.look(server, 1);
      endServerRun(server, "r8", "a later answer");
      await way.look(server, 2);

      expect(transcriptText(el)).toContain("a later answer");
      expect(heard).toHaveLength(2);
    });

    it("is reported by the load that draws it, not by one that is refused", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      endServerRun(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 1);
      expect(heard).toEqual([]);

      await way.lookAgain(server, 1);
      await way.look(server, 2);
      await way.look(server, 3);
      expect(heard).toHaveLength(1);
    });

    it("is not reported when it ended while another thread was open and the way back was cut short", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      el.newChat();
      await settle();
      endServerRun(server);
      let answer!: () => void;
      server.probeHolds.push(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const load = server.holdLoad("t4");
      void el.switchThread("t4");
      await settle();
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      void el.sendMessage("And another");
      void el.stop();
      await settle();
      await way.look(server, 1);
      expect(heard.filter(({ outcome }) => outcome === "completed")).toEqual([]);
      load();
      answer();
      await settle();
    });

    it("is reported once when a look joined it going, lost it, and a later one draws it", async () => {
      quietAgentErrors();
      const { el, server } = await opened();
      const heard = finishes(el);
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => json(503, {}));
      await way.lookRunning(server, 1);
      endServerRun(server);
      await way.look(server, 2);
      await way.look(server, 3);

      expect(transcriptText(el)).toContain("The report is in");
      expect(heard.map(({ outcome }) => outcome)).toEqual(["failed"]);
    });

    it("is not reported while it is parked on a person", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      parkOnApproval(server);
      await way.lookParked(server, 1);

      expect(approveButton(el)).not.toBeNull();
      expect(heard).toEqual([]);
    });

    it("is reported once when it is the chat's own", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      composerSend(el, "And another");
      await settle();
      endServerRun(server, "r8", "the next answer");
      await way.look(server, 1);
      await way.look(server, 2);

      expect(heard).toHaveLength(1);
    });

    it("is reported once when the chat joined it going, and a later look finds it over", async () => {
      const { el, server } = await opened();
      const heard = finishes(el);
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => sse(finishedRun("r7", "The report is in", "t4")));
      await way.lookRunning(server, 1);
      endServerRun(server);
      await way.look(server, 2);
      await way.look(server, 3);

      expect(transcriptText(el)).toContain("The report is in");
      expect(heard).toHaveLength(1);
    });

    it("is reported once when the chat lost it going and draws it once it is over", async () => {
      quietAgentErrors();
      const { el, server } = mount(way.attrs);
      const heard = finishes(el);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      server.running.add("t4");
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => json(503, {}));
      await el.switchThread("t4");
      await settle();
      endServerRun(server);
      await way.look(server, 1);
      await way.look(server, 2);
      expect(transcriptText(el)).toContain("The report is in");
      expect(heard.map(({ outcome }) => outcome)).toEqual(["failed"]);
    });

    it("is drawn on a thread no run was known on when it was opened", async () => {
      const { el, server } = mount(way.attrs);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      await el.switchThread("t4");
      await settle();
      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
    });

    it("is not the chat's own finished run, which restores nothing", async () => {
      const { el, server } = await opened();
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      composerSend(el, "And another");
      await settle();
      endServerRun(server, "r8", "the next answer");
      await way.look(server, 1);
      await way.look(server, 2);

      expect(transcriptText(el)).toContain("the next answer");
      expect(loads(server)).toBe(1);
    });

    it.each([
      [
        "the stream said",
        [
          () =>
            sse(
              [
                { type: "RUN_STARTED", threadId: "t4", runId: "r8" },
                { type: "RUN_ERROR", message: "the model is down" },
              ]
                .map((event) => `data: ${JSON.stringify(event)}\n\n`)
                .join(""),
            ),
        ],
      ],
      [
        "came of the round after it",
        [
          () => sse(recorded.toolRound.replaceAll('"t3"', '"t4"')),
          () => json(500, { error: "the model is down" }),
        ],
      ],
    ])("is not the chat's own run whose failure %s, whose notice stays", async (_, starts) => {
      quietAgentErrors();
      const { el, server } = await opened();
      el.registerTool({
        name: "pick_colour",
        description: "Let the person pick a colour.",
        parameters: { type: "object", properties: {} },
        handler: () => "blue",
      });
      server.starts.push(...starts);
      composerSend(el, "And another");
      await settle();
      expect(failedText(el)).toContain("the model is down");
      const own = /"runId":\s*"([^"]+)"/.exec(recorded.toolRound)?.[1] ?? "";
      endServerRun(server, starts.length === 1 ? "r8" : own);
      await way.look(server, 1);

      expect(failedText(el)).toContain("the model is down");
    });

    it("is not the chat's own run that failed before it said it started, whose notice stays", async () => {
      quietAgentErrors();
      const { el, server } = await opened();
      server.starts.push(() => json(500, { error: "no model" }));
      composerSend(el, "And another");
      await settle();
      const sent = String(server.starts_()[0]?.["runId"]);
      server.pages.set("t4", {
        ...recorded.probeIdle.body,
        thread_id: "t4",
        run_id: sent,
        status: "failed",
      });
      expect(failedText(el)).not.toBe("");
      await way.look(server, 1);

      expect(failedText(el)).not.toBe("");
      expect(loads(server)).toBe(1);
    });

    it("is left alone once the person moved on while the server was asked", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      let answer!: () => void;
      server.probeHold = new Promise((resolve) => {
        answer = resolve;
      });
      await way.look(server, 1);
      el.newChat();
      answer();
      await settle();

      expect(loads(server)).toBe(1);
      expect(transcriptText(el)).not.toContain("The report is in");
    });

    it("gives way to a run going by the time it is restored, which is joined", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const pages = [server.pages.get("t4"), { ...SERVER_RUN_PAGE, run_id: "r9" }];
      vi.spyOn(server.pages, "get").mockImplementation(() => pages.shift());
      server.replays.push(() => sse(finishedRun("r9", "a later answer", "t4")));
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("a later answer");
      expect(el.running).toBe(false);
      expect(replays(server).length).toBe(1);
    });

    it("restores nothing on every check when the server names no run", async () => {
      const { server } = await opened();
      server.pages.set("t4", { status: "idle" });
      await way.look(server, 1);
      const loaded = loads(server);
      await way.look(server, 2);
      await way.look(server, 3);

      expect(loaded).toBe(2);
      expect(loads(server)).toBe(loaded);
    });

    it("stays as it is when the load is refused, and is drawn at a later check", async () => {
      const { el, server } = await opened();
      await way.look(server, 1);
      const before = screen(el);
      endServerRun(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 2);

      expect(screen(el)).toBe(before);
      expect(loads(server)).toBe(2);

      await way.lookAgain(server, 2);
      await way.look(server, 3);
      expect(count(el, "The report is in")).toBe(1);
      expect(count(el, "the first answer")).toBe(1);
      expect(loads(server)).toBe(3);
    });

    it("is not replaced by an older copy this tab kept when the load is refused", async () => {
      const { el, server } = await opened();
      server.starts.push(() => sse(finishedRun("r8", "the next answer", "t4")));
      composerSend(el, "And another");
      await settle();
      server.stored.set("t4", [
        ...(server.stored.get("t4") ?? []),
        { id: "u-r8", role: "user", content: "And another" },
        { id: "m-r8", role: "assistant", content: "the next answer" },
      ]);
      endServerRun(server);
      await way.look(server, 1);
      const before = screen(el);
      expect(before).toContain("The report is in");
      endServerRun(server, "r9", "a later answer");
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 2);

      expect(screen(el)).toBe(before);

      await way.look(server, 3);
      expect(count(el, "a later answer")).toBe(1);
      expect(count(el, "The report is in")).toBe(1);
    });

    it("offers a run found parked at a later check when its load is refused", async () => {
      const { el, server } = await opened();
      const before = screen(el);
      parkOnApproval(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.lookParked(server, 1);

      expect(screen(el)).toBe(before);

      await way.lookParked(server, 2);
      await way.lookParked(server, 3);
      expect(approveButton(el)).not.toBeNull();
      expect(loads(server)).toBe(3);
    });

    it("neither joins nor draws again the chat's own run, sent once a Stop let go of the load", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4");
      await way.look(server, 1);
      const waiting = el.sendMessage("Never mind");
      await el.stop();
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      await el.sendMessage("Instead");
      release();
      await settle();
      expect(await waiting).toBe(false);

      // The server lets go of a run a moment after its stream ends, and lists it running until then.
      const page = { thread_id: "t4", run_id: "r9" };
      server.pages.set("t4", { ...recorded.probeRunning.body, ...page });
      server.replays.push(() => sse(finishedRun("r9", "the reply", "t4")));
      await way.lookRunning(server, 2);
      server.pages.set("t4", { ...recorded.probeIdle.body, ...page });
      await way.look(server, 3);

      expect(server.to("events/").filter(({ url }) => !url.includes("limit=1"))).toEqual([]);
      expect(count(el, "the reply")).toBe(1);
      expect(loads(server)).toBe(2);
    });

    it("settles a send still waiting on the restore a Stop let go of", async () => {
      const { el, server } = await opened();
      await el.switchThread("t1");
      await settle();
      const release = server.holdLoad("t4");
      const switched = el.switchThread("t4");
      await settle();
      const waiting = el.sendMessage("Never mind");
      await el.stop();
      endServerRun(server);
      await way.look(server, 1);
      release();
      await switched;
      await settle();

      expect(await Promise.race([waiting, settle().then(() => "pending")])).toBe(false);
      expect(count(el, "The report is in")).toBe(1);
    });

    it("leaves an open mentions menu open, and the text it completes", async () => {
      const mentions = new MentionsServer();
      const { el, server } = await opened({ "data-mentions-url": "/agent/mentions/" }, mentions);
      const input = shadow(el).querySelector("textarea") as HTMLTextAreaElement;
      const menu = shadow(el).querySelector("#mention-palette") as HTMLElement;
      input.value = "#";
      input.setSelectionRange(1, 1);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await vi.waitFor(() => expect(menu.hidden).toBe(false));

      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
      expect(menu.hidden).toBe(false);
      expect(input.value).toBe("#");
    });

    it("sends a turn typed while it loads once, below the new answer", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4");
      await way.look(server, 1);
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();
      expect(server.starts_()).toHaveLength(0);
      release();
      await settle();

      expect(server.starts_()).toHaveLength(1);
      const text = transcriptText(el);
      expect(text.indexOf("The report is in")).toBeLessThan(text.indexOf("And another"));
      expect(text.indexOf("And another")).toBeLessThan(text.indexOf("the reply"));
    });

    it("sends a turn typed while a load that is refused is out once, under what was there", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4", 503);
      await way.look(server, 1);
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();
      release();
      await settle();

      expect(server.starts_()).toHaveLength(1);
      const text = transcriptText(el);
      expect(text).toContain("the first answer");
      expect(text.indexOf("the first answer")).toBeLessThan(text.indexOf("And another"));
      expect(count(el, "And another")).toBe(1);
      expect(count(el, "the reply")).toBe(1);
    });

    it.each([
      ["answered", 200],
      ["was refused", 503],
    ])("waits for the run log too, on a load that %s", async (_, status) => {
      const { el, server } = await opened();
      const before = screen(el);
      endServerRun(server);
      let answer!: () => void;
      const held = new Promise<void>((resolve) => {
        answer = resolve;
      });
      // The follower's check is answered, the restore's own probe is not.
      server.probeHolds.push(Promise.resolve(), held);
      const release = server.holdLoad("t4", status);
      release();
      await way.look(server, 1);

      expect(screen(el)).toBe(before);

      answer();
      await settle();
      await way.look(server, 2);
      expect(count(el, "The report is in")).toBe(1);
    });

    it("leaves a run sent once a Stop let go of the load, and draws the server's later", async () => {
      const { el, server } = await opened();
      endServerRun(server);
      const release = server.holdLoad("t4");
      await way.look(server, 1);
      const waiting = el.sendMessage("Never mind");
      await el.stop();
      server.starts.push(() => sse(finishedRun("r9", "the reply", "t4")));
      await el.sendMessage("Instead");
      await settle();
      release();
      await settle();

      expect(await waiting).toBe(false);
      expect(transcriptText(el)).toContain("the reply");
      expect(el.running).toBe(false);

      await way.look(server, 2);
      expect(transcriptText(el)).toContain("The report is in");
    });

    it("settles a fork this tab kept against what it loads", async () => {
      const { el, server } = await opened();
      const tab = (el.conversationStore as RemoteConversationStore).local as SessionStorageStore;
      tab.saveFork("t4", { run: "r0", first: "the forked turn" });
      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
      expect(tab.loadFork("t4")).toBeNull();
    });

    it("forgets a fork on screen that the tab no longer keeps, as it clears", async () => {
      const { el, server } = await opened();
      const tab = (el.conversationStore as RemoteConversationStore).local as SessionStorageStore;
      // The turn the fork begins with is the thread's first, so it stays a fork.
      tab.saveFork("t4", { run: "r0", first: "u-r6" });
      endServerRun(server);
      await way.look(server, 1);
      tab.saveFork("t4", null);
      endServerRun(server, "r9", "a later answer");
      await way.look(server, 2);
      expect(loads(server)).toBe(3);

      server.starts.push(() => sse(finishedRun("r10", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();

      expect(loads(server)).toBe(3);
    });

    it("builds no fork from the tab for a chat whose load is refused", async () => {
      const { el, server } = await opened();
      const tab = (el.conversationStore as RemoteConversationStore).local as SessionStorageStore;
      tab.saveFork("t4", { run: "r0", first: "u-r6" });
      endServerRun(server);
      server.loadAnswers.push(() => json(503, {}));
      await way.look(server, 1);
      server.starts.push(() => sse(finishedRun("r10", "the reply", "t4")));
      composerSend(el, "And another");
      await settle();

      expect(server.starts_()).toHaveLength(1);
      expect(loads(server)).toBe(2);
    });

    it("draws a run a restore found going whose replay failed, once it is over", async () => {
      quietAgentErrors();
      const { el, server } = mount(way.attrs);
      server.stored.set("t4", [{ id: "u-r6", role: "user", content: "First question" }]);
      server.running.add("t4");
      server.pages.set("t4", SERVER_RUN_PAGE);
      server.replays.push(() => json(503, {}));
      await el.switchThread("t4");
      await settle();
      expect(replays(server)).toHaveLength(1);
      endServerRun(server);
      await way.look(server, 1);

      expect(transcriptText(el)).toContain("The report is in");
    });
  },
);

describe("a host's own store under a chat that follows", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["answers null", (): Promise<null> => Promise.resolve(null)],
    ["rejects", (): Promise<null> => Promise.reject(new Error("offline"))],
  ])("keeps the transcript when its load %s, and draws at a later check", async (_, nothing) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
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
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { el, server } = mount();
    endServerRun(server, "r6", "the first answer");
    await el.switchThread("t4");
    await settle();
    const asked = server.calls.length;
    endServerRun(server);
    await vi.advanceTimersByTimeAsync(20000);
    await settle();
    vi.useRealTimers();

    expect(server.calls.length).toBe(asked);
    expect(transcriptText(el)).not.toContain("The report is in");
  });
});

describe("data-poll-runs", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("joins a run the server started on the thread on screen, with no thread watch", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { el, server } = mount({ "data-detach-runs": "", "data-poll-runs": "" });
    await openThenWake(el, server);
    await vi.advanceTimersByTimeAsync(5000);
    await settle();

    expect(server.threadList).toBeNull();
    expect(replays(server).map((call) => call.url)).toEqual(["/agent/threads/t4/events/?after=0"]);
    expect(answers(el)).toBe(2);
  });

  it("is not joined while the chat drives its own run, nor once that run ended and still runs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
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
    vi.useFakeTimers({ shouldAdvanceTime: true });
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
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { el, server } = mount({ "data-detach-runs": "", "data-poll-runs": "" });
    await settle();
    await vi.advanceTimersByTimeAsync(10000);
    await settle();

    expect(server.to("events/")).toEqual([]);
    expect(el.running).toBe(false);
  });

  it("stops when the attribute is removed or the element leaves the page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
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

/** How the server said `t4` stood at one point of the recorded run that waits. */
type Standing =
  | typeof resumed.before
  | typeof resumed.parked
  | typeof resumed.running
  | typeof resumed.after;

/** From now on the server answers about `t4` as it did at `at`. */
function stand(server: Server, at: Standing): void {
  server.running.add("t4");
  server.listing = [at.row];
  server.pages.set("t4", at.page.body);
  server.stored.set("t4", at.detail.body.messages);
}

/** Every call the page is told of outside a run's end, by name and side, one list an event. */
function missed(el: AgUiChat): MissedCallsDetail[] {
  const heard: MissedCallsDetail[] = [];
  el.addEventListener(MISSED_CALLS_EVENT, (event) =>
    heard.push((event as CustomEvent<MissedCallsDetail>).detail),
  );
  return heard;
}

function names(heard: readonly { readonly tools: readonly ToolRun[] }[]): string[] {
  return heard.flatMap(({ tools }) => tools.map(({ name }) => name));
}

/** `t4` once the resumed run waits in turn, on a call of its own: the recorded rows, renamed. */
function parkedAgain(): Standing {
  const { row, page, detail } = JSON.parse(
    JSON.stringify(resumed.parked)
      .replaceAll("call-2", "call-9")
      .replaceAll("delete_invoice", "send_email")
      .replaceAll('"r7"', '"r8"'),
  ) as typeof resumed.parked;
  const { messages } = resumed.after.detail.body;
  const answered = messages.findIndex((message) => message.toolCallId === "call-2") + 1;
  const [asked] = detail.body.messages.slice(-1);
  return {
    row: { ...row, updated_at: "2026-01-01T00:00:02.000000+00:00" },
    page,
    detail: {
      ...detail,
      body: {
        ...detail.body,
        messages: [...messages.slice(0, answered), { ...asked, id: "id-8" }],
      },
    },
  } as Standing;
}

function emailButton(el: AgUiChat): HTMLButtonElement | null {
  return shadow(el).querySelector<HTMLButtonElement>(
    '[data-tool-name="send_email"] .approval-btn--approve',
  );
}

/** The ways a chat follows, each looking at the thread as the server now lists it. */
const LOOKING = [
  {
    by: "data-thread-status=stream",
    attrs: { "data-detach-runs": "", "data-thread-status": "stream" },
    look: async (server: Server, etag: string): Promise<void> => {
      listRow(server, server.listing[0], etag);
      await settle();
    },
  },
  {
    by: "data-thread-status=poll",
    attrs: { "data-detach-runs": "", "data-thread-status": "poll" },
    look: poll,
  },
  { by: "data-poll-runs", attrs: { "data-detach-runs": "", "data-poll-runs": "" }, look: poll },
  { by: "checkRuns()", attrs: { "data-detach-runs": "" }, look: check },
];

describe.each(LOOKING)("a run that waits for an approval, under $by", (way) => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** A chat that opened `t4` as it stood at `at`, with what its page has heard since. */
  async function opened(at: Standing): Promise<{
    el: AgUiChat;
    server: Server;
    ends: RunFinishedDetail[];
    calls: MissedCallsDetail[];
  }> {
    const { el, server } = mount(way.attrs);
    const ends = finishes(el);
    const calls = missed(el);
    stand(server, at);
    await el.switchThread("t4");
    await settle();
    return { el, server, ends, calls };
  }

  /** The same, with the run found waiting by a look after the thread was opened at rest. */
  async function foundWaiting(): Promise<Awaited<ReturnType<typeof opened>>> {
    const chat = await opened(resumed.before);
    await way.look(chat.server, "e1");
    stand(chat.server, resumed.parked);
    await way.look(chat.server, "e2");
    expect(approveButton(chat.el)).not.toBeNull();
    return chat;
  }

  it("tells the page what the run did before it waited, once, and not what an ended run did", async () => {
    const { server, ends, calls } = await foundWaiting();
    await way.look(server, "e3");

    expect(calls).toEqual([{ threadId: "t4", tools: [{ name: "add_note", side: "server" }] }]);
    expect(ends).toEqual([]);
  });

  it("tells the page the same of a run already waiting when its thread is opened", async () => {
    const { el, server, ends, calls } = await opened(resumed.parked);
    await way.look(server, "e1");

    expect(approveButton(el)).not.toBeNull();
    expect(names(calls)).toEqual(["add_note"]);
    expect(ends).toEqual([]);
  });

  it("tells the page the same of a run that waits on what this chat cannot offer", async () => {
    const chat = await opened(resumed.before);
    stand(chat.server, resumed.parked);
    chat.server.listing = [{ ...resumed.parked.row, interrupts: [] }];
    await way.look(chat.server, "e1");
    await way.look(chat.server, "e2");

    expect(approveButton(chat.el)).toBeNull();
    expect(chat.el.running).toBe(false);
    expect(names(chat.calls)).toEqual(["add_note"]);
    expect(chat.ends).toEqual([]);
  });

  it("tells the page of the call approved here, beside the run's end", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(el)?.click();
    await settle();
    stand(server, resumed.after);
    await way.look(server, "e3");

    expect(server.starts_()[0]?.["resume"]).toEqual(resumed.resumeSent);
    expect(ends).toEqual([
      {
        threadId: "t4",
        tools: [{ name: "send_receipt", side: "server" }],
        invalidated: [],
        outcome: "completed",
      },
    ]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("takes an approval answered elsewhere off the chat once its run is over", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    await way.look(server, "e3");
    await way.look(server, "e4");

    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(false);
    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(transcriptText(el)).not.toContain("Stopped");
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({ outcome: "completed", tools: [{ name: "send_receipt" }] });
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("follows the run an answer given elsewhere resumed", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.running);
    let replay: Live | undefined;
    const cut = resumed.resumedReplay.indexOf("id: 9\n");
    server.replays.push((init) => {
      replay = live(init, resumed.resumedReplay.slice(0, cut));
      return replay.response;
    });
    await way.look(server, "e3");

    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(true);
    expect(ends).toEqual([]);
    replay?.push(resumed.resumedReplay.slice(cut));
    replay?.end();
    await settle();
    stand(server, resumed.after);
    await way.look(server, "e4");

    expect(el.running).toBe(false);
    expect(ends).toHaveLength(1);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("keeps the approval while what the run waits on cannot be asked", async () => {
    const { el, server, ends } = await foundWaiting();
    stand(server, resumed.after);
    const answer = server.handle;
    let refuse = true;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
      refuse && url === THREADS && new Headers(init?.headers).get("accept") !== "text/event-stream"
        ? json(503, {})
        : answer(url, init),
    );
    await way.look(server, "e3");
    expect(approveButton(el)).not.toBeNull();
    expect(el.running).toBe(true);
    expect(ends).toEqual([]);

    refuse = false;
    await way.look(server, "e4");
    expect(approveButton(el)).toBeNull();
    expect(ends).toHaveLength(1);
  });

  it("reports one end for a run stopped here after it was approved elsewhere", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.running);
    void el.stop();
    await settle();
    expect(ends).toEqual([{ threadId: "t4", tools: [], invalidated: [], outcome: "stopped" }]);

    await way.look(server, "e3");
    expect(el.running).toBe(false);
    stand(server, resumed.after);
    await way.look(server, "e4");
    await way.look(server, "e5");

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends).toHaveLength(1);
    expect(names(calls)).toEqual(["add_note", "delete_invoice", "send_receipt"]);
  });

  it("reports one end when the answer given here comes after one given elsewhere", async () => {
    quietAgentErrors();
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    const { status, body } = resumed.answeredAfter;
    server.starts.push(() => json(status, body));
    approveButton(el)?.click();
    await settle();
    expect(ends.map(({ outcome }) => outcome)).toEqual(["failed"]);
    await way.look(server, "e3");

    expect(ends).toHaveLength(1);
    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(names(calls)).toEqual(["add_note", "delete_invoice", "send_receipt"]);
  });

  it("takes an approval the chat's own run asked for off the chat, and lists its calls once", async () => {
    const { el, server, ends, calls } = await opened(resumed.before);
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    expect(approveButton(el)).not.toBeNull();
    stand(server, resumed.parked);
    await way.look(server, "e1");
    expect(approveButton(el)).not.toBeNull();
    stand(server, resumed.after);
    await way.look(server, "e2");
    await way.look(server, "e3");

    expect(approveButton(el)).toBeNull();
    expect(el.running).toBe(false);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("lists every call of the chat's own run once when it was the first on its thread", async () => {
    const { el, server } = mount(way.attrs);
    const ends = finishes(el);
    const calls = missed(el);
    await el.switchThread("t4");
    await settle();
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    stand(server, resumed.parked);
    await way.look(server, "e1");
    stand(server, resumed.after);
    // As recorded, without the run before this one.
    const { messages } = resumed.after.detail.body;
    server.stored.set("t4", messages.slice(messages.findIndex(({ id }) => id === "u-r7")));
    await way.look(server, "e2");
    await way.look(server, "e3");

    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("follows the run an answer given elsewhere started, when one given here is refused for it", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.running);
    const { status, body } = resumed.answeredWhileRunning;
    server.starts.push(() => json(status, body));
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(resumed.resumedReplay);
    });
    approveButton(el)?.click();
    await settle();
    await way.look(server, "e3");

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("does not send the person's turn again when the answer to its approval is refused so", async () => {
    const { el, server, ends, calls } = await opened(resumed.before);
    server.starts.push(() => sse(resumed.parkedRun));
    void el.sendMessage("Please delete invoice 7");
    await settle();
    stand(server, resumed.running);
    const { status, body } = resumed.answeredWhileRunning;
    server.starts.push(
      () => json(status, body),
      () => sse(finishedRun("r9", "deleted once more", "t4")),
    );
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(resumed.resumedReplay);
    });
    approveButton(el)?.click();
    await settle();
    await way.look(server, "e1");

    expect(server.starts_()).toHaveLength(2);
    expect(el.running).toBe(false);
    expect(count(el, "Please delete invoice 7")).toBe(1);
    expect(count(el, "the receipt is sent.")).toBe(1);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect([...names(ends), ...names(calls)].sort()).toEqual([
      "add_note",
      "delete_invoice",
      "send_receipt",
    ]);
  });

  it.each([
    ["found waiting", resumed.parked],
    ["of its own", resumed.before],
  ])("sends a later message a run holds up, after an approval of a run %s", async (_, at) => {
    quietAgentErrors();
    const { el, server } = await opened(at);
    if (at === resumed.before) {
      server.starts.push(() => sse(resumed.parkedRun));
      void el.sendMessage("Please delete invoice 7");
      await settle();
    }
    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(el)?.click();
    await settle();
    expect(el.running).toBe(false);
    stand(server, resumed.after);
    const before = server.starts_().length;
    server.starts.push(
      () => json(409, { error: "busy", thread_id: "t4", run_id: "r12" }),
      () => sse(finishedRun("r13", "the next answer", "t4")),
    );
    server.replays.push(() => sse(finishedRun("r12", "a run of the server's", "t4")));
    void el.sendMessage("and now this");
    await settle();
    await releaseWait();

    expect(server.starts_().slice(before).map(lastUserTurn)).toEqual([
      "and now this",
      "and now this",
    ]);
    expect(transcriptText(el)).toContain("the next answer");
  });

  it("goes by the answer given here when one given elsewhere is still being looked for", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    const load = server.holdLoad("t4");
    await way.look(server, "e3");
    expect(approveButton(el)).not.toBeNull();
    let run: Live | undefined;
    server.starts.push((init) => {
      run = live(init, "");
      return run.response;
    });
    approveButton(el)?.click();
    // The load answers before the run says that it started, with what it had stored by then.
    server.stored.set("t4", resumed.running.detail.body.messages);
    load();
    await settle();
    run?.push(resumed.resumedRun);
    run?.end();
    await settle();
    expect(count(el, "the receipt is sent.")).toBe(1);
    stand(server, resumed.after);
    await way.look(server, "e4");

    expect(count(el, "the receipt is sent.")).toBe(1);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(ends)).toEqual(["send_receipt"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("is drawn to its end when Stop is pressed while its thread loads", async () => {
    const { el, server, ends } = await foundWaiting();
    stand(server, resumed.after);
    const load = server.holdLoad("t4");
    await way.look(server, "e3");
    void el.stop();
    load();
    await settle();

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(ends.map(({ outcome }) => outcome)).toEqual(["stopped"]);
  });

  it("offers the next approval of a run answered elsewhere, which Stop then ends", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, parkedAgain());
    await way.look(server, "e3");
    await way.look(server, "e4");

    expect(approveButton(el)).toBeNull();
    expect(emailButton(el)).not.toBeNull();
    expect(el.running).toBe(true);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
    expect(ends).toEqual([]);
    void el.stop();
    await settle();

    expect(el.running).toBe(false);
    expect(emailButton(el)?.disabled).toBe(true);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["stopped"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("lists what a run found over did at its end alone, and nothing from before it", async () => {
    const { server, ends, calls } = await opened(resumed.before);
    await way.look(server, "e1");
    stand(server, resumed.after);
    await way.look(server, "e2");

    expect(names(ends)).toEqual(["add_note", "delete_invoice", "send_receipt"]);
    expect(calls).toEqual([]);
  });

  it("reports the end of a run that was going when it was found, and over once drawn", async () => {
    const { el, server, ends, calls } = await foundWaiting();
    stand(server, resumed.after);
    server.probeAnswers.push(() => json(200, resumed.running.page.body));
    await way.look(server, "e3");
    await way.look(server, "e4");

    expect(approveButton(el)).toBeNull();
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed"]);
    expect(names(calls)).toEqual(["add_note", "delete_invoice"]);
  });

  it("reports the end of a run found over when the next one is going once it is drawn", async () => {
    const { el, server, ends } = await foundWaiting();
    stand(server, resumed.after);
    server.probeAnswers.push(() => json(200, resumed.after.page.body));
    server.pages.set("t4", { ...resumed.running.page.body, run_id: "r9" });
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(finishedRun("r9", "And the next.", "t4"));
    });
    await way.look(server, "e3");

    expect(transcriptText(el)).toContain("And the next.");
    expect(names(ends.slice(0, 1))).toEqual(["send_receipt"]);
    expect(ends.map(({ outcome }) => outcome)).toEqual(["completed", "completed"]);
  });

  it("sends the answer to that next approval alone", async () => {
    const { el, server } = await foundWaiting();
    stand(server, parkedAgain());
    await way.look(server, "e3");
    server.starts.push(() => sse(finishedRun("r9", "All sent.", "t4")));
    emailButton(el)?.click();
    await settle();

    expect(server.starts_().map((body) => body["resume"])).toEqual([
      [{ interruptId: "int-call-9", status: "resolved", payload: { approved: true } }],
    ]);
    expect(transcriptText(el)).toContain("All sent.");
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

describe("a call that a run's end and the event for missed calls could both list", () => {
  /** Up to the frame before `id`, and the rest: call-3's result is frame 8. */
  function replayCut(id: number): [string, string] {
    const at = resumed.resumedReplay.indexOf(`id: ${id}\n`);
    return [resumed.resumedReplay.slice(0, at), resumed.resumedReplay.slice(at)];
  }

  /** What the page hears of `el`, in order: each event's kind and the calls it lists. */
  function heardBy(el: AgUiChat, heard: string[] = []): string[] {
    el.addEventListener(RUN_FINISHED_EVENT, (event) => {
      const { outcome, tools } = (event as CustomEvent<RunFinishedDetail>).detail;
      heard.push(`${outcome}: ${tools.map(({ name }) => name).join(" ")}`);
    });
    el.addEventListener(MISSED_CALLS_EVENT, (event) => {
      const { tools } = (event as CustomEvent<MissedCallsDetail>).detail;
      heard.push(`missed: ${tools.map(({ name }) => name).join(" ")}`);
    });
    return heard;
  }

  /** A chat following the resumed run, held just before frame `id`. */
  async function joinedUpTo(
    id: number,
    attrs: Record<string, string> = { "data-detach-runs": "" },
  ): Promise<{ el: AgUiChat; server: Server; heard: string[]; replay: () => Live }> {
    const { el, server } = mount(attrs);
    const heard = heardBy(el);
    stand(server, resumed.running);
    let replay: Live | undefined;
    server.replays.push((init) => {
      replay = live(init, replayCut(id)[0]);
      return replay.response;
    });
    await el.switchThread("t4");
    await settle();
    expect(el.running).toBe(true);
    return { el, server, heard, replay: () => replay as Live };
  }

  /** The run goes on to its end, and its log is replayed from the start to whoever joins it. */
  function goesOnToItsEnd(server: Server): void {
    server.replays.push(() => {
      stand(server, resumed.after);
      return sse(resumed.resumedReplay);
    });
  }

  /** The page is loaded again: a new element, with the storage the tab had at that moment. */
  async function reload(el: AgUiChat, heard: string[]): Promise<AgUiChat> {
    const stored = Object.entries(sessionStorage);
    const next = el.cloneNode() as AgUiChat;
    vi.spyOn(el, "dispatchEvent").mockReturnValue(true);
    el.remove();
    await settle();
    sessionStorage.clear();
    for (const [key, value] of stored) {
      sessionStorage.setItem(key, value);
    }
    heardBy(next, heard);
    document.body.appendChild(next);
    await settle();
    return next;
  }

  const EARLIER = "missed: add_note delete_invoice";

  it("is listed once when its thread is left and opened again while the run goes on", async () => {
    const { el, server, heard } = await joinedUpTo(9);
    await el.switchThread("t2");
    await settle();
    goesOnToItsEnd(server);
    await el.switchThread("t4");
    await settle();

    expect(heard).toEqual(["stopped: send_receipt", EARLIER, "completed: "]);
    const cards = [...shadow(el).querySelectorAll("[data-tool-name]")];
    expect(cards.map((card) => card.getAttribute("data-tool-name"))).toEqual([
      "look_up",
      "add_note",
      "delete_invoice",
      "send_receipt",
    ]);
  });

  it("is drawn again as the live one, with the reasoning before it over", async () => {
    const { el, server } = await joinedUpTo(9);
    await el.switchThread("t2");
    await settle();
    const thinks = [
      { type: "REASONING_START", messageId: "think" },
      { type: "REASONING_MESSAGE_START", messageId: "think", role: "reasoning" },
      { type: "REASONING_MESSAGE_CONTENT", messageId: "think", delta: "The receipt is next." },
    ];
    const [first, rest] = replayCut(2);
    const thought = thinks.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
    const upTo = rest.slice(0, rest.indexOf("id: 8\n"));
    server.replays.push((init) => live(init, first + thought + upTo).response);
    await el.switchThread("t4");
    await settle();

    const root = shadow(el);
    expect(root.querySelector('[data-tool-name="send_receipt"]')).not.toBeNull();
    expect(root.querySelector(".thoughts")?.hasAttribute("data-streaming")).toBe(false);
    expect(root.querySelector(".pending")).toBeNull();
  });

  it("is listed once when the element is taken out and put back while the run goes on", async () => {
    const { el, server, heard } = await joinedUpTo(9);
    el.remove();
    await settle();
    goesOnToItsEnd(server);
    document.body.appendChild(el);
    await settle();

    expect(heard).toEqual(["stopped: send_receipt", EARLIER, "completed: "]);
  });

  it("is listed once when the page is loaded again before the run's end", async () => {
    const { el, server, heard } = await joinedUpTo(9);
    goesOnToItsEnd(server);
    await reload(el, heard);

    expect(heard).toEqual(["completed: send_receipt", EARLIER]);
  });

  it("is listed once when the page is loaded again after the chat lost the run", async () => {
    quietAgentErrors();
    const { el, server, heard, replay } = await joinedUpTo(9);
    replay().end();
    await settle();
    goesOnToItsEnd(server);
    await reload(el, heard);

    expect(heard).toEqual(["failed: send_receipt", EARLIER, "completed: "]);
  });

  it("is listed once when the page is loaded again while the run waits", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.parked);
    await el.switchThread("t4");
    await settle();
    expect(heard).toEqual(["missed: add_note"]);
    const next = await reload(el, heard);
    expect(approveButton(next)).not.toBeNull();
    expect(heard).toEqual(["missed: add_note"]);

    server.starts.push(() => sse(resumed.resumedRun));
    approveButton(next)?.click();
    await settle();
    expect(heard.slice(1)).toEqual(["completed: send_receipt", "missed: delete_invoice"]);
  });

  it("is listed when the run made it after the chat lost its stream part way", async () => {
    quietAgentErrors();
    const { el, server, heard, replay } = await joinedUpTo(5);
    replay().end();
    await settle();
    expect(heard).toEqual(["failed: ", EARLIER]);
    await check();
    expect(heard).toHaveLength(2);
    stand(server, resumed.after);
    await check();
    await check();

    expect(transcriptText(el)).toContain("the receipt is sent.");
    expect(heard).toEqual(["failed: ", EARLIER, "missed: send_receipt"]);
  });

  it("is listed again once it ran, when a run cut off listed it while it was open", async () => {
    quietAgentErrors();
    const { server, heard, replay } = await joinedUpTo(8);
    replay().end();
    await settle();
    stand(server, resumed.after);
    await check();

    expect(heard).toEqual(["failed: send_receipt", EARLIER, "missed: send_receipt"]);
  });

  it("is listed again when the chat lost its own run on it, and joined the one that went on", async () => {
    quietAgentErrors();
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    const { parkedRun } = resumed;
    server.starts.push(() =>
      sse(parkedRun.slice(0, parkedRun.indexOf('data: {"type":"TOOL_CALL_RESULT"'))),
    );
    void el.sendMessage("Please delete invoice 7");
    await settle();
    expect(heard).toEqual(["failed: add_note"]);
    stand(server, resumed.running);
    goesOnToItsEnd(server);
    await check();

    expect(heard.slice(1)).toEqual(["completed: send_receipt", EARLIER]);
  });

  it.each([
    ["as its thread was opened", 0],
    ["by a check, its thread opened with no word of it", 1],
  ])(
    "is listed when it ran before a wait answered elsewhere, of a run joined %s",
    async (_, unknown) => {
      const { el, server } = mount();
      const heard = heardBy(el);
      stand(server, resumed.running);
      const { parkedRun } = resumed;
      // The recorded wait, as the resumed run's own.
      const waits = parkedRun
        .slice(
          parkedRun.indexOf('data: {"type":"TOOL_CALL_START","timestamp":0,"toolCallId":"call-2"'),
        )
        .replaceAll("call-2", "call-9")
        .replaceAll("delete_invoice", "send_email")
        .replaceAll("id-6", "id-8")
        .replaceAll('"r7"', '"r8"');
      server.replays.push(() => sse(replayCut(5)[0] + waits));
      server.probeAnswers.push(...Array.from({ length: unknown }, () => () => json(503, {})));
      await el.switchThread("t4");
      await settle();
      await check();
      expect(emailButton(el)).not.toBeNull();
      stand(server, resumed.after);
      server.pages.set("t4", { ...resumed.after.page.body, run_id: "r9" });
      await check();

      expect(emailButton(el)).toBeNull();
      expect(heard).toEqual(["completed: send_receipt", EARLIER]);
    },
  );

  it("is listed again once it ran, when leaving its thread listed it while it was open", async () => {
    const { el, server, heard } = await joinedUpTo(8);
    await el.switchThread("t2");
    await settle();
    goesOnToItsEnd(server);
    await el.switchThread("t4");
    await settle();

    expect(heard).toEqual(["stopped: send_receipt", EARLIER, "completed: send_receipt"]);
  });

  it("is not drawn in the thread opened since by a stream that outlived its own", async () => {
    const { el, server } = await joinedUpTo(9);
    await el.switchThread("t2");
    await settle();
    let replay: Live | undefined;
    server.replays.push(() => {
      // No signal, so leaving the thread does not end it.
      replay = live(undefined, replayCut(5)[0]);
      return replay.response;
    });
    await el.switchThread("t4");
    await settle();
    await el.switchThread("t2");
    await settle();
    replay?.push(replayCut(5)[1]);
    replay?.end();
    await settle();

    expect(shadow(el).querySelectorAll("[data-tool-name]")).toHaveLength(0);
  });

  it("is listed when the thread was opened with no word of its run, which is found going", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.running);
    server.probeAnswers.push(() => json(503, {}));
    await el.switchThread("t4");
    await settle();
    expect(heard).toEqual([]);
    goesOnToItsEnd(server);
    await check();

    expect(heard).toEqual(["completed: send_receipt", EARLIER]);
  });

  it("is in no event when the thread was opened with no word of its run, which is found over", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.after);
    server.probeAnswers.push(() => json(503, {}));
    await el.switchThread("t4");
    await settle();
    await check();

    expect(loads(server)).toBe(2);
    expect(heard).toEqual([]);
  });

  it("is in no event when a Retry follows a turn that came after it", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.after);
    await el.switchThread("t4");
    await settle();
    server.starts.push(() => sse(finishedRun("r9", "Not this time.", "t4")));
    expect(await el.retryLastTurn()).toBe(true);
    await settle();

    expect(heard).toEqual(["completed: "]);
  });

  it("is in no event when a run with no turn of a person's follows the one that made it", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.before);
    await el.switchThread("t4");
    await settle();
    server.starts.push(() => sse(finishedRun("r9", "All closed.", "t4")));
    await el.run({ forwardedProps: { action: "close" } });
    await settle();

    expect(heard).toEqual(["completed: "]);
  });

  it("is in no event when its run ended before the thread was opened", async () => {
    const { el, server } = mount();
    const heard = heardBy(el);
    stand(server, resumed.after);
    await el.switchThread("t4");
    await settle();
    await check();
    server.starts.push(() => sse(finishedRun("r9", "anything else?", "t4")));
    await el.sendMessage("Thanks");
    await settle();

    expect(heard).toEqual(["completed: "]);
  });

  describe("when the person signed in changes", () => {
    /** A chat of `ada`'s whose page was told of the call made before the wait. */
    async function told(attrs: Record<string, string>): Promise<{
      el: AgUiChat;
      server: Server;
      heard: string[];
    }> {
      const { el, server } = mount({ "data-detach-runs": "", ...attrs });
      const heard = heardBy(el);
      stand(server, resumed.parked);
      await el.switchThread("t4");
      await settle();
      expect(heard).toEqual(["missed: add_note"]);
      heard.length = 0;
      return { el, server, heard };
    }

    const kept = (): [string, string][] =>
      Object.entries(sessionStorage).filter(([key]) => key.includes("told-calls"));

    it("hides none from the next one, and keeps none of the last one's", async () => {
      const { el, heard } = await told({ "user-key": "ada" });
      expect(kept()).toHaveLength(1);
      el.setAttribute("user-key", "grace");
      await settle();
      expect(kept()).toEqual([]);
      heard.length = 0;
      await el.switchThread("t4");
      await settle();

      expect(heard).toEqual(["missed: add_note"]);
      expect(kept().map(([key]) => key)).toEqual([expect.stringContaining("#grace")]);
    });

    it("hides none from someone else the page is loaded for", async () => {
      const { el, heard } = await told({ "user-key": "ada" });
      const other = el.cloneNode() as AgUiChat;
      el.remove();
      await settle();
      other.setAttribute("user-key", "grace");
      heardBy(other, heard);
      heard.length = 0;
      document.body.appendChild(other);
      await other.switchThread("t4");
      await settle();

      expect(heard).toEqual(["missed: add_note"]);
    });

    it("keeps nothing a run of the last one's says once the next one is there", async () => {
      const { el, server, heard } = await joinedUpTo(9, {
        "data-detach-runs": "",
        "user-key": "ada",
      });
      server.running.clear();
      server.stored.clear();
      el.setAttribute("user-key", "grace");
      await settle();

      expect(heard).toEqual(["stopped: send_receipt", EARLIER]);
      expect(kept()).toEqual([]);
    });

    it("lists none twice to someone whose key came after the page", async () => {
      const { el, heard } = await told({});
      el.setAttribute("user-key", "ada");
      await el.switchThread("t4");
      await settle();
      expect(approveButton(el)).not.toBeNull();
      expect(heard).toEqual([]);
      expect(kept().map(([key]) => key)).toEqual([expect.stringContaining("#ada")]);

      // The same again: the page is loaded without the key, which then comes.
      const next = el.cloneNode() as AgUiChat;
      next.removeAttribute("user-key");
      el.remove();
      await settle();
      heardBy(next, heard);
      document.body.appendChild(next);
      await settle();
      heard.length = 0;
      next.setAttribute("user-key", "ada");
      await next.switchThread("t4");
      await settle();
      expect(approveButton(next)).not.toBeNull();
      expect(heard).toEqual([]);
    });
  });
});
