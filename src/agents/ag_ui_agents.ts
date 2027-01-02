import type { AgentCapabilities } from "@ag-ui/core";
import {
  AGENT_CHANGE_EVENT,
  AGENTS_CHANGE_EVENT,
  AGENTS_ERROR_EVENT,
  AGENTS_TAG,
  ELEMENT_TAG,
  INBOX_CHANGE_EVENT,
  OPEN_THREAD_EVENT,
} from "../constants.js";
import { type ClientConversationStore, SessionStorageStore } from "../core/conversation_store.js";
import { earlyProperties } from "../core/early_properties.js";
import type { OpenThreadDetail } from "../core/events/open_thread_detail.js";
import { readFlag } from "../core/read_flag.js";
import { readUrl } from "../core/read_url.js";
import { RemoteConversationStore } from "../core/remote_conversation_store.js";
import { ThreadsWatch } from "../core/threads_watch.js";
import {
  isSafeMethod,
  readCredentials,
  reflectAttribute,
  retryUnauthorized,
  withCredentials,
  writeCredentials,
} from "../core/utils.js";
import { type MaybeAsync, whenReady } from "../core/when_ready.js";
import { AgentStore, MOUNTED_AGENT, type MountedChat } from "./agent_store.js";
import type {
  AgentChangeDetail,
  AgentEntry,
  AgentsChangeDetail,
  AgentsChat,
  AgentsErrorDetail,
  InboxChangeDetail,
  InboxRow,
  InboxServerRow,
  InboxState,
  InboxTransport,
} from "./types.js";

/** Each directory key that fills a chat attribute, and the attribute it fills. */
const CHAT_ATTRIBUTES = [
  ["endpoint", "endpoint"],
  ["tools_url", "data-tools-url"],
  ["threads_url", "data-threads-url"],
  ["runs_url", "data-runs-url"],
  ["skills_url", "data-skills-url"],
  ["skill_editor_url", "data-skill-editor-url"],
  ["routines_url", "data-routines-url"],
  ["attachments_url", "data-attachments-url"],
  ["transcribe_url", "data-transcribe-url"],
  ["capabilities_url", "data-capabilities-url"],
  ["connectors_url", "data-connectors-url"],
  ["named_agents_url", "data-named-agents-url"],
  ["widgets_url", "data-widgets-url"],
  ["mentions_url", "data-mentions-url"],
] as const satisfies readonly (readonly [keyof AgentEntry, string])[];

/**
 * The keys a server may be older than: an entry without one leaves the chat's
 * attribute as it is, the host's own or what the entry before it set.
 */
const KEPT_WHEN_ABSENT: readonly (keyof AgentEntry)[] = [
  "connectors_url",
  "named_agents_url",
  "widgets_url",
  "mentions_url",
];

/** Where a mounted chat keeps its {@link Mount}. */
const MOUNT: unique symbol = Symbol("mount");

/**
 * What a chat was last mounted on, and the providers that mounted it and were on the page with it
 * then, the last first; one back on the page since is at the end.
 */
interface Mount {
  readonly entry: AgentEntry;
  readonly holders: readonly AgUiAgents[];
}

type HeldChat = AgentsChat & MountedChat & { [MOUNT]?: Mount };

/**
 * `<ag-ui-agents>`: a headless provider for an agents home. It reads the
 * directory of agents (`data-agents-url`) and keeps the inbox of every
 * agent's threads fresh (`data-inbox-url`, by ETag polling or SSE), and mounts
 * its chat on the entry `agent` names, the first entry by default.
 *
 * It draws nothing. Its chat is the `<ag-ui-chat>` inside it, or the one set
 * as {@link chat}. Switching agents remounts that chat: it is taken out of the
 * document, given the entry's URLs and a store scoped to the entry's id, and
 * put back, which is how a chat applies its connect-time attributes. A run in
 * flight is cancelled on the way out, as any remount cancels it. A chat that
 * another provider mounted is put on this one's agent when it is moved in here,
 * or when a provider that borrowed it as its {@link chat} lets go of it.
 *
 * `<ag-ui-threads>` inside it, or naming it with `agents="<id>"`, lists the
 * conversations of the agent on screen. A lone `<ag-ui-chat>` needs none of
 * this and keeps working without a provider.
 */
