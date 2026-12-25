/**
 * A server that keeps a run going after its client leaves (`data-detach-runs`, django-ag-ui
 * 0.82.0+), as a stubbed `fetch` answering with the bodies `scripts/record_detached_fixture.py`
 * recorded from a real mount: the live stream a client left, the run log's JSON page and SSE
 * replay, the `409` a second start gets, and the cancel route.
 */

import recorded from "../fixtures/detached_runs.json";

export const THREADS = "/agent/threads/";

export interface Call {
  readonly url: string;
  readonly method: string;
  readonly init: RequestInit | undefined;
}

/** A stream the test feeds frame by frame, erroring as a browser does when its request is aborted. */
export interface Live {
  readonly response: Response;
  push(text: string): void;
  end(): void;
}

export function live(init: RequestInit | undefined, head: string): Live {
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

export function sse(body: string): Response {
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The recorded replay, cut after its streamed text so a test can hold the run open there. */
export function replayHalves(): [string, string] {
  const full = recorded.replayFromStart;
  const cut = full.indexOf("TEXT_MESSAGE_END");
  const at = full.lastIndexOf("\n\n", cut) + 2;
  return [full.slice(0, at), full.slice(at)];
}

/** A fresh run the server streams to its end: a start, one answer, a finish. */
export function finishedRun(runId: string, text: string, threadId = "t1"): string {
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
export class Server {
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
