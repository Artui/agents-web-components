import type { Interrupt, Message, ToolMessage } from "@ag-ui/core";
import { TOOL_OUTCOME } from "../constants.js";
import {
  type ClientConversationStore,
  type ContinueRecord,
  HELD_CONTINUE,
  HELD_MESSAGES,
  type NavigationCheckpoint,
  SessionStorageStore,
  type ThreadMeta,
  type ThreadParent,
  type ThreadRefusal,
  type ThreadRoutine,
  type ThreadStatus,
  type ThreadsTransport,
} from "./conversation_store.js";
import { mintThread } from "./mint_thread.js";
import type { PollWait } from "./poll_clock.js";
import { threadTitleFrom } from "./thread_title_from.js";
import { ThreadsWatch } from "./threads_watch.js";
import { inTime, metadataOrTopLevel, retryUnauthorized, withCredentials } from "./utils.js";
import type { MaybeAsync } from "./when_ready.js";

/**
 * One row of the server thread index (django-ag-ui's `ThreadsView` wire shape).
 * The status keys come from 0.84.0 on, and only from a mount with a run store.
 */
export interface ServerThreadRow {
  readonly thread_id: string;
  readonly title: string;
  readonly updated_at: string | null;
  readonly preview: string;
  readonly status?: ThreadStatus;
  readonly last_read_at?: string | null;
  readonly reason?: string | null;
  readonly interrupts?: readonly Interrupt[];
  readonly parent?: unknown;
  readonly routine?: unknown;
}

/** What a listing answered: the rows, or `null` when the list could not be read. */
type Listing = readonly ServerThreadRow[] | null;

const PROVISIONAL_TITLE = "New conversation";

/**
 * Live header source, read per request so rotated tokens / CSRF reach the
 * server; a Promise is awaited, and its rejection fails that request.
 */
type HeadersProvider = () => MaybeAsync<Record<string, string>>;

/**
 * Live cookie policy, read per request. A provider rather than a value: the
 * store is built once on connect, but a host may configure the element after
 * inserting it, and a captured value would pin that first frame's setting.
 */
type CredentialsProvider = () => RequestCredentials | undefined;

/**
 * The method by which a restore in place reads the server's copy alone, never this tab's. A symbol
 * no entry exports, so that it is no part of what a host may call.
 */
export const SERVER_MESSAGES: unique symbol = Symbol("ag-ui-chat server messages");

/** The method by which the chat tells the server of a run at its round limit. Exported by no entry. */
export const TELL_STOP: unique symbol = Symbol("ag-ui-chat tell stop");

/** The method by which the chat asks whether the server said so. Exported by no entry. */
export const STOPPED_AT: unique symbol = Symbol("ag-ui-chat stopped at");

/** A run that met the page's round limit, and the results of its last round, which no run carried. */
export interface RoundStop {
  readonly runId: string;
  readonly limit: number;
  readonly results: readonly ToolMessage[];
}

/** The one reason django-ag-ui takes, from 0.145.0. */
const ROUND_LIMIT = "round-limit";

const OUTCOMES: readonly string[] = Object.values(TOOL_OUTCOME);

/** The longest the next run waits for the answer to a stop. */
const STOP_ANSWER_MS = 10_000;

/** What says that the server took a stop or will not. Anything else, a sign-in or an outage, may pass. */
const STOP_ANSWERS: readonly number[] = [200, 400, 404, 409];

/** The method by which the chat has a store it keeps forget the titles of the person who left. */
export const FORGET_LISTS: unique symbol = Symbol("ag-ui-chat forget lists");

/**
 * A {@link ClientConversationStore} backed by a server thread-index endpoint —
 * django-ag-ui's owner-scoped `ThreadsView`, the URL passed to `<ag-ui-chat>`
 * as `data-threads-url`:
 *
 * - `GET  <url>`        → list the user's threads (metadata only);
 * - `GET  <url><id>/`   → that thread's messages;
 * - `PATCH <url><id>/`  → rename (`{ "title": … }`);
 * - `DELETE <url><id>/` → delete.
 *
 * Wraps a local store (default {@link SessionStorageStore}) for the client-only
 * concerns — active thread id, navigation checkpoint, message cache — and as
 * the fallback when a request fails. Rename and delete apply optimistically via
 * a local overlay, so the drawer reflects them before the round-trip lands, and
 * one the server refuses is taken back out of it ({@link changeRefused}).
 *
 * Pass `cacheMessages: false` to keep message bodies out of the browser
 * entirely; see the constructor.
 */