export class AgUiAgents extends HTMLElement {
  static readonly observedAttributes: string[] = [
    "agent",
    "data-agents-url",
    "data-inbox-url",
    "data-inbox-transport",
  ];

  /** What the page set before the class was defined. First, ahead of the defaults of the other fields. */
  readonly #early = earlyProperties(this);
  /** Static request headers for the directory and inbox requests. */
  headers: Record<string, string> = {};
  /**
   * Live request headers, read per request and winning per key over
   * {@link headers}. A Promise is awaited before each request, and its
   * rejection fails that request with the same error, sending nothing.
   */
  getHeaders: (() => Record<string, string> | Promise<Record<string, string>>) | null = null;

  #agents: readonly AgentEntry[] = [];
  #inbox: readonly InboxRow[] = [];
  #explicit: AgentsChat | null = null;
  /** The entry the chat was last mounted on, and the chat it was mounted on. */
  #mounted: AgentEntry | null = null;
  #mountedOn: AgentsChat | null = null;
  #directoryEtag: string | null = null;
  #inboxEtag: string | null = null;
  /** Bumped per directory listing and on disconnect, so a late answer is dropped. */
  #listing = 0;
  /** Bumped per inbox read, stream frame and stop, for the same reason. */
  #reading = 0;
  /** Whether this was ever on a page: the attributes it is made with are no change to tell. */
  #started = false;
  /** Whether the inbox at this URL was ever read. */
  #inboxRead = false;
  /** The status the last inbox read failed with, `0` for no answer; `null` when it did not fail. */
  #inboxFailure: number | null = null;
  #unwatch: (() => void) | null = null;
  #watching: ThreadsWatch | null = null;
  /** The chat whose open-thread requests this provider answers. */
  #listeningOn: AgentsChat | null = null;
  /** Hears the chat moved in or out. Never disconnected: it goes with the element it watches. */
  readonly #moves = new MutationObserver(() => {
    AgUiAgents.#settle(this.#mountedOn);
    AgUiAgents.#settle(this.chat);
  });

  constructor() {
    super();
    this.#early.putBack();
    this.#moves.observe(this, { childList: true, subtree: true });
  }

  /** The directory as last listed. */
  get agents(): readonly AgentEntry[] {
    return this.#agents;
  }

  /** The inbox rows as last received, newest first. */
  get inbox(): readonly InboxRow[] {
    return this.#inbox;
  }

  /**
   * Whether {@link inbox} can be believed: `off` with no `data-inbox-url`, `loading` before the
   * first answer, `read`, or `failed` while the last read did, the rows being the ones before it.
   */
  get inboxState(): InboxState {
    return this.#stateAt(this.getAttribute("data-inbox-url"));
  }

  #stateAt(url: string | null): InboxState {
    if (this.#inboxFailure !== null) {
      return "failed";
    }
    if (this.#inboxRead) {
      return "read";
    }
    return url?.trim() ? "loading" : "off";
  }

  /**
   * The id of the entry the chat is mounted on, or `null` before the directory
   * is listed. Setting it mounts the chat on that entry.
   */
  get agent(): string | null {
    return this.#mounted?.id ?? null;
  }

  set agent(id: string) {
    reflectAttribute(this, "agent", id);
  }

  /** The chat this provider mounts: the one set here, else the first `<ag-ui-chat>` inside it. */
  get chat(): AgentsChat | null {
    return this.#explicit ?? this.querySelector<AgentsChat>(ELEMENT_TAG);
  }

  set chat(chat: AgentsChat | null) {
    const left = this.#explicit;
    this.#explicit = chat;
    this.#select();
    AgUiAgents.#settle(left);
  }

  /**
   * Whether a directory or inbox read, or a `GET` or `HEAD` through
   * {@link request}, refused with `401` goes once more after awaiting
   * {@link getHeaders} again, as on `<ag-ui-chat>`. Reflected as
   * `data-retry-unauthorized` and read at each request; off by default.
   */
  get retryUnauthorized(): boolean {
    return readFlag(this, "data-retry-unauthorized");
  }

  set retryUnauthorized(value: boolean) {
    this.toggleAttribute("data-retry-unauthorized", Boolean(value));
  }

  /** The cookie policy of the directory and inbox requests, as on `<ag-ui-chat>`. */
  get credentials(): RequestCredentials | null {
    return readCredentials(this);
  }

  set credentials(value: RequestCredentials | null) {
    writeCredentials(this, value);
  }

  connectedCallback(): void {
    this.#early.handOver();
    this.#started = true;
    this.#listen();
    this.#rejoin();
    void this.#listDirectory();
    this.#watchInbox();
  }

  disconnectedCallback(): void {
    this.#listing += 1;
    this.#stopInbox();
    this.#listen();
  }

  attributeChangedCallback(name: string, before: string | null, value: string | null): void {
    if (name === "agent") {
      this.#select();
    } else if (name === "data-agents-url") {
      this.#directoryEtag = null;
      // An upgrade reports the attributes already connected, ahead of the connect that reads.
      if (this.#started && this.isConnected) {
        void this.#listDirectory();
      }
    } else {
      if (name === "data-inbox-url" && value !== before) {
        this.#forgetInbox(before);
      }
      this.#watchInbox();
    }
  }

  /**
   * Read the directory and the inbox again now, and mount the chat if the entry
   * it should be on changed. A read that fails fires {@link AGENTS_ERROR_EVENT}
   * and does not reject.
   */
  async refresh(): Promise<void> {
    await Promise.all([this.#listDirectory(), this.#readInbox()]);
  }

  async #listDirectory(): Promise<void> {
    const url = readUrl(this, "data-agents-url");
    if (url === null) {
      return;
    }
    this.#listing += 1;
    const listing = this.#listing;
    const response = await this.#get(url, this.#directoryEtag);
    let agents: readonly AgentEntry[] | null = null;
    if (response?.ok === true) {
      try {
        agents = ((await response.json()) as { agents?: readonly AgentEntry[] }).agents ?? [];
      } catch {
        agents = null;
      }
    }
    if (listing !== this.#listing || response?.status === 304) {
      return;
    }
    if (agents === null) {
      const status = response?.status ?? 0;
      this.#emit<AgentsErrorDetail>(AGENTS_ERROR_EVENT, { during: "directory", status });
      return;
    }
    this.#directoryEtag = (response as Response).headers.get("ETag");
    this.#agents = agents;
    this.#emit<AgentsChangeDetail>(AGENTS_CHANGE_EVENT, { agents });
    this.#select();
  }

  /** Mount the chat on `agentId` and open `threadId` there; nothing opens off the directory. */
  async openThread(agentId: string, threadId: string): Promise<void> {
    this.agent = agentId;
    if (this.agent === agentId) {
      await this.chat?.switchThread(threadId);
    }
  }

  /**
   * `fetch(url, init)` as this provider authenticates: {@link headers} and
   * {@link getHeaders} under `init.headers` (which win per key), and
   * {@link credentials} unless `init` names its own. What an `<ag-ui-routines>`
   * or `<ag-ui-skills>` bound to the provider sends its requests through.
   */
  request(url: string, init: RequestInit = {}): Promise<Response> {
    return retryUnauthorized(
      this.#headers(),
      () => this.#headers(),
      (own) => {
        const headers = new Headers(own);
        new Headers(init.headers).forEach((value, name) => {
          headers.set(name, value);
        });
        const credentials = init.credentials ?? this.credentials ?? undefined;
        return fetch(url, {
          ...init,
          headers,
          ...(credentials === undefined ? {} : { credentials }),
        });
      },
      isSafeMethod(init) && this.retryUnauthorized,
    );
  }

  /**
   * What the entry the chat is on declares it can do, as AG-UI's
   * `AbstractAgent.getCapabilities()` answers it; `undefined` before a listing
   * and for an entry that declares nothing. Informative only: the chat draws
   * whatever the stream sends, declared or not.
   */
  async getCapabilities(): Promise<AgentCapabilities | undefined> {
    return this.#mounted?.capabilities;
  }

  /** Answer the open-thread requests of the chat in use, and only while connected. */
  #listen(): void {
    const chat = this.isConnected ? this.chat : null;
    if (chat === this.#listeningOn) {
      return;
    }
    this.#listeningOn?.removeEventListener(OPEN_THREAD_EVENT, this.#onOpenThread);
    chat?.addEventListener(OPEN_THREAD_EVENT, this.#onOpenThread);
    this.#listeningOn = chat;
  }

  /** Take a thread of another listed agent over the chat's own open, which stays in place. */
  readonly #onOpenThread = (event: Event): void => {
    const { agentId, threadId } = (event as CustomEvent<OpenThreadDetail>).detail;
    const target = this.#agents.find((agent) => agent.id === agentId);
    // A provider the chat was moved out of still hears it, and has nothing to open the thread on.
    if (event.currentTarget !== this.chat || event.defaultPrevented) {
      return;
    }
    if (target !== undefined && target.id !== this.#mounted?.id) {
      event.preventDefault();
      void this.openThread(target.id, threadId);
    }
  };

  #select(): void {
    this.#listen();
    const wanted = this.getAttribute("agent");
    const entry =
      wanted === null ? this.#agents[0] : this.#agents.find((agent) => agent.id === wanted);
    if (entry === undefined) {
      if (wanted !== null && this.#agents.length > 0) {
        console.warn(`<ag-ui-agents>: agent="${wanted}" is not in the directory.`);
      }
      return;
    }
    const chat = this.chat;
    const moved = !sameMount(entry, this.#mounted) || chat !== this.#mountedOn;
    this.#mounted = entry;
    if (moved) {
      this.#mount(chat, entry);
    } else {
      AgUiAgents.#settle(chat);
    }
  }

  /**
   * Back on the page with a chat a mount by another meanwhile dropped it from: held again, behind
   * those that have the chat.
   */
  #rejoin(): void {
    const chat: HeldChat | null = this.chat;
    const mount = chat?.[MOUNT];
    if (chat !== null && mount?.holders.includes(this) === false) {
      chat[MOUNT] = { entry: mount.entry, holders: [...mount.holders, this] };
      AgUiAgents.#settle(chat);
    }
  }

  /**
   * Put `chat` on the agent of the provider that has it now, if another mounted it since. A chat no
   * provider ever mounted waits for its provider's next listing or switch.
   */
  static #settle(chat: HeldChat | null): void {
    const mount = chat?.[MOUNT];
    if (chat === null || mount === undefined) {
      return;
    }
    const holder = holderOf(chat);
    if (holder === null || holder.#mounted === null) {
      return;
    }
    const entry = holder.#mounted;
    holder.#listen();
    if (sameMount(entry, mount.entry)) {
      holder.#mountedOn = chat;
    } else {
      holder.#mount(chat, entry);
    }
  }

  #mount(chat: AgentsChat | null, entry: AgentEntry): void {
    this.#mountedOn = chat;
    if (chat !== null) {
      this.#remount(chat, entry);
    }
    this.#emit<AgentChangeDetail>(AGENT_CHANGE_EVENT, { agent: entry });
  }

  /**
   * Put `chat` on `entry`: out of the document, its URLs and store set, and back
   * where it was. Set while detached, so none trips the connect-time warning.
   */
  #remount(chat: HeldChat, entry: AgentEntry): void {
    const parent = chat.parentNode;
    const next = chat.nextSibling;
    const others = (chat[MOUNT]?.holders ?? []).filter(
      (one) => one !== this && one.isConnected && one.chat === chat,
    );
    chat[MOUNT] = { entry, holders: [this, ...others] };
    // Left on the chat whatever store it holds, so that taking a host's store away finds the entry.
    chat[MOUNTED_AGENT] = () => (holderOf(chat) === null ? null : entry.id);
    chat.remove();
    for (const [key, attribute] of CHAT_ATTRIBUTES) {
      const value = entry[key];
      if (value === undefined && KEPT_WHEN_ABSENT.includes(key)) {
        continue;
      }
      if (value === null || value === undefined) {
        chat.removeAttribute(attribute);
      } else {
        chat.setAttribute(attribute, value);
      }
    }
    if (isProvidersStore(chat.conversationStore)) {
      chat.conversationStore = new AgentStore(entry.id);
    }
    parent?.insertBefore(chat, next);
  }

  #watchInbox(): void {
    this.#stopInbox();
    const url = readUrl(this, "data-inbox-url");
    if (!this.isConnected || url === null) {
      return;
    }
    const transport: InboxTransport =
      this.getAttribute("data-inbox-transport") === "stream" ? "stream" : "poll";
    const watch = new ThreadsWatch({
      url,
      transport,
      headers: () => this.#headers(),
      credentials: () => this.credentials ?? undefined,
      retryUnauthorized: () => this.retryUnauthorized,
      // Its rows are taken in there, with their ETag, so it hands the watch none.
      poll: () => this.#readInbox().then(() => undefined),
      seen: (etag) => {
        this.#reading += 1;
        this.#inboxEtag = etag;
      },
      changed: (rows) => {
        this.#takeInbox((rows as readonly InboxServerRow[]).map(toInboxRow));
      },
      failed: (status) => this.#failInbox(status),
      // After a failure none is named: the server sends no frame for the list a reconnect names,
      // so an inbox that had not changed would never be heard to be readable again.
      etag: () => (this.#inboxFailure === null ? this.#inboxEtag : null),
    });
    this.#watching = watch;
    this.#unwatch = watch.start();
  }

  #stopInbox(): void {
    this.#reading += 1;
    this.#unwatch?.();
    this.#unwatch = null;
    this.#watching = null;
  }

  /** One inbox read; an answer that a later read, a frame or a stop overtook is dropped. */
  async #readInbox(): Promise<void> {
    const url = readUrl(this, "data-inbox-url");
    if (url === null) {
      return;
    }
    this.#reading += 1;
    const reading = this.#reading;
    const response = await this.#get(url, this.#inboxEtag);
    let rows: readonly InboxRow[] | null = null;
    if (response?.ok === true) {
      try {
        const body = (await response.json()) as { threads?: readonly InboxServerRow[] };
        rows = (body.threads ?? []).map(toInboxRow);
      } catch {
        rows = null;
      }
    }
    if (reading !== this.#reading) {
      return;
    }
    if (response?.status === 304) {
      // Unchanged is no news, but that the inbox can be read again is.
      if (this.#inboxFailure !== null) {
        this.#takeInbox(this.#inbox);
      }
    } else if (rows === null) {
      // A stream that stays open sends no list it named before, so it is reopened for the whole
      // one. A stream that already failed keeps its own wait.
      if (this.#watching?.streaming === true && this.#inboxFailure === null) {
        this.#watchInbox();
      }
      this.#failInbox(response?.status ?? 0);
    } else {
      this.#inboxEtag = (response as Response).headers.get("ETag");
      this.#takeInbox(rows);
    }
  }

  #takeInbox(rows: readonly InboxRow[]): void {
    this.#inbox = rows;
    this.#inboxRead = true;
    this.#inboxFailure = null;
    this.#emit<InboxChangeDetail>(INBOX_CHANGE_EVENT, { threads: rows });
  }

  /** Told once for an outage and again when its status changes, not at each poll or reconnect. */
  #failInbox(status: number): void {
    if (status !== this.#inboxFailure) {
      this.#inboxFailure = status;
      this.#emit<AgentsErrorDetail>(AGENTS_ERROR_EVENT, { during: "inbox", status });
    }
  }

  /** Another URL is another inbox: neither the rows nor the ETag of the last one hold for it. */
  #forgetInbox(before: string | null): void {
    const was = this.#stateAt(before);
    this.#inboxEtag = null;
    this.#inbox = [];
    this.#inboxRead = false;
    this.#inboxFailure = null;
    if (this.#started && was !== this.inboxState) {
      this.#emit<InboxChangeDetail>(INBOX_CHANGE_EVENT, { threads: [] });
    }
  }

  /** GET with the live headers and the ETag last seen, or `null` on a network error. */
  async #get(url: string, etag: string | null): Promise<Response | null> {
    try {
      return await retryUnauthorized(
        this.#headers(),
        () => this.#headers(),
        (live) => {
          const headers = { ...live, ...(etag === null ? {} : { "If-None-Match": etag }) };
          return fetch(url, withCredentials({ headers }, this.credentials ?? undefined));
        },
        this.retryUnauthorized,
      );
    } catch {
      return null;
    }
  }

  #headers(): MaybeAsync<Record<string, string>> {
    return whenReady(this.getHeaders?.(), (live) => ({ ...this.headers, ...live }));
  }

  #emit<T>(type: string, detail: T): void {
    this.dispatchEvent(new CustomEvent<T>(type, { detail, bubbles: true, composed: true }));
  }
}

