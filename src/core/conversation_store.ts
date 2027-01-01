import { randomUUID } from "@ag-ui/client";
import type { Interrupt, Message, ToolMessage } from "@ag-ui/core";
import { STORAGE_ROOT } from "../constants.js";
import { derivePreview } from "./derive_preview.js";
import { deriveTitle } from "./derive_title.js";
import type { RunErrorDetail } from "./events/run_error_detail.js";
import type { HeldText } from "./held_text.js";
import { type WriteFailureReport, writeStoredItem } from "./write_stored_item.js";

/**
 * A checkpoint recorded just before a navigating tool reloads the page.
 *
 * The reload destroys the in-memory run loop, so the element persists this
 * marker first; on the next mount it supplies the tool's result and resumes.
 */
export interface NavigationCheckpoint {
  /** The tool-call id whose result must be supplied after the reload. */
  readonly toolCallId: string;
}

/**
 * What {@link SessionStorageStore} remembers of a forked thread whose earlier
 * turns have not been read from the server yet.
 *
 * The run rather than the address it is forked at, so a reload asks the address
 * the page names then, and nothing written in storage can choose another.
 */
export interface ForkRecord {
  /** The run the thread was forked from. */
  readonly run: string;
  /** The id of the first turn sent in the fork, or `null` until one was. */
  readonly first: string | null;
}

/**
 * What a run left that offers Continue, kept so that a reload offers it again.
 *
 * It holds tool results, so a store keeps it wherever it may keep the messages, and forgets it
 * wherever it forgets them.
 */
export interface ContinueRecord {
  /** How the run ended: at the round limit, given in rounds, or in a failure. */
  readonly ending: { readonly limit: number } | { readonly error: RunErrorDetail };
  /** The ids of the messages from the last round's calls on: a history with a later one has moved on. */
  readonly turn: readonly string[];
  /** The last round's results, which a server is not sent before the next request. */
  readonly results: readonly ToolMessage[];
}

/**
 * Lightweight metadata for one conversation — the thread-drawer row shape, so
 * the drawer renders without loading message bodies. `title` defaults to a
 * truncation of the first user message until an explicit rename, `preview` is a
 * one-line excerpt of the latest message, and `updatedAt` is epoch ms of the
 * last change, which orders the list.
 */
export interface ThreadMeta {
  readonly threadId: string;
  readonly title: string;
  readonly updatedAt: number;
  readonly preview: string;
  /**
   * Whether the thread holds an answer the user has not seen, as a server store
   * knows it (from a last-read timestamp). Optional: a store that cannot tell
   * leaves it out, and the element counts only what finishes in this page.
   */
  readonly unread?: boolean;
  /**
   * The thread's run, as a server store knows it: `running` while a run works,
   * `waiting` while one is parked on a person, `failed` when the last one broke,
   * `idle` otherwise. Absent when the store cannot tell.
   */
  readonly status?: ThreadStatus;
  /** Why a `failed` run ended (`error`, `interrupted`), when the server says. */
  readonly reason?: string;
  /**
   * What a `waiting` run waits on, as AG-UI interrupts. `metadata.kind` says
   * which (`approval`, `question`, `external`) and `metadata.destructive`
   * whether an approval is for a destructive call.
   */
  readonly interrupts?: readonly Interrupt[];
  /**
   * The thread that started this one as a child session, as a server store
   * knows it. Absent for a top-level thread and for a store that cannot tell.
   */
  readonly parent?: ThreadParent;
  /**
   * The routine whose firing started this thread, as a server store knows it.
   * Absent for any other thread and for a store that cannot tell.
   */
  readonly routine?: ThreadRoutine;
}

/** The routine that started a thread, as {@link ThreadMeta.routine} names it. */
export interface ThreadRoutine {
  readonly id: string;
  readonly name: string;
}

/**
 * A child thread's parent, as {@link ThreadMeta.parent} names it: its thread,
 * and its `scope` (the parent's agent id or store scope), `null` in an unscoped
 * store.
 */
export interface ThreadParent {
  readonly threadId: string;
  readonly scope: string | null;
}

/** Why a store did not keep a change, as {@link ClientConversationStore.changeRefused} answers it. */
export interface ThreadRefusal {
  /** What the server said, in its own words; `null` when it said nothing, or was out of reach. */
  readonly reason: string | null;
}

/** A thread's run status, as {@link ThreadMeta.status} reports it. */
export type ThreadStatus = "idle" | "running" | "waiting" | "failed";

