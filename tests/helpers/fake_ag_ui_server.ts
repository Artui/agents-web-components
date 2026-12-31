import type { Message } from "@ag-ui/core";
import type { RunRow } from "../../src/core/run_index.js";

/** One request the element posted to start a run. */
export interface PostedRun {
  readonly path: string;
  readonly threadId: string;
  readonly messages: readonly Message[];
  readonly resume: unknown;
}

/** What the next run answers with: text, a page tool's call, an approval, or a failure. */
export type Answer =
  | { readonly text: string }
  | { readonly call: string }
  | { readonly approval: string }
  | { readonly error: string; readonly unstored?: true; readonly partial?: string }
  | { readonly refuse: number }
  | { readonly hang: true; readonly started?: true };

interface StoredRun extends RunRow {
  readonly thread_id: string;
  readonly snapshot: readonly Message[];
}

function sse(events: readonly object[]): Response {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A server that stores threads and runs as django-ag-ui 0.105 does.
 *
 * Each rule was read off a live server: an ordinary run's row is the list the client posted plus
 * the answer; a run seeded by `resume/` or `fork/` stores the named run's turns, then the posted
 * ones after the last answer among them, so seeding the thread the run came from **cuts** it there; seeding a thread that already
 * has a row of its own answers `409`; and a seeded request answering a call the snapshot does not
 * hold fails.
 */
export class FakeAgUiServer {
  readonly threads = new Map<string, readonly Message[]>();
  readonly runs: StoredRun[] = [];
  readonly posts: PostedRun[] = [];
  readonly answers: Answer[] = [];
  /** How long each run takes to finish and be stored, in milliseconds. */
  runMs = 0;
  /** Set to make every thread read fail, as an unreachable server does. */
  threadsDown = false;
  /** Set to answer every thread read, and the list, as a server that fails does. */
  threadsRefuse: (() => Response) | null = null;
  /** Set to make the run index fail. */
  runsDown = false;
  /** How long after a stopped request its run is stored, in milliseconds. */
  stoppedSaveMs = 0;
  /** Awaited by each read of one thread, to hold it open. */
  gate: Promise<void> = Promise.resolve();
  #made = 0;

  readonly fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = String(input);
    if (init?.method === "POST") {
      return this.#run(path, JSON.parse(String(init.body)), init.signal ?? null);
    }
    if (path === "/agent/runs/") {
      return this.runsDown
        ? json({ error: "down" }, 503)
        : json({ runs: this.runs.map(({ snapshot: _, ...row }) => row) });
    }
    if (this.threadsRefuse !== null) {
      await this.gate;
      return this.threadsRefuse();
    }
    if (path === "/agent/threads/") {
      return json({
        threads: [...this.threads.entries()].map(([thread_id, messages]) => ({
          thread_id,
          title: String(messages[0]?.content),
          updated_at: "2026-12-14T12:00:00+00:00",
          preview: "",
        })),
      });
    }
    const threadId = decodeURIComponent(path.slice("/agent/threads/".length, -1));
    await this.gate;
    const messages = this.threads.get(threadId);
    return messages === undefined || this.threadsDown
      ? json({ error: "not found" }, 404)
      : json({ messages });
  };

  /** Store a finished turn in `threadId`, as an earlier visit left it. */
  seed(threadId: string, question: string, answer: string): string {
    const messages: Message[] = [
      ...(this.threads.get(threadId) ?? []),
      { id: `u-${question}`, role: "user", content: question },
      { id: `a-${question}`, role: "assistant", content: answer },
    ];
    return this.#store(threadId, messages, question);
  }

  /** The words `threadId` holds, turn by turn. */
  said(threadId: string): readonly string[] {
    return (this.threads.get(threadId) ?? []).map(
      (message) => `${message.role}: ${String(message.content ?? "")}`,
    );
  }

  #store(threadId: string, messages: readonly Message[], preview: string): string {
    this.#made += 1;
    const run_id = `run-${this.#made}`;
    this.threads.set(threadId, messages);
    this.runs.unshift({
      run_id,
      thread_id: threadId,
      parent_run_id: null,
      started_at: "2026-12-14T12:00:00+00:00",
      continuable: true,
      preview,
      snapshot: messages,
    });
    return run_id;
  }

  async #run(
    path: string,
    body: { threadId: string; runId: string; messages: readonly Message[]; resume?: unknown },
    signal: AbortSignal | null,
  ): Promise<Response> {
    const { threadId, runId, messages } = body;
    this.posts.push({ path, threadId, messages, resume: body.resume });
    const seeded = /^\/agent\/(?:resume|fork)\/(.+)\/$/.exec(path)?.[1];
    const source = this.runs.find((run) => run.run_id === seeded);
    if (source !== undefined && source.thread_id !== threadId && this.threads.has(threadId)) {
      const error = "resuming that run would overwrite this thread";
      return json({ error, run_id: seeded, thread_id: threadId }, 409);
    }
    // A seeded run takes what was posted after the last answer, as `continued_history` does.
    const answered = messages.map((message) => message.role).lastIndexOf("assistant");
    const history =
      source === undefined ? messages : [...source.snapshot, ...messages.slice(answered + 1)];
    const asked = String(history.filter((each) => each.role === "user").at(-1)?.content);
    const answer = this.answers.shift() ?? { text: "ok" };
    if ("refuse" in answer) {
      return json({ error: "refused" }, answer.refuse);
    }
    const start = { type: "RUN_STARTED", threadId, runId };
    if ("hang" in answer && answer.started === true) {
      const body = new ReadableStream({
        start: (controller) => {
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(start)}\n\n`));
          signal?.addEventListener("abort", () => {
            setTimeout(() => this.#store(threadId, history, asked), this.stoppedSaveMs);
            controller.error(new DOMException("aborted", "AbortError"));
          });
        },
      });
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    }
    if ("hang" in answer) {
      // Stopped before a byte was sent: the server keeps the turn once the request closes.
      return new Promise<Response>((_, reject) => {
        signal?.addEventListener("abort", () => {
          setTimeout(() => this.#store(threadId, history, asked), this.stoppedSaveMs);
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    }
    if (this.runMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.runMs));
    }
    const finished = { type: "RUN_FINISHED", threadId, runId };
    this.#made += 1;
    const id = `m-${this.#made}`;
    const calls = new Set(
      history.flatMap((message) =>
        message.role === "assistant" ? (message.toolCalls ?? []).map((call) => call.id) : [],
      ),
    );
    const stray = history.some((m) => m.role === "tool" && !calls.has(m.toolCallId));
    if (source !== undefined && (stray || messages[0]?.role !== "user" || body.resume)) {
      return sse([start, { type: "RUN_ERROR", message: "The run failed." }]);
    }
    if ("error" in answer) {
      if (answer.unstored !== true) {
        this.#store(threadId, history, asked);
      }
      const partial =
        answer.partial === undefined
          ? []
          : [
              { type: "TEXT_MESSAGE_START", messageId: id, role: "assistant" },
              { type: "TEXT_MESSAGE_CONTENT", messageId: id, delta: answer.partial },
            ];
      return sse([start, ...partial, { type: "RUN_ERROR", message: answer.error }]);
    }
    if ("text" in answer) {
      const said: Message = { id, role: "assistant", content: answer.text };
      this.#store(threadId, [...history, said], asked);
      return sse([
        start,
        { type: "TEXT_MESSAGE_START", messageId: id, role: "assistant" },
        { type: "TEXT_MESSAGE_CONTENT", messageId: id, delta: answer.text },
        { type: "TEXT_MESSAGE_END", messageId: id },
        finished,
      ]);
    }
    const name = "call" in answer ? answer.call : answer.approval;
    const toolCallId = `c-${this.#made}`;
    const called: Message = {
      id,
      role: "assistant",
      toolCalls: [{ id: toolCallId, type: "function", function: { name, arguments: "{}" } }],
    };
    this.#store(threadId, [...history, called], asked);
    const interrupts = [
      { id: `i-${this.#made}`, reason: "tool_call", toolCallId, metadata: { toolCallName: name } },
    ];
    return sse([
      start,
      { type: "TOOL_CALL_START", toolCallId, toolCallName: name, parentMessageId: id },
      { type: "TOOL_CALL_ARGS", toolCallId, delta: "{}" },
      { type: "TOOL_CALL_END", toolCallId },
      "call" in answer ? finished : { ...finished, outcome: { type: "interrupt", interrupts } },
    ]);
  }
}