/**
 * The provider that has `chat`: the last that mounted it, is on the page and has it still, else the
 * one it is inside.
 */
function holderOf(chat: HeldChat): AgUiAgents | null {
  const around = chat.closest<AgUiAgents>(AGENTS_TAG);
  const held = chat[MOUNT]?.holders.find((one) => one.isConnected && one.chat === chat);
  return held ?? (around?.chat === chat ? around : null);
}

/** Whether `entry` puts the chat where `mounted` already has it: a re-listing remounts nothing. */
function sameMount(entry: AgentEntry, mounted: AgentEntry | null): boolean {
  return (
    mounted !== null &&
    entry.id === mounted.id &&
    CHAT_ATTRIBUTES.every(([key]) => entry[key] === mounted[key])
  );
}

/**
 * Whether `store` is one the provider replaces: the chat's built-in store, the
 * agent's store it handed over, or the remote the chat wrapped that one in.
 * Any other store, a remote the host made included, is the host's to key.
 */
function isProvidersStore(store: ClientConversationStore): boolean {
  return (
    store instanceof SessionStorageStore ||
    (store instanceof RemoteConversationStore && store.local instanceof AgentStore)
  );
}

function toInboxRow(row: InboxServerRow): InboxRow {
  const updatedAt = row.updated_at === null ? Number.NaN : Date.parse(row.updated_at);
  const base: InboxRow = {
    threadId: row.thread_id,
    agentId: row.agent_id,
    title: row.title,
    updatedAt,
    preview: row.preview,
  };
  if (row.status === undefined) {
    return base;
  }
  const lastRead = row.last_read_at;
  const unread =
    row.status !== "running" &&
    lastRead !== undefined &&
    (lastRead === null || updatedAt > Date.parse(lastRead));
  return {
    ...base,
    status: row.status,
    unread,
    ...(row.status === "failed" && typeof row.reason === "string" ? { reason: row.reason } : {}),
    ...(row.status === "waiting" && row.interrupts !== undefined
      ? { interrupts: row.interrupts }
      : {}),
    ...(row.status === "waiting" && typeof row.run_id === "string" ? { runId: row.run_id } : {}),
  };
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-agents": AgUiAgents;
  }
}