/**
 * How a store keeps its thread list fresh while something watches it: `poll`
 * asks again on an interval (with an ETag), `stream` follows a server stream.
 */
export type ThreadsTransport = "poll" | "stream";

/**
 * Client-side persistence seam for the conversation and a pending-navigation
 * checkpoint, keyed by `thread_id`.
 *
 * The default {@link SessionStorageStore} keeps everything per-tab. A host may
 * inject a server-backed store instead, which is why `loadMessages` and
 * `listThreads` are async. The checkpoint methods stay synchronous: the marker
 * is a small local hint a server store can derive from history and no-op.
 *
 * Thread enumeration backs the chat-history drawer; deleting a thread reuses
 * {@link clear}, and "new chat" is {@link newThread} — which leaves the
 * conversation it moves off of intact, for the drawer to offer back.
 */
export interface ClientConversationStore {
  /** The active conversation id, generated and persisted on first read. */
  threadId(): string;
  /**
   * Start a fresh conversation, make it active, and return its id.
   *
   * Existing threads are left where they are: "new chat" adds one, and
   * {@link clear} is the only method that takes one away.
   *
   * Optional: for a store without it, the caller mints the id itself and
   * hands it to {@link setActiveThread}, which loses only the store's own
   * record that the thread is new (see {@link isUnsent}).
   */
  newThread?(): string;
  /** Load the persisted message history, or `null` when none exists. */
  loadMessages(threadId: string): Promise<readonly Message[] | null>;
  /** Persist the message history (and refresh the thread's drawer metadata). */
  saveMessages(threadId: string, messages: readonly Message[]): void;
  /** Load the pending-navigation checkpoint, or `null` when none is set. */
  loadCheckpoint(threadId: string): NavigationCheckpoint | null;
  /** Set the pending-navigation checkpoint, or clear it when given `null`. */
  saveCheckpoint(threadId: string, checkpoint: NavigationCheckpoint | null): void;
  /**
   * What {@link saveContinue} was last given for the thread, or `null`. What comes back is checked
   * before it is used, and one that no longer fits the history is forgotten.
   *
   * Optional, with {@link saveContinue}: a store without the two offers no Continue after a reload.
   */
  loadContinue?(threadId: string): ContinueRecord | null;
  /**
   * Keep what the thread's last run left to go on from, or forget it when given `null`, which
   * every run that starts and every Stop does. {@link clear} has to forget it too.
   */
  saveContinue?(threadId: string, record: ContinueRecord | null): void;
  /** Forget the conversation and checkpoint (a "delete thread" / "new chat"). */
  clear(threadId: string): void;
  /** The user's threads as drawer metadata (no message bodies), newest first. */
  listThreads(): Promise<readonly ThreadMeta[]>;
  /** Make `threadId` the active conversation (the drawer selecting a row). */
  setActiveThread(threadId: string): void;
  /** Set a thread's display title (the drawer renaming a row). */
  renameThread(threadId: string, title: string): void;
  /**
   * Whether `threadId` was minted here and has never been saved — a thread in
   * which nothing has been sent yet.
   *
   * Exists so a server-backed store can skip asking a server for history that
   * cannot be there: the element mints an id on first mount and immediately tries
   * to restore it, which answers `404` and logs one in the console on every first
   * visit. Nothing is wrong, and it looks exactly like something being wrong.
   *
   * Optional, and deliberately narrow. A store that cannot tell omits it and the
   * fetch happens as before, which is also the right answer for a store that
   * holds nothing locally: "I have no messages for this id" is not the same claim
   * as "this id is new", and only the store that minted the id can make the
   * second one. A thread picked from the drawer was never minted here, so it is
   * still fetched.
   *
   * Asked too while the capabilities document is unread: a thread that is not known to be new is
   * held until it is, since the server may hold more of it.
   */
  isUnsent?(threadId: string): boolean;
  /**
   * Record that the user has seen `threadId`'s answers.
   *
   * The element calls it when a thread with unseen answers is on screen with
   * the panel expanded, and when an answer finishes there in view. A server
   * store maps it to its read endpoint, and should report the thread with
   * `unread: false` from {@link listThreads} afterwards. It is called inside the
   * element's expand and thread-change paths, so it must not throw: a store that
   * writes to a server sends the request without awaiting it and handles its own
   * failure, the way a failed save is handled.
   *
   * Optional: a store without it still has its threads counted and cleared in
   * the page; nothing is recorded beyond it.
   */
  markRead?(threadId: string): void;
  /**
   * Hand `listener` the thread list each time it changes, over `transport`,
   * until the returned function is called.
   *
   * Optional: a store whose list changes only through this page leaves it out,
   * and the element re-lists after its own changes as before. Called with the
   * list as it stands when the watch starts and on every change after; a
   * failed request is retried on the next tick rather than reported.
   */
  watchThreads?(
    listener: (threads: readonly ThreadMeta[]) => void,
    transport: ThreadsTransport,
  ): () => void;
  /**
   * The interrupts a thread's run is parked on, as the server lists them now;
   * empty when it is not waiting, or the store keeps no such thing. A store that
   * could not ask this time rejects: the thread is then drawn with its approval
   * unknown, rather than as a run that ended.
   *
   * Optional: asked when a thread is restored, so a run parked on an approval
   * before this page loaded can be offered for the person to answer.
   */
  waitingInterrupts?(threadId: string): Promise<readonly Interrupt[]>;
  /**
   * The guides the thread's runs offered, as its last {@link loadMessages}
   * returned them with the thread; `null` when the store cannot tell.
   *
   * Optional: asked once a restore has loaded the messages and before it draws
   * any, so a stored `load_capability` call for one reads as reading that guide.
   */
  guidesOffered?(threadId: string): readonly string[] | null;
  /**
   * Whether the last {@link loadMessages} of `threadId` could not read the conversation, so that
   * what it returned is `null` or an older copy. The element then says so with a button that loads
   * it again, and sends nothing into the thread until a load answers `false`: a run posts the whole
   * conversation, and the server would store it without the turns that did not load.
   *
   * Optional: asked as each load resolves. A store without it is taken at its word, and one whose
   * load rejects is treated as it was before this existed. Answer `false` for a thread that is
   * empty, or that the server does not know.
   */
  loadFailed?(threadId: string): boolean;
  /**
   * Whether the last {@link listThreads} could not read the list, so that what it returned is the
   * rows the store still knows, or none. The element then draws those and says so with a button that
   * lists again, rather than that there are no conversations.
   *
   * Optional: asked as each listing resolves. A store without it is taken at its word.
   */
  listFailed?(): boolean;
  /**
   * How the last {@link renameThread} or {@link clear} of `threadId` ended: `null` once it is made,
   * or why it was not. A store that refuses one lists the thread as it was from then on, and the
   * element lists again and says why.
   *
   * Optional: asked right after each rename or delete, and by `<ag-ui-threads>` of any row that left
   * its list or got another title, as by a change made in the drawer. A store without it is taken to
   * have made it. It must not reject.
   */
  changeRefused?(threadId: string): Promise<ThreadRefusal | null>;
}