export class RemoteConversationStore implements ClientConversationStore {
  readonly #url: string;
  readonly #headers: HeadersProvider;
  readonly #local: ClientConversationStore;
  readonly #credentials: CredentialsProvider;
  readonly #cacheMessages: boolean;
  readonly #retryUnauthorized: () => boolean;
  readonly #wait: PollWait | undefined;
  readonly #dropped = new Set<string>();
  /** The renames made here and not refused, per thread, the latest last. */
  readonly #renamed = new Map<string, { readonly title: string }[]>();
  /** How each thread's last rename or delete ended, once it has. */
  readonly #changes = new Map<string, Promise<ThreadRefusal | null>>();
  /** The `guides_offered` each thread's history last came with; absent where the server sent none. */
  readonly #guides = new Map<string, readonly string[]>();
  /**
   * The row each thread saved here would have, held in memory until the server
   * lists it. Derived from what was sent rather than read from the local store,
   * which holds no body (and so no title) when `cacheMessages` is off.
   */
  readonly #provisional = new Map<string, ThreadMeta>();
  /** The active id as last read or set through this store; listing must not mint one. */
  #active: string | null = null;
  /** The last list the server sent and its ETag, which a `304` confirms. */
  #listed: { readonly etag: string; readonly rows: readonly ServerThreadRow[] } | null = null;
  /** The rows of the last list that could be read, which a listing that fails answers with. */
  #rows: readonly ServerThreadRow[] | null = null;
  #listFailed = false;
  /** The listings sent, and the latest of them whose answer is kept, which an older one never replaces. */
  #listingsSent = 0;
  #listingKept = 0;
  /** Whether the last list was someone else's, so that the local store's rows may be too. */
  #handedOver = false;
  /** The local store's rows as last listed in place of the server's. */
  #own: readonly ThreadMeta[] = [];
  /** The rows among those whose delete was refused, which the local store no longer holds. */
  readonly #returned = new Map<string, ThreadMeta>();
  /** Whether the last list carried status, so the server mounts the read route; `null` before one. */
  #statusServed: boolean | null = null;
  /** The threads whose last load failed, rather than answered that there is nothing. */
  readonly #failed = new Set<string>();
  /** The limit of each thread the server holds a stop of, `null` where it holds no number. */
  readonly #stopped = new Map<string, number | null>();
  /** The stop of each thread whose answer still counts, until a run or a Stop overtakes it. */
  readonly #telling = new Map<string, object>();
  /** Stands for the person whose lists and writes these are. */
  #person = {};
  /** Whether a restore went unanswered since a list was handed on: the next is, changed or not. */
  #unanswered = false;
  /** Each thread read here, with the `updatedAt` it was read at: read until it moves on. */
  readonly #readAt = new Map<string, number>();
  /** Reads made before any list carried status, sent with the first one that does. */
  readonly #heldReads = new Set<string>();

