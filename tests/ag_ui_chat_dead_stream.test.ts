import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { RunErrorDetail } from "../src/core/events/run_error_detail.js";
import type { RunFinishedDetail } from "../src/core/events/run_finished_detail.js";
import recorded from "./fixtures/detached_runs.json";
import queued from "./fixtures/queued_start.json";

/** django-ag-ui's `_HEARTBEAT_COMMENT` (agent/heartbeat_stream.py), sent while a run is quiet. */
const HEARTBEAT = ": django-ag-ui heartbeat\n\n";
const THREADS = "/agent/threads/";
/** The limit every watched test sets: `data-stall-seconds="0.2"`, wide enough for a loaded runner. */
const LIMIT_MS = 200;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A stream the test feeds, beating a heartbeat every 20 ms until it ends or errors. */
interface Live {
  readonly response: Response;
  push(text: string): void;
  end(): void;
}

function live(init: RequestInit | undefined, head: string): Live {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const push = (text: string): void => {
    try {
      controller.enqueue(encoder.encode(text));
    } catch {
      clearInterval(beat);
    }
  };
  const beat = setInterval(() => push(HEARTBEAT), 20);
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      c.enqueue(encoder.encode(head));
    },
    cancel() {
      clearInterval(beat);
    },
  });
  init?.signal?.addEventListener("abort", () => {
    clearInterval(beat);
    try {
      controller.error(new DOMException("The operation was aborted.", "AbortError"));
    } catch {
      // Already closed.
    }
  });
  return {
    response: new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    push,
    end: () => {
      clearInterval(beat);
      controller.close();
    },
  };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** A recorded stream cut before its message ends, so the run is held open there. */
function head(stream: string): string {
  const at = stream.lastIndexOf("\n\n", stream.indexOf("TEXT_MESSAGE_END")) + 2;
  return stream.slice(0, at);
}

class Server {
  readonly calls: { url: string; init: RequestInit | undefined }[] = [];
  readonly running = new Set<string>();
  readonly starts: ((init: RequestInit | undefined) => Response)[] = [];
  readonly replays: ((init: RequestInit | undefined) => Response)[] = [];

  handle = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    this.calls.push({ url, init });
    if (url === "/agent/") {
      const next = this.starts.shift();
      if (next === undefined) {
        throw new Error("no start answer queued");
      }
      return next(init);
    }
    if (url === THREADS) {
      return json(200, { threads: [] });
    }
    const match = /^\/agent\/threads\/([^/]+)\/(events\/)?(\?.*)?$/.exec(url);
    const [, thread = "", route, query = ""] = match ?? [];
    if (route === "events/" && query.includes("limit=1")) {
      return this.running.has(thread)
        ? json(200, recorded.probeRunning.body)
        : json(404, recorded.probeNeverRan.body);
    }
    if (route === "events/") {
      const next = this.replays.shift();
      if (next === undefined) {
        throw new Error("no replay queued");
      }
      return next(init);
    }
    return json(200, { messages: [] });
  };

  replayed(): string[] {
    return this.calls
      .filter((call) => call.url.includes("/events/") && !call.url.includes("limit"))
      .map((call) => call.url);
  }
}

function mount(attrs: Record<string, string>): { el: AgUiChat; server: Server } {
  const server = new Server();
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  return { el, server };
}

const WATCHED = { "data-stall-seconds": String(LIMIT_MS / 1000) };
const DETACHED_WATCHED = { "data-detach-runs": "", ...WATCHED };