/**
 * What a {@link SessionStorageStore} keeps its keys under: two with the same are one record. A symbol
 * no entry exports, so that it is no part of what a host may call.
 */
export const KEPT_UNDER: unique symbol = Symbol("ag-ui-chat storage root");

/** The method by which a chat gives its store the text to hold out of the tab. Exported by no entry. */
export const HOLD_TEXT: unique symbol = Symbol("ag-ui-chat hold text");

/** The method by which the chat has its store write what it held. Exported by no entry. */
export const RELEASE_TEXT: unique symbol = Symbol("ag-ui-chat release text");

/** The method that reads the messages of a thread that are held, and none in the tab. Exported by no entry. */
export const HELD_MESSAGES: unique symbol = Symbol("ag-ui-chat held messages");

/** The method that does so for the run it left to go on from. Exported by no entry. */
export const HELD_CONTINUE: unique symbol = Symbol("ag-ui-chat held continue");

const THREAD_SUFFIX = "thread";
const THREADS_SUFFIX = "threads";
const MESSAGES_SUFFIX = "messages:";
const CHECKPOINT_SUFFIX = "checkpoint:";
const FORK_SUFFIX = "fork:";
const CONTINUE_SUFFIX = "continue:";
// Marks an id this store minted and nothing has been sent in yet. Dropped on
// the first save, so it never outlives the one question it answers.
const MINTED_SUFFIX = "minted:";

/** The storage-key root for a namespace; `""` is the root of an element with nothing to key on. */
function rootFor(namespace: string): string {
  return namespace === "" ? STORAGE_ROOT : `${STORAGE_ROOT}@${namespace}`;
}

/** The drawer-index entry; `titleCustom` (private) freezes a renamed title. */
interface StoredThread {
  threadId: string;
  title: string;
  titleCustom: boolean;
  preview: string;
  updatedAt: number;
}