  /**
   * @param cacheMessages Whether to mirror message bodies into the local store.
   *
   * `true` (the default, and the behaviour this class has always had) keeps a
   * local copy of every turn, so the transcript still replays when the thread
   * endpoint is unreachable. `false` is for the deployment that chose a
   * server-backed store precisely so transcripts do not sit in the browser:
   * regulated content, a shared workstation, an operator who has to be able to
   * say where the conversation lives. It is not the same as passing a local
   * store that does nothing — the local store also owns the active thread id,
   * the navigation checkpoint and the "nothing sent here yet" marker, all of
   * which must keep working — so the opt-out is scoped to the bodies alone.
   *
   * The cost is deliberate and worth stating: with no local copy there is
   * nothing to fall back to, so a failed request shows no transcript
   * rather than a stale one, and the drawer's offline list loses its previews
   * (a preview is an excerpt of a message, which is the very thing being kept
   * off the client).
   *
   * @param retryUnauthorized Read per request: whether a request refused with
   * `401` goes once more with the headers read again. Every request this store
   * sends (the listing, the watch, a rename, a delete, a read mark, a stop at
   * the round limit) is safe to repeat. Off by default.
   *
   * @param wait The wait between two polls of the watch, five seconds unless
   * given. A chat passes the stores it makes the one its `data-poll-interval`
   * sets; that attribute does not reach a store a host builds.
   */
  constructor(
    url: string,
    headers: HeadersProvider = () => ({}),
    local: ClientConversationStore = new SessionStorageStore(),
    credentials: CredentialsProvider = () => undefined,
    cacheMessages = true,
    retryUnauthorized: () => boolean = () => false,
    wait?: PollWait,
  ) {
    this.#url = url.endsWith("/") ? url : `${url}/`;
    this.#headers = headers;
    this.#local = local;
    this.#credentials = credentials;
    this.#cacheMessages = cacheMessages;
    this.#retryUnauthorized = retryUnauthorized;
    this.#wait = wait;
  }

  /** The store this one keeps the client-only state in: the thread pointer and checkpoints. */
  get local(): ClientConversationStore {
    return this.#local;
  }

  threadId(): string {
    this.#active = this.#local.threadId();
    return this.#active;
  }

  setActiveThread(threadId: string): void {
    this.#local.setActiveThread(threadId);
    this.#active = threadId;
  }

  /**
   * Delegated to the local store, which owns the active id — and deliberately
   * silent on the wire: the server learns of a thread when its first message is
   * persisted, so an abandoned new chat costs no round-trip and leaves no row.
   */
  newThread(): string {
    this.#active = mintThread(this.#local);
    return this.#active;
  }

  /** Delegated, so wrapping a store does not lose what it knows about its own ids. */
  isUnsent(threadId: string): boolean {
    return this.#local.isUnsent?.(threadId) === true;
  }