function finished(el: AgUiChat): RunFinishedDetail[] {
  const seen: RunFinishedDetail[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    seen.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  return seen;
}

function failedText(el: AgUiChat): string {
  return el.shadowRoot?.querySelector(".message-failed-text")?.textContent?.trim() ?? "";
}

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** A run POST answered by a live stream: the recorded start, then heartbeats only. */
function startHeld(server: Server, opening = recorded.liveUntilDetach): { stream(): Live } {
  let stream: Live | undefined;
  server.starts.push((init) => {
    server.running.add("t1");
    stream = live(init, opening);
    return stream.response;
  });
  return {
    stream: () => {
      if (stream === undefined) {
        throw new Error("the run never started");
      }
      return stream;
    },
  };
}

const STALLED = {
  outcome: "failed",
  error: { message: `the run's stream sent no event for ${LIMIT_MS} ms`, code: "stalled" },
};

describe("data-stall-seconds on <ag-ui-chat>", () => {
  it("fails a run whose stream sends only heartbeats after RUN_STARTED, once the limit passes", async () => {
    const { el, server } = mount(WATCHED);
    const seen = finished(el);
    startHeld(server);
    void el.sendMessage("Tell me the rest");
    await wait(LIMIT_MS * 3);

    expect(el.running).toBe(false);
    expect(seen).toEqual([expect.objectContaining(STALLED)]);
    expect(failedText(el)).toContain("The response stopped arriving.");
  });

  it("hands formatRunError the code stalled", async () => {
    const { el, server } = mount(WATCHED);
    const formatted: RunErrorDetail[] = [];
    el.formatRunError = (detail) => {
      formatted.push(detail);
      return "Host words";
    };
    startHeld(server);
    void el.sendMessage("Tell me the rest");
    await wait(LIMIT_MS * 3);

    expect(formatted).toEqual([STALLED.error]);
    expect(failedText(el)).toContain("Host words");
  });

  it("fails a joined run whose replay goes quiet, and sends no cancel", async () => {
    const { el, server } = mount(DETACHED_WATCHED);
    const seen = finished(el);
    await el.switchThread("t2");
    server.running.add("t1");
    server.replays.push((init) => live(init, head(recorded.replayFromStart)).response);
    await el.switchThread("t1");
    await wait(LIMIT_MS / 2);
    expect(el.running).toBe(true);
    await wait(LIMIT_MS * 3);

    expect(server.replayed()).toEqual(["/agent/threads/t1/events/?after=0"]);
    expect(el.running).toBe(false);
    expect(seen).toEqual([expect.objectContaining(STALLED)]);
    expect(failedText(el)).toContain("The response stopped arriving.");
    expect(server.calls.filter((call) => call.url.includes("cancel"))).toEqual([]);
  });

  it("fails a queued start whose followed run log goes quiet", async () => {
    const { el, server } = mount(DETACHED_WATCHED);
    const seen = finished(el);
    await el.switchThread("t1");
    server.starts.push(() => json(queued.queuedStart.status, queued.queuedStart.body));
    server.replays.push((init) => live(init, head(queued.queuedReplay)).response);
    void el.sendMessage("Queue this one");
    await wait(LIMIT_MS * 3);

    expect(server.replayed()).toEqual(["/agent/threads/t1/events/?after=0"]);
    expect(el.running).toBe(false);
    expect(seen).toEqual([expect.objectContaining(STALLED)]);
  });
});

describe("guards around data-stall-seconds", () => {
  it("watches nothing without the attribute", async () => {
    const { el, server } = mount({});
    const seen = finished(el);
    const held = startHeld(server);
    void el.sendMessage("Tell me the rest");
    await wait(LIMIT_MS * 3);

    expect(el.running).toBe(true);
    expect(seen).toEqual([]);
    held.stream().end();
  });

  it("keeps a run whose events come every quarter limit going past several limits", async () => {
    const { el, server } = mount(WATCHED);
    const seen = finished(el);
    const held = startHeld(server);
    void el.sendMessage("Tell me the rest");
    for (let i = 0; i < 12; i += 1) {
      await wait(LIMIT_MS / 4);
      held
        .stream()
        .push(
          `data: ${JSON.stringify({ type: "TEXT_MESSAGE_CONTENT", messageId: "id-1", delta: "." })}\n\n`,
        );
    }

    expect(el.running).toBe(true);
    expect(seen).toEqual([]);
    held.stream().end();
  });

  it("reads data-stall-seconds again for each run, an attribute set after the client was built", async () => {
    const { el, server } = mount({});
    const seen = finished(el);
    startHeld(server);
    void el.sendMessage("Tell me the rest");
    await wait(LIMIT_MS / 2);
    await el.stop();
    el.setAttribute("data-stall-seconds", String(LIMIT_MS / 1000));
    startHeld(server);
    void el.sendMessage("And again");
    await wait(LIMIT_MS * 3);

    expect(el.running).toBe(false);
    expect(seen.map((detail) => detail.outcome)).toEqual(["stopped", "failed"]);
    expect(seen[1]).toEqual(expect.objectContaining(STALLED));
  });

  it("reports a Stop as stopped, with no failed bubble once the limit passes", async () => {
    const { el, server } = mount(WATCHED);
    const seen = finished(el);
    startHeld(server);
    void el.sendMessage("Tell me the rest");
    await wait(LIMIT_MS / 2);
    await el.stop();
    await wait(LIMIT_MS * 3);

    expect(seen.map((detail) => detail.outcome)).toEqual(["stopped"]);
    expect(el.shadowRoot?.querySelector(".message--failed")).toBeNull();
  });

  it("joins a POST stalled before RUN_STARTED at most once under data-poll-runs", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { el, server } = mount({ ...DETACHED_WATCHED, "data-poll-runs": "" });
    await el.switchThread("t1");
    startHeld(server, "");
    server.replays.push((init) => live(init, head(recorded.replayFromStart)).response);
    server.replays.push((init) => live(init, head(recorded.replayFromStart)).response);
    void el.sendMessage("Tell me the rest");
    await wait(LIMIT_MS * 3);
    expect(el.running).toBe(false);
    for (let i = 0; i < 4; i += 1) {
      await vi.advanceTimersByTimeAsync(5000);
      await wait(LIMIT_MS * 3);
    }

    expect(server.replayed()).toEqual(["/agent/threads/t1/events/?after=0"]);
  });
});