/**
 * Default {@link ClientConversationStore}: per-tab `sessionStorage`.
 *
 * Survives full page reloads and same-tab navigation, clears on tab close.
 * Tracks multiple threads per tab: the active id under one key, message history
 * and checkpoint namespaced by id, and a small index feeding the drawer with no
 * server involved.
 *
 * An optional `namespace` scopes every key to one element, so two
 * `<ag-ui-chat>` instances on the same origin keep separate active-thread
 * pointers and drawer indexes instead of clobbering each other. The default
 * empty namespace keeps the origin-global keys.
 */
export class SessionStorageStore implements ClientConversationStore {
  readonly #root: string;
  readonly #writeFailure: WriteFailureReport = { reported: false };
  #held: HeldText = { withholds: () => false, values: new Map() };

  constructor(namespace = "") {
    this.#root = rootFor(namespace);
  }

  /**
   * Hold the text of a conversation in `held` while that withholds it, and read from there first.
   * The tab then gets what a store behind a server with `cacheMessages` off gives it: an empty
   * list, which says that the thread is real. A copy that is there already is left as it is.
   */
  [HOLD_TEXT](held: HeldText): void {
    this.#held = held;
  }

  /** Write what is held under this store's keys, each thread as of when it was saved. */
  [RELEASE_TEXT](): void {
    const held = this.#held.values;
    // A thread purged from the tab meanwhile stays gone.
    for (const { threadId } of this.#readThreads()) {
      const messages = held.get(this.#key(MESSAGES_SUFFIX + threadId));
      if (messages !== undefined) {
        this.#keep(threadId, JSON.parse(messages.value) as Message[], messages.at);
      }
      const left = held.get(this.#key(CONTINUE_SUFFIX + threadId));
      if (left !== undefined) {
        this.#write(this.#key(CONTINUE_SUFFIX + threadId), left.value);
      }
    }
    for (const key of [...held.keys()]) {
      if (key.startsWith(`${this.#root}:`)) {
        held.delete(key);
      }
    }
  }

  [HELD_MESSAGES](threadId: string): readonly Message[] | null {
    return this.#readHeld<Message[]>(MESSAGES_SUFFIX + threadId);
  }

  [HELD_CONTINUE](threadId: string): ContinueRecord | null {
    return this.#readHeld<ContinueRecord>(CONTINUE_SUFFIX + threadId);
  }

  get [KEPT_UNDER](): string {
    return this.#root;
  }

  /**
   * Move every key a store owns out of `from`'s namespace and into `to`'s.
   *
   * `<ag-ui-chat>` adopts an element-scoped conversation into a
   * principal-scoped one the first time a `user-key` arrives, which is a host
   * naming the user who was already there rather than a handover.
   *
   * Only this store's own suffixes move — the element's `collapsed` / `size` /
   * `theme` keys share the global root and are deliberately left where they
   * are. A value already present at the destination wins: the destination is
   * the durable record and the source is the stray this move exists to clear.
   * A refused write warns once per call.
   */
  static adopt(from: string, to: string): void {
    const fromRoot = `${rootFor(from)}:`;
    const toRoot = `${rootFor(to)}:`;
    const writeFailure: WriteFailureReport = { reported: false };
    for (const [key, suffix] of ownedKeys(fromRoot)) {
      const value = sessionStorage.getItem(key);
      const destination = toRoot + suffix;
      if (value !== null && sessionStorage.getItem(destination) === null) {
        writeStoredItem(destination, value, writeFailure);
      }
      sessionStorage.removeItem(key);
    }
  }

  /**
   * Forget everything a store holds for `namespace`.
   *
   * The logout primitive: `<ag-ui-chat>` calls it when its `user-key` changes,
   * and a host driving its own store can call it from its own sign-out path.
   * Deliberately narrow — it removes only keys under this exact namespace whose
   * suffix parses as one this store writes, so it can never reach another
   * element's conversation or the host's own `sessionStorage` entries.
   */
  static purge(namespace: string): void {
    for (const [key] of ownedKeys(`${rootFor(namespace)}:`)) {
      sessionStorage.removeItem(key);
    }
  }

  threadId(): string {
    return sessionStorage.getItem(this.#key(THREAD_SUFFIX)) ?? this.newThread();
  }

  newThread(): string {
    const id = randomUUID();
    this.#write(this.#key(THREAD_SUFFIX), id);
    this.#write(this.#key(MINTED_SUFFIX + id), "1");
    return id;
  }

  isUnsent(threadId: string): boolean {
    return (
      sessionStorage.getItem(this.#key(MINTED_SUFFIX + threadId)) !== null &&
      sessionStorage.getItem(this.#key(MESSAGES_SUFFIX + threadId)) === null
    );
  }

  loadMessages(threadId: string): Promise<readonly Message[] | null> {
    return Promise.resolve(this.#readJson<Message[]>(this.#key(MESSAGES_SUFFIX + threadId)));
  }

  saveMessages(threadId: string, messages: readonly Message[]): void {
    const key = this.#key(MESSAGES_SUFFIX + threadId);
    if (!this.#hold(key, messages)) {
      this.#keep(threadId, messages, Date.now());
    } else if (sessionStorage.getItem(key) === null) {
      this.#keep(threadId, [], Date.now());
    }
  }

  loadCheckpoint(threadId: string): NavigationCheckpoint | null {
    return this.#readJson<NavigationCheckpoint>(this.#key(CHECKPOINT_SUFFIX + threadId));
  }

  saveCheckpoint(threadId: string, checkpoint: NavigationCheckpoint | null): void {
    this.#writeJson(CHECKPOINT_SUFFIX + threadId, checkpoint);
  }

  loadContinue(threadId: string): ContinueRecord | null {
    return this.#readJson<ContinueRecord>(this.#key(CONTINUE_SUFFIX + threadId));
  }

  saveContinue(threadId: string, record: ContinueRecord | null): void {
    const held = this.#hold(this.#key(CONTINUE_SUFFIX + threadId), record);
    this.#writeJson(CONTINUE_SUFFIX + threadId, held ? null : record);
  }

  /** The fork `threadId` is still missing the earlier turns of, or `null`. */
  loadFork(threadId: string): ForkRecord | null {
    const stored = this.#readJson<Partial<Record<keyof ForkRecord, unknown>>>(
      this.#key(FORK_SUFFIX + threadId),
    );
    const run = stored?.run;
    if (typeof run !== "string" || run === "") {
      return null;
    }
    if (typeof stored?.first === "string") {
      return { run, first: stored.first };
    }
    // Not noted before the page went, so the copy kept here, which begins with it, says.
    const own = this.#readJson<Message[]>(this.#key(MESSAGES_SUFFIX + threadId));
    return { run, first: own?.[0]?.id ?? null };
  }

  /** Remember that `threadId` is missing its earlier turns, or forget it when given `null`. */
  saveFork(threadId: string, fork: ForkRecord | null): void {
    this.#writeJson(FORK_SUFFIX + threadId, fork);
  }

  clear(threadId: string): void {
    this.#hold(this.#key(MESSAGES_SUFFIX + threadId), null);
    sessionStorage.removeItem(this.#key(FORK_SUFFIX + threadId));
    sessionStorage.removeItem(this.#key(MESSAGES_SUFFIX + threadId));
    sessionStorage.removeItem(this.#key(CHECKPOINT_SUFFIX + threadId));
    this.saveContinue(threadId, null);
    sessionStorage.removeItem(this.#key(MINTED_SUFFIX + threadId));
    this.#writeThreads(this.#readThreads().filter((thread) => thread.threadId !== threadId));
    // Only drop the active pointer when the active thread itself is cleared, so
    // the next `threadId()` mints a fresh one. Deleting another thread from the
    // drawer must not disturb the conversation on screen.
    if (sessionStorage.getItem(this.#key(THREAD_SUFFIX)) === threadId) {
      sessionStorage.removeItem(this.#key(THREAD_SUFFIX));
    }
  }

  listThreads(): Promise<readonly ThreadMeta[]> {
    const metas = this.#readThreads()
      .map((thread) => {
        const key = this.#key(MESSAGES_SUFFIX + thread.threadId);
        const held = this.#held.values.get(key);
        return held === undefined
          ? thread
          : describe(thread, JSON.parse(held.value) as Message[], held.at);
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map(({ threadId, title, updatedAt, preview }) => ({ threadId, title, updatedAt, preview }));
    return Promise.resolve(metas);
  }

  setActiveThread(threadId: string): void {
    this.#write(this.#key(THREAD_SUFFIX), threadId);
  }

  renameThread(threadId: string, title: string): void {
    const threads = this.#readThreads();
    const entry = threads.find((thread) => thread.threadId === threadId);
    if (entry === undefined) {
      return;
    }
    entry.title = title;
    entry.titleCustom = true;
    this.#writeThreads(threads);
  }

  /**
   * Hold `value` for `key` where the text is withheld, and say whether it is. What was held before
   * is let go of otherwise, as what is written next is newer.
   */
  #hold(key: string, value: object | null): boolean {
    if (value !== null && this.#held.withholds()) {
      this.#held.values.set(key, { value: JSON.stringify(value), at: Date.now() });
      return true;
    }
    this.#held.values.delete(key);
    return false;
  }

  /** Write a thread's messages, and add or refresh its drawer metadata from them. */
  #keep(threadId: string, messages: readonly Message[], updatedAt: number): void {
    this.#write(this.#key(MESSAGES_SUFFIX + threadId), JSON.stringify(messages));
    sessionStorage.removeItem(this.#key(MINTED_SUFFIX + threadId));
    const threads = this.#readThreads();
    const index = threads.findIndex((thread) => thread.threadId === threadId);
    const known = threads[index] ?? {
      threadId,
      title: "",
      titleCustom: false,
      preview: "",
      updatedAt,
    };
    threads[index === -1 ? threads.length : index] = describe(known, messages, updatedAt);
    this.#writeThreads(threads);
  }

  #readThreads(): StoredThread[] {
    return this.#readJson<StoredThread[]>(this.#key(THREADS_SUFFIX)) ?? [];
  }

  #writeThreads(threads: readonly StoredThread[]): void {
    const key = this.#key(THREADS_SUFFIX);
    if (threads.length === 0) {
      sessionStorage.removeItem(key);
      return;
    }
    this.#write(key, JSON.stringify(threads));
  }

  /** Keep `value` under `suffix`, or remove what is there when given `null`. */
  #writeJson(suffix: string, value: object | null): void {
    const key = this.#key(suffix);
    if (value === null) {
      sessionStorage.removeItem(key);
      return;
    }
    this.#write(key, JSON.stringify(value));
  }

  #write(key: string, value: string): void {
    writeStoredItem(key, value, this.#writeFailure);
  }

  /** This store's fully-qualified key for a suffix (namespaced when set). */
  #key(suffix: string): string {
    return `${this.#root}:${suffix}`;
  }

  #readHeld<T>(suffix: string): T | null {
    const key = this.#key(suffix);
    return this.#held.values.has(key) ? this.#readJson<T>(key) : null;
  }

  /** Parse a held or stored JSON value, returning `null` when absent or corrupt. */
  #readJson<T>(key: string): T | null {
    const raw = this.#held.values.get(key)?.value ?? sessionStorage.getItem(key);
    if (raw === null) {
      return null;
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
}

/** `thread` as its latest `messages` describe it; a title given to it by hand stays. */
function describe(
  thread: StoredThread,
  messages: readonly Message[],
  updatedAt: number,
): StoredThread {
  const title = thread.titleCustom ? thread.title : deriveTitle(messages);
  return { ...thread, title, preview: derivePreview(messages), updatedAt };
}

/**
 * Every `sessionStorage` key under `root` that this store wrote, as
 * `[key, suffix]`.
 *
 * Collected into an array before the caller mutates anything: `sessionStorage`
 * is enumerated by index, and removing an entry mid-loop shifts the ones after
 * it out from under the cursor.
 *
 * The suffix test is what makes {@link SessionStorageStore.purge} safe to point
 * at a namespace. It matters most for the global root, which the element's own
 * `collapsed` / `size` / `theme` keys share — but it also means a namespace
 * whose name happens to be a prefix of another cannot reach into it, since the
 * remainder would have to parse as one of these suffixes.
 */
function ownedKeys(root: string): Array<readonly [string, string]> {
  const found: Array<readonly [string, string]> = [];
  for (let index = 0; index < sessionStorage.length; index += 1) {
    const key = sessionStorage.key(index);
    if (key === null || !key.startsWith(root)) {
      continue;
    }
    const suffix = key.slice(root.length);
    if (isOwnedSuffix(suffix)) {
      found.push([key, suffix]);
    }
  }
  return found;
}

/** Whether a key suffix belongs to the store (vs the element's own keys). */
function isOwnedSuffix(suffix: string): boolean {
  return (
    suffix === THREAD_SUFFIX ||
    suffix === THREADS_SUFFIX ||
    suffix.startsWith(MESSAGES_SUFFIX) ||
    suffix.startsWith(CHECKPOINT_SUFFIX) ||
    suffix.startsWith(FORK_SUFFIX) ||
    suffix.startsWith(CONTINUE_SUFFIX) ||
    suffix.startsWith(MINTED_SUFFIX)
  );
}