  saveMessages(threadId: string, messages: readonly Message[]): void {
    // The agent run persists server-side; keep a local cache for offline replay
    // unless the host asked for the bodies to stay off the client.
    //
    // The empty list is not a way of saying "nothing happened". A save is what
    // retires the local store's minted marker, and `loadMessages` skips the
    // server for a thread that store still calls unsent — so dropping the call
    // entirely would leave every thread permanently unsent and its history
    // unreachable after a reload. Saving an empty list records that the thread
    // is real without recording a word of what was said in it.
    this.#local.saveMessages(threadId, this.#cacheMessages ? messages : []);
    this.#provisional.set(threadId, {
      threadId,
      title: threadTitleFrom(messages) || PROVISIONAL_TITLE,
      updatedAt: Date.now(),
      preview: "",
    });
  }

  loadCheckpoint(threadId: string): NavigationCheckpoint | null {
    return this.#local.loadCheckpoint(threadId);
  }

  saveCheckpoint(threadId: string, checkpoint: NavigationCheckpoint | null): void {
    this.#local.saveCheckpoint(threadId, checkpoint);
  }

  /**
   * With `cacheMessages` off nothing is kept, and what was kept before it was is let go of. One held
   * in the page's memory since before the chat knew of this server is still good.
   */
  loadContinue(threadId: string): ContinueRecord | null {
    if (this.#cacheMessages) {
      return this.#local.loadContinue?.(threadId) ?? null;
    }
    const held =
      this.#local instanceof SessionStorageStore ? this.#local[HELD_CONTINUE](threadId) : null;
    if (held !== null) {
      return held;
    }
    this.saveContinue(threadId, null);
    return null;
  }

  /** Nor is anything kept beside a stop the server holds, which a run that starts ends. */
  saveContinue(threadId: string, record: ContinueRecord | null): void {
    if (record === null) {
      this.#stopped.delete(threadId);
      this.#telling.delete(threadId);
    }
    const kept = this.#cacheMessages && !this.#stopped.has(threadId);
    this.#local.saveContinue?.(threadId, kept ? record : null);
  }

  /**
   * Tell the server of `stop`, and resolve, within ten seconds, whether it answered. What this tab
   * kept goes only once the server has it: one from before 0.145.0 answers `400`, and a thread it
   * lacks or that has moved on `404` or `409`.
   */
  async [TELL_STOP](threadId: string, { runId, limit, results }: RoundStop): Promise<boolean> {
    const body = { stopped: { run_id: runId, reason: ROUND_LIMIT, limit }, results };
    const person = this.#person;
    this.#telling.set(threadId, body);
    const ask = async (signal: AbortSignal) => {
      const response = await this.#mutate(threadId, "PATCH", body, "", signal);
      const told = response?.ok === true ? await this.#readJson<StopAnswer>(response) : null;
      return { status: response?.status ?? 0, told };
    };
    const { status, told } = await inTime(
      new AbortController().signal,
      ask,
      { status: 0, told: null },
      STOP_ANSWER_MS,
    );
    const counts = person === this.#person && this.#telling.get(threadId) === body;
    if (counts && told?.stopped?.reason === ROUND_LIMIT) {
      this.#stopped.set(threadId, limit);
      this.#local.saveContinue?.(threadId, null);
    }
    return STOP_ANSWERS.includes(status);
  }

  /** The limit `threadId` stopped at by the server's word, `null` if it gave none, or `undefined`. */
  [STOPPED_AT](threadId: string): number | null | undefined {
    return this.#stopped.get(threadId);
  }

  renameThread(threadId: string, title: string): void {
    const rename = { title };
    const renames = this.#renamed.get(threadId) ?? [];
    renames.push(rename);
    this.#renamed.set(threadId, renames);
    this.#change(threadId, this.#mutate(threadId, "PATCH", { title }), (made) => {
      if (made) {
        this.#local.renameThread(threadId, title);
      } else {
        renames.splice(renames.indexOf(rename), 1);
      }
    });
  }

  clear(threadId: string): void {
    this.#local.clear(threadId);
    this.#dropped.add(threadId);
    this.#provisional.delete(threadId);
    this.#heldReads.delete(threadId);
    const own = this.#own.find((row) => row.threadId === threadId);
    // A `404` is a thread the server does not have, which is what was asked for.
    const sent = this.#mutate(threadId, "DELETE").then((response) =>
      response?.status === 404 ? "gone" : response,
    );
    this.#change(threadId, sent, (made) => {
      if (made) {
        return;
      }
      this.#dropped.delete(threadId);
      if (own !== undefined) {
        this.#returned.set(threadId, own);
      }
    });
  }

  /**
   * The server's list. One that cannot be read answers with the last that could, or with the local
   * store's rows before any, and {@link listFailed} then says so.
   */
  async listThreads(): Promise<readonly ThreadMeta[]> {
    const read = await this.#fetchThreads();
    this.#listFailed = read === null;
    const rows = read ?? this.#rows;
    if (rows !== null) {
      return this.#metasFrom(rows);
    }
    return this.#handedOver ? [] : this.#ownThreads();
  }

  /**
   * Another person is here: forget every title the last one's lists or changes left, a list still on
   * its way included. Until theirs is read, one that fails answers with no rows.
   */
  [FORGET_LISTS](): void {
    this.#handedOver = true;
    this.#person = {};
    this.#listingKept = this.#listingsSent;
    this.#rows = null;
    this.#listed = null;
    this.#own = [];
    this.#returned.clear();
    this.#renamed.clear();
    this.#provisional.clear();
    this.#heldReads.clear();
  }

  /** Whether the last {@link listThreads} could not be read: out of reach, refused, or no JSON. */
  listFailed(): boolean {
    return this.#listFailed;
  }

  /**
   * How the last rename or delete of `threadId` ended: `null` once the server made it, or what it
   * answered instead. No answer at all is a refusal too. A delete answered `404` is made, as the
   * thread is gone.
   */
  changeRefused(threadId: string): Promise<ThreadRefusal | null> {
    return this.#changes.get(threadId) ?? Promise.resolve(null);
  }

  /** The local store's rows, under the changes made here. */
  async #ownThreads(): Promise<readonly ThreadMeta[]> {
    const listed = await this.#local.listThreads();
    const returned = [...this.#returned.values()].filter(
      (row) => !listed.some((each) => each.threadId === row.threadId),
    );
    this.#own =
      returned.length === 0
        ? listed
        : [...listed, ...returned].sort((a, b) => b.updatedAt - a.updatedAt);
    return this.#own
      .filter((row) => !this.#dropped.has(row.threadId))
      .map((row) => ({ ...row, title: this.#titleOf(row.threadId, row.title) }));
  }

  /** The title the thread was last given here, unless that was refused, else `title`. */
  #titleOf(threadId: string, title: string): string {
    return this.#renamed.get(threadId)?.at(-1)?.title ?? title;
  }

  /** Keep how a change ends for {@link changeRefused}, once `settle` has kept it or taken it back. */
  #change(
    threadId: string,
    sent: Promise<Response | "gone" | null>,
    settle: (made: boolean) => void,
  ): void {
    const ended = sent.then(async (response) => {
      if (response === "gone" || response?.ok === true) {
        settle(true);
        return null;
      }
      settle(false);
      return { reason: response === null ? null : await this.#reasonOf(response) };
    });
    this.#changes.set(threadId, ended);
  }

  /** The `error` a refusal's JSON body carries, or `null`. */
  async #reasonOf(response: Response): Promise<string | null> {
    const body = await this.#readJson<{ readonly error?: unknown } | null>(response);
    return typeof body?.error === "string" && body.error !== "" ? body.error : null;
  }

  /**
   * Record a read on the server, through django-ag-ui's
   * `POST <url><id>/read/`, and read the thread as read here until it changes.
   *
   * Sent only once a listing carried `status`: the route is mounted only
   * beside a run store, and posting to a server without one would answer
   * `404` for every answer the user watched arrive. Until then the read is
   * held, in this page only.
   */
  markRead(threadId: string): void {
    this.#readHere(threadId, this.#listed?.rows);
    if (this.#statusServed) {
      void this.#mutate(threadId, "POST", undefined, "read/");
    } else {
      this.#heldReads.add(threadId);
    }
  }

  /**
   * Keep the list fresh: `poll` asks with the ETag, and again after each
   * `wait` this store was built with (five seconds without one), and
   * `stream` follows the same URL as Server-Sent Events, which django-ag-ui
   * answers (0.84.0, under ASGI) with a frame each time the list changes.
   */
  watchThreads(
    listener: (threads: readonly ThreadMeta[]) => void,
    transport: ThreadsTransport,
  ): () => void {
    // The list this watch last handed on, by ETag: every listing of this store
    // writes the one it saw, so a change another listing saw first is still
    // handed on, and a stream reconnects from what this watch has shown.
    let handed: string | null | undefined;
    const watch = new ThreadsWatch({
      url: this.#url,
      transport,
      headers: this.#headers,
      credentials: this.#credentials,
      retryUnauthorized: this.#retryUnauthorized,
      wait: this.#wait,
      poll: async () => {
        const rows = await this.#fetchThreads();
        const listed = this.#listed;
        if (rows === null) {
          return null;
        }
        const unanswered = this.#unanswered;
        this.#unanswered = false;
        if (listed === null) {
          handed = null;
          return rows;
        }
        if (listed.etag === handed && !unanswered) {
          return undefined;
        }
        handed = listed.etag;
        return listed.rows;
      },
      seen: (etag, rows) => {
        this.#listingsSent += 1;
        this.#seen(this.#listingsSent, etag, rows);
        this.#unanswered = false;
        handed = etag;
      },
      changed: (rows) => listener(this.#metasFrom(rows)),
      // A server sends no frame for the list a reconnect names, so none is named when it is owed.
      etag: () => (this.#unanswered ? null : (handed ?? null)),
    });
    return watch.start();
  }

  /**
   * The interrupts the server lists `threadId` as waiting on, asked again with
   * the ETag so a run answered elsewhere is not offered here. A server whose
   * listing carried no `status` has no run store, so it is not asked.
   *
   * Rejects when the list could not be read, unless the last one read carried no
   * `status`. A watch then hands its next list on even if unchanged.
   */
  async waitingInterrupts(threadId: string): Promise<readonly Interrupt[]> {
    if (this.#listed !== null && !this.#statusServed) {
      return [];
    }
    const rows = await this.#fetchThreads();
    if (rows === null && this.#statusServed !== false) {
      this.#unanswered = true;
      throw new Error("The thread list could not be read, so what the run waits on is unknown.");
    }
    // django-ag-ui lists interrupts only on a waiting row.
    return rows?.find((listed) => listed.thread_id === threadId)?.interrupts ?? [];
  }

  /** Keep the list that answered the `sent`-th listing, unless a later one has answered. */
  #seen(sent: number, etag: string | null, rows: readonly ServerThreadRow[]): void {
    if (sent <= this.#listingKept) {
      return;
    }
    this.#listingKept = sent;
    this.#rows = rows;
    this.#statusServed = rows.some((row) => row.status !== undefined);
    this.#listed = etag === null ? null : { etag, rows };
    if (this.#statusServed) {
      this.#sendHeldReads(rows);
    }
  }

  /** Taken from `rows`, not `#listed`, which a list without an ETag leaves empty. */
  #sendHeldReads(rows: readonly ServerThreadRow[]): void {
    for (const threadId of this.#heldReads) {
      this.#readHere(threadId, rows);
      void this.#mutate(threadId, "POST", undefined, "read/");
    }
    this.#heldReads.clear();
  }

  #readHere(threadId: string, rows: readonly ServerThreadRow[] | undefined): void {
    const listed = rows?.find((row) => row.thread_id === threadId);
    if (listed !== undefined) {
      this.#readAt.set(threadId, updatedAtOf(listed));
    }
  }

  #metasFrom(rows: readonly ServerThreadRow[]): readonly ThreadMeta[] {
    const metas = rows
      .filter((row) => !this.#dropped.has(row.thread_id))
      .map((row) => this.#toMeta(row));
    const pending = this.#pendingRow(rows);
    return pending === null ? metas : [pending, ...metas];
  }

  /**
   * The thread on screen as a provisional row, while the server's index does
   * not have it yet: sent from here, not deleted since, and not yet listed.
   * Once the server lists a thread, its row is the only one.
   */
  #pendingRow(rows: readonly ServerThreadRow[]): ThreadMeta | null {
    for (const listed of rows) {
      this.#provisional.delete(listed.thread_id);
    }
    const row = this.#active === null ? undefined : this.#provisional.get(this.#active);
    if (row === undefined) {
      return null;
    }
    return { ...row, title: this.#titleOf(row.threadId, row.title) };
  }

  async loadMessages(threadId: string): Promise<readonly Message[] | null> {
    const read = await this[SERVER_MESSAGES](threadId);
    if (read === null) {
      return this.#local.loadMessages(threadId);
    }
    // Held since before the chat knew of this server, which may not have stored the last of it: a
    // run that failed. Only where it goes on from the server's, or that one is the newer.
    const held =
      this.#local instanceof SessionStorageStore ? this.#local[HELD_MESSAGES](threadId) : null;
    const stored = read.messages ?? [];
    const goesOn =
      held !== null &&
      held.length > stored.length &&
      stored.every(({ id }, index) => id === held[index]?.id);
    return goesOn ? held : read.messages;
  }

  /**
   * Whether the server could not say what `threadId` holds: it was out of reach, refused, or sent
   * no JSON. A `404` is an answer, that it has no such thread, so a send there loses nothing.
   */
  loadFailed(threadId: string): boolean {
    return this.#failed.has(threadId);
  }

  /** What the server holds of `threadId`; `null` when it refused, was out of reach or sent no JSON. */
  async [SERVER_MESSAGES](
    threadId: string,
  ): Promise<{ readonly messages: readonly Message[] | null } | null> {
    this.#guides.delete(threadId);
    this.#stopped.delete(threadId);
    this.#failed.delete(threadId);
    // Don't ask the server for a thread it cannot have, which would answer
    // `404` on every first visit; see `ClientConversationStore.isUnsent`.
    if (this.#local.isUnsent?.(threadId) === true) {
      return { messages: null };
    }
    const response = await this.#get(`${this.#url}${encodeURIComponent(threadId)}/`);
    if (response === null || !response.ok) {
      this.#unanswered = true;
      if (response?.status === 404) {
        this.#failed.delete(threadId);
      } else {
        this.#failed.add(threadId);
      }
      return null;
    }
    // A 200 whose body isn't JSON (a proxy's HTML error page, a truncated
    // stream) must not throw an unhandled rejection that the caller's
    // `void rehydrate()` swallows; it counts as nothing read.
    const body = await this.#readJson<{
      messages?: readonly Message[];
      guides_offered?: unknown;
      stopped?: StopAnswer["stopped"];
    }>(response);
    if (body === null) {
      this.#unanswered = true;
      this.#failed.add(threadId);
      return null;
    }
    // An earlier load of this thread may have failed while this one was out.
    this.#failed.delete(threadId);
    // django-ag-ui 0.100.0 sends the union of the guides its runs offered; an older one, no key.
    if (Array.isArray(body.guides_offered)) {
      this.#guides.set(
        threadId,
        body.guides_offered.filter((name): name is string => typeof name === "string"),
      );
    }
    if (body.stopped?.reason === ROUND_LIMIT) {
      const { limit } = body.stopped;
      this.#stopped.set(threadId, typeof limit === "number" ? limit : null);
      this.#local.saveContinue?.(threadId, null);
    }
    return { messages: body.messages?.map(withOutcome) ?? null };
  }

  guidesOffered(threadId: string): readonly string[] | null {
    return this.#guides.get(threadId) ?? null;
  }

  async #fetchThreads(): Promise<Listing> {
    const listed = this.#listed;
    this.#listingsSent += 1;
    const sent = this.#listingsSent;
    const response = await this.#get(
      this.#url,
      listed === null ? {} : { "If-None-Match": listed.etag },
      // The browser's cache would hold each of several listings until the one before has answered.
      { cache: "no-store" },
    );
    if (response !== null && response.status === 304 && listed !== null) {
      return listed.rows;
    }
    if (response === null || !response.ok) {
      return null;
    }
    const body = await this.#readJson<{ threads?: readonly ServerThreadRow[] }>(response);
    if (body === null) {
      return null;
    }
    const rows = body.threads ?? [];
    this.#seen(sent, response.headers.get("ETag"), rows);
    return rows;
  }

  /** Parse a `Response` body as JSON, or `null` when it isn't valid JSON. */
  async #readJson<T>(response: Response): Promise<T | null> {
    try {
      return (await response.json()) as T;
    } catch {
      return null;
    }
  }

  #toMeta(row: ServerThreadRow): ThreadMeta {
    const updatedAt = updatedAtOf(row);
    const meta: ThreadMeta = {
      threadId: row.thread_id,
      title: this.#titleOf(row.thread_id, row.title),
      updatedAt,
      preview: row.preview,
      ...parentOf(row),
      ...routineOf(row),
    };
    if (row.status === undefined) {
      return meta;
    }
    return {
      ...meta,
      status: row.status,
      unread: this.#unread(row, updatedAt),
      ...(row.status === "failed" && typeof row.reason === "string" ? { reason: row.reason } : {}),
      ...(row.status === "waiting" && row.interrupts !== undefined
        ? { interrupts: row.interrupts }
        : {}),
    };
  }

  /**
   * Never read (a `null` mark) or changed since it was, by the server's clock
   * on both sides, and neither still being written nor read here since.
   */
  #unread(row: ServerThreadRow, updatedAt: number): boolean {
    const lastRead = row.last_read_at;
    if (row.status === "running" || lastRead === undefined) {
      return false;
    }
    const readHere = this.#readAt.get(row.thread_id);
    // Negated so an undated row (NaN on both sides) stays read once read here.
    if (readHere !== undefined && !(updatedAt > readHere)) {
      return false;
    }
    return lastRead === null || updatedAt > Date.parse(lastRead);
  }

  /** GET that resolves to the `Response`, or `null` on a network error. */
  async #get(
    url: string,
    extra: Record<string, string> = {},
    init: RequestInit = {},
  ): Promise<Response | null> {
    try {
      return await retryUnauthorized(
        this.#headers(),
        this.#headers,
        (headers) =>
          fetch(
            url,
            withCredentials({ ...init, headers: { ...headers, ...extra } }, this.#credentials()),
          ),
        this.#retryUnauthorized(),
      );
    } catch {
      return null;
    }
  }

  /** Send a write to the thread endpoint: its answer, or `null` when none came. It never rejects. */
  async #mutate(
    threadId: string,
    method: "PATCH" | "DELETE" | "POST",
    body?: object,
    route = "",
    signal?: AbortSignal,
  ): Promise<Response | null> {
    const person = this.#person;
    const send = async (headers: Record<string, string>): Promise<Response> => {
      // The headers may have come late, or be read again: by then they can be the next person's.
      if (person !== this.#person) {
        throw new Error("Another person is here.");
      }
      return fetch(
        `${this.#url}${encodeURIComponent(threadId)}/${route}`,
        withCredentials(
          {
            method,
            ...(signal === undefined ? {} : { signal }),
            headers:
              body === undefined ? headers : { ...headers, "content-type": "application/json" },
            body: body === undefined ? null : JSON.stringify(body),
          },
          this.#credentials(),
        ),
      );
    };
    try {
      return await retryUnauthorized(
        this.#headers(),
        this.#headers,
        send,
        this.#retryUnauthorized(),
      );
    } catch {
      return null;
    }
  }
}

