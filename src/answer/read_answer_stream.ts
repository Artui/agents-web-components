/** The fields of an AG-UI event the answer reads; every other field passes unread. */
interface WireEvent {
  readonly type?: string;
  readonly messageId?: string;
  readonly role?: string;
  readonly delta?: string;
  readonly message?: string;
  readonly threadId?: unknown;
  readonly runId?: unknown;
  readonly outcome?: { readonly type?: unknown };
}

/** The ids a run's `RUN_STARTED` names, each a string or absent. */
export interface AnswerRunIds {
  readonly threadId: string | undefined;
  readonly runId: string | undefined;
}

/** A finished answer's text, and the end of the response that carried it. */
export interface FinishedAnswer {
  readonly text: string;
  /** Resolves, and never rejects, once the response has closed, broken off or been aborted. */
  readonly closed: Promise<void>;
}

/** How long a stream may go without an event, and the signal whose abort ends the watch. */
export interface AnswerStreamOptions {
  /** Fail when no event arrives for this many milliseconds; unset watches nothing. */
  readonly stallMs?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

/**
 * Read an AG-UI event stream for the answer it writes: the text of the last
 * assistant message, reported with its id as it grows and resolved when the run finishes.
 *
 * A small SSE line reader, so the answer carries none of the protocol
 * packages. It is lenient where the client's verifier is strict: content
 * before its start draws, and what follows the run's end is read only to find
 * where the response closes, which can neither fail nor change the answer. An HTTP
 * error, a `RUN_ERROR`, a broken stream, or one that ends before
 * `RUN_FINISHED` rejects, so a cut connection never passes for an answer. So does a
 * `RUN_FINISHED` with a `cancelled` outcome, once the response has closed: a server
 * keeps none of that run's text.
 * With `stallMs`, so does one that sends no event for that long: SSE comments,
 * a server's heartbeat among them, never count as one.
 */
export async function readAnswerStream(
  response: () => Promise<Response>,
  onText: (text: string, messageId: string) => void,
  onRun: (ids: AnswerRunIds) => void = () => undefined,
  { stallMs, signal }: AnswerStreamOptions = {},
): Promise<FinishedAnswer> {
  const reply = await response();
  if (!reply.ok) {
    throw await httpError(reply);
  }
  if (!reply.body) {
    throw new Error("the answer's response has no body");
  }
  const reader = reply.body.pipeThrough(new TextDecoderStream()).getReader();
  const others = new Set<string>();
  const texts = new Map<string, string>();
  let last = "";
  let buffer = "";
  let data: string[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stalled = false;
  let outcome: unknown;
  const watch = (): void => {
    clearTimeout(timer);
    if (stallMs !== undefined) {
      timer = setTimeout(() => {
        stalled = true;
        void reader.cancel();
      }, stallMs);
    }
  };
  const unwatch = (): void => clearTimeout(timer);
  signal?.addEventListener("abort", unwatch);
  watch();
  const dispatch = (): boolean => {
    if (data.length === 0) {
      return false;
    }
    const event = JSON.parse(data.join("\n")) as WireEvent;
    data = [];
    watch();
    const id = String(event.messageId);
    outcome = event.outcome?.type;
    if (event.type === "TEXT_MESSAGE_START" && event.role !== "assistant") {
      others.add(id);
    } else if (event.type === "TEXT_MESSAGE_CONTENT" && !others.has(id)) {
      last = (texts.get(id) ?? "") + event.delta;
      texts.set(id, last);
      onText(last, id);
    } else if (event.type === "RUN_STARTED") {
      onRun({ threadId: asString(event.threadId), runId: asString(event.runId) });
    } else if (event.type === "RUN_ERROR") {
      throw new Error(event.message);
    }
    return event.type === "RUN_FINISHED";
  };
  const finished = async (): Promise<FinishedAnswer> => {
    const closed = untilClosed(reader);
    if (outcome === "cancelled") {
      await closed;
      throw new Error("the answer's run ended as cancelled");
    }
    return { text: last, closed };
  };
  try {
    for (let done = false; !done; ) {
      const chunk = await reader.read();
      if (stalled) {
        throw new Error(`the answer's stream sent no event for ${stallMs} ms`);
      }
      done = chunk.done;
      buffer += chunk.value ?? "";
      // A trailing CR waits for the next chunk, which may open with its LF.
      const cut = done || !buffer.endsWith("\r") ? buffer.length : buffer.length - 1;
      const lines = buffer.slice(0, cut).split(/\r\n|\r|\n/);
      buffer = done ? "" : `${lines.pop()}${buffer.slice(cut)}`;
      for (const line of lines) {
        if (line.startsWith("data:")) {
          // The space after the colon is left in: JSON skips it.
          data.push(line.slice(5));
        } else if (line === "" && dispatch()) {
          return await finished();
        }
      }
    }
    if (dispatch()) {
      return await finished();
    }
    throw new Error("the answer's stream ended before its run finished");
  } catch (error) {
    await reader.cancel();
    throw error;
  } finally {
    unwatch();
    signal?.removeEventListener("abort", unwatch);
  }
}

/** Read past the finished run to the response's end; an abort of its request ends it too. */
async function untilClosed(reader: ReadableStreamDefaultReader<string>): Promise<void> {
  try {
    for (let done = false; !done; ) {
      done = (await reader.read()).done;
    }
  } catch {
    // The run had finished before the connection broke.
  }
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** The error an HTTP failure rejects with, worded as the AG-UI client words it. */
async function httpError(reply: Response): Promise<Error> {
  const body = await reply.text();
  let payload: unknown = body;
  if ((reply.headers.get("Content-Type") ?? "").includes("application/json")) {
    try {
      payload = JSON.parse(body);
    } catch {
      // Not JSON after all: the body is reported as it was sent.
    }
  }
  const shown = typeof payload === "string" ? payload : JSON.stringify(payload);
  return new Error(`HTTP ${reply.status}: ${shown}`);
}
