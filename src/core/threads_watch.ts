import type { ThreadsTransport } from "./conversation_store.js";
import { normalizeLineEndings } from "./normalize_line_endings.js";
import { PollClock, type PollWait } from "./poll_clock.js";
import type { ServerThreadRow } from "./remote_conversation_store.js";
import { retryUnauthorized, withCredentials } from "./utils.js";
import type { MaybeAsync } from "./when_ready.js";

/** How long a stream waits before it reconnects, whatever a poll waits: no list comes meanwhile. */
const RECONNECT_MS = 5000;
const EVENT_STREAM = "text/event-stream";

/** What a {@link ThreadsWatch} needs from the store it watches for. */
export interface ThreadsWatchConfig {
  readonly url: string;
  readonly transport: ThreadsTransport;
  readonly headers: () => MaybeAsync<Record<string, string>>;
  readonly credentials: () => RequestCredentials | undefined;
  /** Read per connection: whether a stream request refused with `401` goes once more. */
  readonly retryUnauthorized?: () => boolean;
  /** The wait between two polls; five seconds when not given. */
  readonly wait?: PollWait | undefined;
  /** One listing: rows when changed, `undefined` when unchanged, `null` on failure. */
  readonly poll: () => Promise<readonly ServerThreadRow[] | null | undefined>;
  /** Record a list a stream frame (or a stream request's JSON answer) carried. */
  readonly seen: (etag: string | null, rows: readonly ServerThreadRow[]) => void;
  /** Hand on a list that changed. */
  readonly changed: (rows: readonly ServerThreadRow[]) => void;
  /** The ETag of the list last seen, which a reconnecting stream names. */
  readonly etag: () => string | null;
  /**
   * A stream that could not be opened or read, with the HTTP status, `0` when no answer came.
   * Not told of one that was stopped, the server ended, or was cut once a list had come: a proxy
   * cuts streams that are well, and the reconnect that follows says whether this one was.
   */
  readonly failed?: (status: number) => void;
}

/**
 * One watch of a thread list, by ETag polling or by the server's SSE stream.
 *
 * The stream is read with `fetch` rather than `EventSource`, so the live
 * headers and cookie policy reach it as they reach every other request. It
 * reconnects when the server ends it (django-ag-ui does after five minutes, so
 * the caller is authenticated again), naming the last frame it saw, and a
 * server that answers the stream request with JSON (a WSGI deployment) is
 * polled from then on.
 */
export class ThreadsWatch {
  readonly #config: ThreadsWatchConfig;
  readonly #wait: PollWait;
  readonly #abort = new AbortController();
  #transport: ThreadsTransport;
  #cancel: (() => void) | null = null;
  /** Whether a list ever came. */
  #listed = false;

  constructor(config: ThreadsWatchConfig) {
    this.#config = config;
    this.#wait = config.wait ?? new PollClock().wait;
    this.#transport = config.transport;
  }

  /** Whether a stream is in use: `false` once a JSON answer to it left this watch polling. */
  get streaming(): boolean {
    return this.#transport === "stream";
  }

  /** Begin watching; the function returned stops it. */
  start(): () => void {
    this.#lookIn(0);
    return () => {
      this.#abort.abort();
      (this.#cancel as () => void)();
    };
  }

  readonly #look = (): void => {
    void (this.#transport === "stream" ? this.#follow() : this.#pollOnce());
  };

  #lookIn(delay: number): void {
    const timer = setTimeout(this.#look, delay);
    this.#cancel = () => clearTimeout(timer);
  }

  #lookAgain(): void {
    if (this.#transport === "stream") {
      this.#lookIn(RECONNECT_MS);
    } else {
      this.#cancel = this.#wait(this.#look);
    }
  }

  async #pollOnce(): Promise<void> {
    const rows = await this.#config.poll();
    if (this.#abort.signal.aborted) {
      return;
    }
    if (rows !== null && rows !== undefined) {
      this.#config.changed(rows);
    }
    this.#lookAgain();
  }

  async #follow(): Promise<void> {
    const etag = this.#config.etag();
    let status = 0;
    let failed = true;
    try {
      const source = this.#config.headers();
      const response = await retryUnauthorized(
        source,
        this.#config.headers,
        (live) => {
          const headers: Record<string, string> = {
            ...live,
            Accept: EVENT_STREAM,
            ...(etag === null ? {} : { "Last-Event-ID": etag }),
          };
          return fetch(
            this.#config.url,
            withCredentials({ headers, signal: this.#abort.signal }, this.#config.credentials()),
          );
        },
        this.#config.retryUnauthorized?.() === true,
      );
      status = response.status;
      if (response.ok && response.body !== null) {
        await this.#read(response);
        failed = false;
      }
    } catch {
      // A dropped connection or a stop; the stop is checked below.
    }
    if (this.#abort.signal.aborted) {
      return;
    }
    this.#lookAgain();
    // Told after, so that whoever stops the watch on hearing it cancels that too.
    if (failed) {
      this.#config.failed?.(status);
    }
  }

  /** Hand on each frame of a stream, or the one list of a JSON answer. */
  async #read(response: Response): Promise<void> {
    if (!(response.headers.get("content-type") ?? "").startsWith(EVENT_STREAM)) {
      this.#transport = "poll";
      const body = (await response.json()) as { threads?: readonly ServerThreadRow[] };
      this.#take(response.headers.get("ETag"), body.threads ?? []);
      return;
    }
    const body = response.body as ReadableStream<Uint8Array>;
    const reader = body.pipeThrough(normalizeLineEndings()).getReader();
    const decoder = new TextDecoder();
    let buffered = "";
    for (;;) {
      const { value, done } = await reader.read().catch((error: unknown) => {
        if (this.#listed) {
          return { value: undefined, done: true as const };
        }
        throw error;
      });
      if (done) {
        return;
      }
      buffered += decoder.decode(value, { stream: true });
      let end = buffered.indexOf("\n\n");
      while (end !== -1) {
        this.#frame(buffered.slice(0, end));
        buffered = buffered.slice(end + 2);
        end = buffered.indexOf("\n\n");
      }
    }
  }

  /** One SSE frame: `id:` is the list's ETag, `data:` the list; a comment is a heartbeat. */
  #frame(frame: string): void {
    let id: string | null = null;
    const data: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("id:")) {
        id = line.slice(3).trim();
      } else if (line.startsWith("data:")) {
        data.push(line.slice(5).trimStart());
      }
    }
    if (data.length === 0) {
      return;
    }
    const body = JSON.parse(data.join("\n")) as { threads?: readonly ServerThreadRow[] };
    this.#take(id, body.threads ?? []);
  }

  #take(etag: string | null, rows: readonly ServerThreadRow[]): void {
    this.#listed = true;
    this.#config.seen(etag, rows);
    this.#config.changed(rows);
  }
}