/** What a thread answers of its stop, off the wire. */
interface StopAnswer {
  readonly stopped?: { readonly reason?: unknown; readonly limit?: unknown } | null;
}

/**
 * `message` with how its call ended in its metadata, read off its `error` where the metadata has
 * none: the outcome's own word if a page sent one, and any other error a failure.
 */
function withOutcome(message: Message): Message {
  const { error } = Object(message) as { error?: unknown };
  if (typeof error !== "string" || metadataOrTopLevel(message, "outcome") !== undefined) {
    return message;
  }
  const outcome = OUTCOMES.find((word) => word === error) ?? TOOL_OUTCOME.FAILED;
  return { ...message, metadata: { ...message.metadata, outcome } };
}

/**
 * A row's `updated_at` as epoch ms. `null` and an unparseable date both become
 * NaN, Date.parse's own signal, which `relativeTime` renders as a neutral label
 * rather than an epoch-0 or NaN duration.
 */
function updatedAtOf(row: ServerThreadRow): number {
  return row.updated_at === null ? Number.NaN : Date.parse(row.updated_at);
}

/**
 * A child row's `parent` as {@link ThreadMeta.parent}, spread into the meta, or
 * nothing for a top-level row. Narrowed off the wire rather than trusted: a row
 * whose parent has no thread id is listed as top-level, and a scope that is not
 * a string is read as unscoped.
 */
function parentOf(row: ServerThreadRow): { parent?: ThreadParent } {
  const parent: unknown = row.parent;
  if (typeof parent !== "object" || parent === null) {
    return {};
  }
  const { thread_id: threadId, scope } = parent as Record<string, unknown>;
  if (typeof threadId !== "string" || threadId === "") {
    return {};
  }
  return { parent: { threadId, scope: typeof scope === "string" ? scope : null } };
}

/**
 * The routine that fired a row's thread as {@link ThreadMeta.routine}, or nothing
 * when the row names none. A routine without a string id and name is ignored.
 */
function routineOf(row: ServerThreadRow): { routine?: ThreadRoutine } {
  const routine: unknown = row.routine;
  if (typeof routine !== "object" || routine === null) {
    return {};
  }
  const { id, name } = routine as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string") {
    return {};
  }
  return { routine: { id, name } };
}
