import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import detached from "../fixtures/detached_runs.json";
import listedRows from "../fixtures/thread_status.json";

export const THREADS = "/agent/threads/";
/** The thread whose run is parked on the approval of its last call. */
export const PARKED = "t-approve";

const JSON_TYPE = { "Content-Type": "application/json" };

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_TYPE, ...headers } });
}

/** A server whose one thread waits for an approval, and whose thread list can be refused. */
export class ParkedThreadServer {
  /** Whether the thread list answers `503`. */
  listDown = false;
  /** Whether a look at the run log takes the thread list down, as a fault between two requests. */
  listDownAfterProbe = false;
  /** Whether loading the thread answers `503`. */
  loadDown = false;
  /** How long loading the thread takes, in milliseconds. */
  loadDelay = 0;
  /** What the run log says of the thread's run: a page, `null` for no run, or `down`. */
  log: { readonly runId: string; readonly status: string } | null | "down" = {
    runId: "r3",
    status: "waiting",
  };
  /** How long the run log takes to answer, in milliseconds. */
  logDelay = 0;
  /** The thread's row in the list; without a `status`, as a server with no run store lists it. */
  row: Record<string, unknown>;
  messages: readonly unknown[] = listedRows.approvalHistory;
  /** How a start is answered; the run it declares is over once it has. */
  start: (runId: string) => Response = (runId) => finished(runId);
  readonly calls: { readonly url: string; readonly body: Record<string, unknown> | null }[] = [];
  #stream: ReadableStreamDefaultController<Uint8Array> | null = null;
  #frames = 0;

  constructor() {
    this.row = { ...listedRows.listed.body.threads.find((row) => row.thread_id === PARKED) };
  }

  /** The run is over, and the list says so. */
  end(): void {
    this.log = { runId: "r3", status: "idle" };
    const idle = listedRows.listed.body.threads.find((row) => row.thread_id === "t-read");
    this.row = { ...idle, thread_id: PARKED, updated_at: "2026-02-01T00:00:00+00:00" };
  }

  handle = async (url: string, init?: RequestInit): Promise<Response> => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    this.calls.push({ url, body });
    const headers = new Headers(init?.headers);
    if (url === "/agent/") {
      return this.start(`own-${this.starts().length}`);
    }
    if (url === THREADS && headers.get("accept") === "text/event-stream") {
      return new Response(
        new ReadableStream<Uint8Array>({
          start: (controller) => {
            this.#stream = controller;
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } },
      );
    }
    if (url === THREADS) {
      const etag = `"${String(this.row["updated_at"])}-${String(this.row["status"])}"`;
      if (this.listDown) {
        return new Response(null, { status: 503 });
      }
      return headers.get("If-None-Match") === etag
        ? new Response(null, { status: 304, headers: { ETag: etag } })
        : json(200, { threads: [this.row] }, { ETag: etag });
    }
    if (url.startsWith(`${THREADS}${PARKED}/events/`)) {
      this.listDown ||= this.listDownAfterProbe;
      await new Promise((resolve) => setTimeout(resolve, this.logDelay));
      if (this.log === "down") {
        return new Response(null, { status: 503 });
      }
      return this.log === null
        ? json(404, detached.probeNeverRan.body)
        : json(200, {
            ...detached.probeParked.body,
            thread_id: PARKED,
            run_id: this.log.runId,
            status: this.log.status,
          });
    }
    if (this.loadDelay > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.loadDelay));
    }
    if (url !== `${THREADS}${PARKED}/`) {
      return new Response(null, { status: 404 });
    }
    return this.loadDown
      ? new Response(null, { status: 503 })
      : json(200, { messages: this.messages });
  };

  /** Push the list down the watch's stream, as a server does when it changed. */
  pushList(): void {
    this.#frames += 1;
    const data = JSON.stringify({ threads: [this.row] });
    this.#stream?.enqueue(new TextEncoder().encode(`id: "f${this.#frames}"\ndata: ${data}\n\n`));
  }

  /** The bodies the run endpoint was posted. */
  starts(): Record<string, unknown>[] {
    return this.calls.flatMap(({ url, body }) => (url === "/agent/" ? [body ?? {}] : []));
  }

  /** How many times the thread was loaded, and the list asked for. */
  loads(): number {
    return this.calls.filter(({ url }) => url === `${THREADS}${PARKED}/`).length;
  }

  listings(): number {
    return this.calls.filter(({ url }) => url === THREADS).length;
  }
}

/** A run of the chat's own, from its start to its end. */
function finished(runId: string): Response {
  const events = [
    { type: "RUN_STARTED", threadId: PARKED, runId },
    { type: "TEXT_MESSAGE_START", messageId: `m-${runId}`, role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: `m-${runId}`, delta: "On to the next." },
    { type: "TEXT_MESSAGE_END", messageId: `m-${runId}` },
    { type: "RUN_FINISHED", threadId: PARKED, runId },
  ];
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

/** The parked call's card, as a person reads it. */
export function parkedCard(el: AgUiChat): {
  readonly text: string;
  readonly status: string | null;
  readonly buttons: readonly string[];
} {
  const card = el.shadowRoot?.querySelector('[data-tool-name="delete_invoice"]');
  return {
    text: card?.textContent ?? "(no card)",
    status: card?.getAttribute("data-status") ?? null,
    buttons: [...(card?.querySelectorAll(".approval-btn") ?? [])].map((b) => b.textContent ?? ""),
  };
}
