import {
  AGENT_CHANGE_EVENT,
  AGENTS_TAG,
  ICON_DELETE,
  ICON_RENAME,
  RUN_FINISHED_EVENT,
  THREAD_EVENT,
  THREAD_TITLE_EVENT,
  THREADS_CHANGE_EVENT,
  THREADS_SELECT_EVENT,
} from "../constants.js";
import { earlyProperties } from "../core/early_properties.js";
import type { ThreadsChangeDetail } from "../core/events/threads_change_detail.js";
import { RowTimes } from "../core/row_times.js";
import { reflectAttribute } from "../core/utils.js";
import { showLate } from "../ui/busy/show_late.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { ListNotice } from "../ui/history/list_notice.js";
import { markdownToText } from "../ui/history/markdown_to_text.js";
import { nestThreads, type ThreadNode } from "../ui/history/nest_threads.js";
import { threadsRelativeTime } from "./relative_time.js";
import { DEFAULT_THREADS_STRINGS } from "./threads_strings.js";
import { THREADS_STYLES } from "./threads_styles.js";
import type {
  ThreadRow,
  ThreadsChat,
  ThreadsMark,
  ThreadsRowRenderer,
  ThreadsSelectDetail,
  ThreadsStrings,
  ThreadsStringsInput,
  ThreadsVariant,
} from "./types.js";

/** The part of an `<ag-ui-agents>` provider the list reads, kept structural so this entry never imports it. */
type ThreadsProvider = HTMLElement & { readonly chat: HTMLElement | null };

/** The chat events the list re-lists on: a switch, a new title, a run that moved a thread up. */
const LISTEN_TO = [THREAD_EVENT, THREAD_TITLE_EVENT, RUN_FINISHED_EVENT] as const;

/** The row picked, until its conversation is on screen. */
interface OpeningRow {
  readonly threadId: string;
  readonly mark: HTMLElement;
  readonly loaded: () => void;
}

/** Characters of a preview a row draws, after the markdown is gone, as the chat's drawer cuts it. */
const PREVIEW_DRAWN = 100;

/**
 * `<ag-ui-threads>`: the conversations of one `<ag-ui-chat>`, as a list or as
 * a strip of pills, for a host that draws its own bar or rail.
 *
 * It holds no conversations of its own. It lists the chat's
 * `conversationStore`, marks the thread on screen, and drives the chat's public
 * thread API: a row picked calls `switchThread` (which cancels a run in flight,
 * as the chat's own list does), a delete (behind an inline confirm, in both
 * variants) calls `deleteThread`, and under `data-rename` an inline rename
 * calls `renameThread`. Under `data-row-detail` a list row adds its time, its
 * preview and an unread mark; {@link renderRow} replaces a row's content, and
 * a child in the `empty` slot replaces the empty text. A child session is drawn
 * in a group under its parent's row while the list holds the parent, as in the
 * chat's drawer.
 *
 * Bound by `for="<chat id>"`, looked up in the list's own root (the document,
 * or the shadow root it sits in), or by setting {@link chat}. Without either,
 * it binds to the chat of an `<ag-ui-agents>` provider: the one named by
 * `agents="<provider id>"`, else the nearest one around it, following the
 * provider as it moves its chat between agents. `for` wins over a provider.
 * A chat that is not there yet is picked up when it first reports its thread.
 */
export class AgUiThreads extends HTMLElement {
  static readonly observedAttributes: string[] = [
    "for",
    "agents",
    "variant",
    "data-row-detail",
    "data-rename",
  ];

  /** What the page set before the class was defined. First, ahead of the defaults of the other fields. */
  readonly #early = earlyProperties(this);
  readonly #list: HTMLUListElement;
  readonly #empty: HTMLParagraphElement;
  readonly #emptyText: HTMLSlotElement;
  #chat: ThreadsChat | null = null;
  /** The chat set by property, which wins over `for`. */
  #explicit: ThreadsChat | null = null;
  #rows: readonly ThreadRow[] = [];
  #strings: ThreadsStrings = DEFAULT_THREADS_STRINGS;
  #confirming: string | null = null;
  #renaming: string | null = null;
  #opening: OpeningRow | null = null;
  /** The change last refused, said after its row until the next one or a pick. */
  #refused: {
    readonly threadId: string;
    readonly item: HTMLLIElement;
    readonly line: HTMLElement;
  } | null = null;
  /** Says over the rows that they are being read, or could not be. */
  readonly #notice = new ListNotice();
  /** Whether the last listing failed, which the notice says over the rows. */
  #failed = false;
  /** The last change asked of each row, whose refusal alone is said. Emptied with the rows. */
  readonly #asked = new Map<string, object>();
  /** The rows whose change was refused, until the next list, which puts them back. */
  readonly #undone = new Set<string>();
  /** The chat's `user-key`, whose rows these are. Watched, as the chat reports its own change only once loaded. */
  #owner = "";
  readonly #ownerWatch = new MutationObserver(() => this.#onOwner());
  /** The store the rows are of; `null` before the chat's first list. */
  #listedOf: ThreadsChat["conversationStore"] | null = null;
  /** The rename field's text, kept so a redraw mid-edit hands it to the new field. */
  #renameDraft = "";
  #renderRow: ThreadsRowRenderer | null = null;
  /** Set while rows are swapped: Chromium blurs a removed field, which is no commit. */
  #swapping = false;
  /** Bumped per listing, so a slow response that lands after a newer one is dropped. */
  #listing = 0;
  #pending: Promise<void> | null = null;
  #root: Node | null = null;
  /** The provider whose chat this list follows, while it binds through one. */
  #provider: ThreadsProvider | null = null;
  /** The built-in rows' times, which move on with no change in the chat. */
  readonly #times = new RowTimes((timestamp) => {
    const format = this.#chat?.formatRelativeTime ?? null;
    return format === null ? threadsRelativeTime(timestamp, this.#strings) : format(timestamp);
  });

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(THREADS_STYLES);
    root.adoptedStyleSheets = [sheet];
    this.#list = make("ul", "list", "list");
    this.#empty = make("p", "empty", "empty");
    this.#empty.hidden = true;
    this.#emptyText = document.createElement("slot");
    this.#emptyText.name = "empty";
    this.#empty.append(this.#emptyText);
    root.append(this.#notice.element, this.#list, this.#empty);
    this.#label();
  }

  /**
   * The chat this list drives. Setting it binds to that element and ignores
   * `for` until it is set back to `null`.
   */
  get chat(): ThreadsChat | null {
    return this.#chat;
  }

  set chat(chat: ThreadsChat | null) {
    this.#explicit = chat ?? null;
    this.#bind();
  }

  /** `list` (the default: rows down a rail) or `pills` (a strip that scrolls sideways, for a bar). */
  get variant(): ThreadsVariant {
    return this.getAttribute("variant") === "pills" ? "pills" : "list";
  }

  set variant(variant: ThreadsVariant) {
    reflectAttribute(this, "variant", variant);
  }

  /** Whether list rows draw their time, preview and unread mark (`data-row-detail`). */
  get rowDetail(): boolean {
    return this.hasAttribute("data-row-detail");
  }

  set rowDetail(on: boolean) {
    this.toggleAttribute("data-row-detail", Boolean(on));
  }

  /** Whether rows carry a rename control that calls the chat's `renameThread` (`data-rename`). */
  get rename(): boolean {
    return this.hasAttribute("data-rename");
  }

  set rename(on: boolean) {
    this.toggleAttribute("data-rename", Boolean(on));
  }

  /** A host's content for each row, inside its select button; `null` (the default) draws the built-in. */
  get renderRow(): ThreadsRowRenderer | null {
    return this.#renderRow;
  }

  set renderRow(render: ThreadsRowRenderer | null) {
    this.#renderRow = render ?? null;
    this.#render();
  }

  /** The text the list draws, merged over the English defaults. */
  get strings(): ThreadsStrings {
    return this.#strings;
  }

  set strings(strings: ThreadsStringsInput) {
    this.#strings = { ...DEFAULT_THREADS_STRINGS, ...strings };
    this.#label();
    if (this.#failed) {
      this.#sayFailed();
    }
    this.#render();
  }

  /** The rows on screen, as the store last listed them. */
  get threads(): readonly ThreadRow[] {
    return this.#rows;
  }

  connectedCallback(): void {
    this.#early.handOver();
    this.#root = this.getRootNode();
    this.#root.addEventListener(THREAD_EVENT, this.#onRootThread);
    this.#bind();
    // Rows listed while the list was off the page are not drawn again.
    this.#times.follow(true);
  }

  disconnectedCallback(): void {
    this.#root?.removeEventListener(THREAD_EVENT, this.#onRootThread);
    this.#root = null;
    this.#follow(null);
    this.#unbind();
  }

  attributeChangedCallback(name: string): void {
    if (name === "for" || name === "agents") {
      this.#bind();
    } else {
      this.#render();
    }
  }

  /**
   * Read the store again and redraw. The list does this itself after every
   * change the chat reports; call it when something else changed the store,
   * such as another tab. Calls made while one is in flight share the next.
   */
  refresh(): Promise<void> {
    if (this.#pending === null) {
      this.#pending = Promise.resolve().then(() => {
        this.#pending = null;
        return this.#relist();
      });
    }
    return this.#pending;
  }

  async #relist(): Promise<void> {
    const chat = this.#chat;
    // Before the chat's first thread its store is the unscoped default.
    if (chat === null || chat.threadId === null) {
      return;
    }
    this.#listing += 1;
    const listing = this.#listing;
    const store = chat.conversationStore;
    // A list known to be empty keeps saying so: a refresh follows each run, and would blink it.
    if (this.#rows.length === 0 && store !== this.#listedOf) {
      this.#notice.loading(this.#strings.loading);
      this.#render();
    }
    let rows: readonly ThreadRow[] | null = null;
    try {
      rows = await store.listThreads();
    } catch {
      // A store that rejects has not read its list either.
    }
    if (listing !== this.#listing) {
      return;
    }
    if (store !== chat.conversationStore) {
      // The host gave another meanwhile, as it may for another person.
      return this.refresh();
    }
    const failed = rows === null || store.listFailed?.() === true;
    this.#take(store, rows ?? (store === this.#listedOf ? this.#rows : []), failed);
  }

  /** Draw `rows` as the list of `store`; `failed` says they are those still known of one that could not be read. */
  #take(
    store: ThreadsChat["conversationStore"],
    rows: readonly ThreadRow[],
    failed: boolean,
  ): void {
    this.#followChanges(store, rows);
    this.#undone.clear();
    this.#rows = rows;
    this.#listedOf = store;
    this.#failed = failed;
    const focus = !failed && this.#notice.clear();
    if (failed) {
      this.#sayFailed();
    }
    this.#render();
    if (focus) {
      this.#focusFirst();
    }
  }

  /** Focus the first row or, with none, what the list has in place of them: a strip draws no empty text. */
  #focusFirst(): void {
    const first = this.#list.querySelector<HTMLElement>(".row-main");
    if (first !== null) {
      first.focus();
      return;
    }
    const rest = this.#empty.hidden ? this.#notice.element : this.#empty;
    rest.tabIndex = -1;
    rest.focus();
  }

  #sayFailed(): void {
    const { unavailable, outdated, tryAgain } = this.#strings;
    const text = this.#rows.length === 0 ? unavailable : outdated;
    this.#notice.failed(text, tryAgain, () => this.refresh());
  }

  /**
   * A row gone or retitled in `rows` may be a change asked for elsewhere, as in the chat's drawer,
   * which shows before the server answers: list again if it is refused.
   */
  #followChanges(store: ThreadsChat["conversationStore"], rows: readonly ThreadRow[]): void {
    const titles = new Map(rows.map((row) => [row.threadId, row.title]));
    for (const { threadId, title } of this.#rows) {
      if (titles.get(threadId) !== title && !this.#undone.has(threadId)) {
        void store.changeRefused?.(threadId).then((refusal) => {
          if (refusal !== null && store === this.#listedOf) {
            this.#undone.add(threadId);
            void this.refresh();
          }
        });
      }
    }
  }

  #bind(): void {
    const viaProvider = this.#explicit === null && !this.hasAttribute("for");
    this.#follow(viaProvider && this.#root !== null ? this.#findProvider() : null);
    const chat = this.#explicit ?? this.#lookup();
    if (chat === this.#chat) {
      return;
    }
    this.#unbind();
    if (chat === null) {
      return;
    }
    this.#chat = chat;
    for (const type of LISTEN_TO) {
      chat.addEventListener(type, this.#onChatEvent);
    }
    chat.addEventListener(THREADS_CHANGE_EVENT, this.#onThreadsChange);
    this.#owner = ownerOf(chat);
    this.#ownerWatch.observe(chat, { attributes: true, attributeFilter: ["user-key"] });
    void this.refresh();
  }

  /** Another person is at the chat: the rows go now, and not once theirs are here. */
  #onOwner(): void {
    const chat = this.#chat as ThreadsChat;
    const left = this.#owner;
    this.#owner = ownerOf(chat);
    // A first key names whoever is here already.
    if (left === "" || left === this.#owner) {
      return;
    }
    this.#forget();
    // Off the page the chat still has the last person's store; back on it, it reports its thread.
    if (chat.isConnected) {
      void this.refresh();
    }
  }

  /** Let go of the rows, those still on their way included, and of what was being done to one. */
  #forget(): void {
    this.#endOpening();
    this.#refused = null;
    this.#confirming = null;
    this.#asked.clear();
    this.#listing += 1;
    this.#rows = [];
    this.#listedOf = null;
    this.#failed = false;
    this.#notice.clear();
    this.#render();
  }

  #unbind(): void {
    const chat = this.#chat;
    if (chat === null) {
      return;
    }
    for (const type of LISTEN_TO) {
      chat.removeEventListener(type, this.#onChatEvent);
    }
    chat.removeEventListener(THREADS_CHANGE_EVENT, this.#onThreadsChange);
    this.#ownerWatch.disconnect();
    this.#chat = null;
    this.#forget();
  }

  #lookup(): ThreadsChat | null {
    return this.#root !== null && this.hasAttribute("for")
      ? this.#named<ThreadsChat>("for")
      : ((this.#provider?.chat ?? null) as ThreadsChat | null);
  }

  /** The element whose id `attribute` holds, in the list's own tree. */
  #named<E extends HTMLElement>(attribute: string): E | null {
    const root = this.#root as Document | ShadowRoot;
    return root.getElementById(this.getAttribute(attribute) as string) as E | null;
  }

  /** The provider named by `agents`, else the nearest `<ag-ui-agents>` around the list. */
  #findProvider(): ThreadsProvider | null {
    return this.hasAttribute("agents")
      ? this.#named<ThreadsProvider>("agents")
      : this.closest<ThreadsProvider>(AGENTS_TAG);
  }

  #follow(provider: ThreadsProvider | null): void {
    if (provider === this.#provider) {
      return;
    }
    this.#provider?.removeEventListener(AGENT_CHANGE_EVENT, this.#onAgentChange);
    this.#provider = provider;
    provider?.addEventListener(AGENT_CHANGE_EVENT, this.#onAgentChange);
  }

  /** The provider moved its chat to another agent: the same element, now another agent's store. */
  readonly #onAgentChange = (): void => {
    this.#bind();
    void this.refresh();
  };

  /** A chat reporting in while the list has none, or holds one that left the page. */
  readonly #onRootThread = (): void => {
    if (this.#chat === null || !this.#chat.isConnected) {
      this.#bind();
    }
  };

  readonly #onChatEvent = (event: Event): void => {
    // Said once the conversation is drawn, which a run it then resumes does not hold up.
    if (event.type === THREAD_EVENT) {
      this.#endOpening();
    }
    void this.refresh();
  };

  /** A list the chat's watch received: drawn as it is, and newer than any listing in flight. */
  readonly #onThreadsChange = (event: Event): void => {
    this.#listing += 1;
    const { conversationStore } = event.currentTarget as unknown as ThreadsChat;
    this.#take(
      conversationStore,
      (event as CustomEvent<ThreadsChangeDetail>).detail.threads,
      false,
    );
  };

  /**
   * Arrow keys on a row's button move to the next row as drawn, nested ones too:
   * up and down a list, along a strip of pills the way it lies.
   */
  readonly #onArrow = (event: KeyboardEvent): void => {
    const pills = this.variant === "pills";
    const keys = pills ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (pills && this.#rtl) {
      keys.reverse();
    }
    const key = keys.indexOf(event.key);
    // With a modifier an arrow is the browser's: Alt goes back a page.
    if (key < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const mains = [...this.#list.querySelectorAll<HTMLElement>(".row-main:not([hidden])")];
    const next = mains[mains.indexOf(event.currentTarget as HTMLElement) + (key === 0 ? -1 : 1)];
    if (next !== undefined) {
      event.preventDefault();
      next.focus();
    }
  };

  get #rtl(): boolean {
    return getComputedStyle(this).direction === "rtl";
  }

  #label(): void {
    this.#list.setAttribute("aria-label", this.#strings.label);
  }

  /** Rename needs the attribute and a chat that has `renameThread`. */
  get #canRename(): boolean {
    return this.rename && typeof this.#chat?.renameThread === "function";
  }

  #render(): void {
    const pills = this.variant === "pills";
    const activeId = this.#chat?.threadId ?? null;
    if (!this.#canRename || !this.#rows.some((row) => row.threadId === this.#renaming)) {
      this.#renaming = null;
    }
    if (this.#refused?.item.isConnected === true) {
      // Said already: put back among the new rows, it would be read out again.
      this.#refused.line.removeAttribute("role");
    }
    this.#times.clear();
    const items = nestThreads(this.#rows).flatMap((node) => this.#tree(node, activeId, false));
    if (
      this.#refused !== null &&
      !this.#rows.some((row) => row.threadId === this.#refused?.threadId)
    ) {
      items.unshift(this.#refused.item);
    }
    const focused = this.#focused();
    this.#swapping = true;
    this.#list.replaceChildren(...items);
    this.#swapping = false;
    this.#times.follow(this.isConnected);
    if (focused !== null) {
      this.#control(focused.threadId, focused.control)?.focus();
    }
    const empty = this.#listedOf !== null && this.#rows.length === 0 && !this.#notice.pending;
    this.#list.hidden = items.length === 0;
    this.#empty.hidden = !empty || pills;
    this.#emptyText.textContent = this.#strings.empty;
    this.toggleAttribute("data-empty", empty);
  }

  /** The row and control holding focus, so a redraw can hand it to their replacement. */
  #focused(): { readonly threadId: string; readonly control: string } | null {
    const active = (this.shadowRoot as ShadowRoot).activeElement;
    const threadId = active?.closest<HTMLElement>(".row")?.dataset["threadId"];
    if (active === null || threadId === undefined) {
      return null;
    }
    return { threadId, control: active.className };
  }

  /**
   * A row, and an item after it holding the list of its children, if it has any.
   * Beside the row and not in it, or a child under the pointer would hover its parent.
   */
  #tree(node: ThreadNode, activeId: string | null, child: boolean): HTMLLIElement[] {
    const { row, children } = node;
    const items = [this.#row(row, row.threadId === activeId, child)];
    if (this.#refused?.threadId === row.threadId) {
      items.push(this.#refused.item);
    }
    if (children.length === 0) {
      return items;
    }
    const group = make("ul", "children", "children");
    group.setAttribute("aria-label", row.title || this.#strings.untitled);
    group.append(...children.flatMap((each) => this.#tree(each, activeId, true)));
    const holder = document.createElement("li");
    holder.append(group);
    return [...items, holder];
  }

  #row(row: ThreadRow, active: boolean, child: boolean): HTMLLIElement {
    const state = `${active ? " row-active" : ""}${child ? " row-child" : ""}`;
    const item = make("li", "row", `row${state}`);
    item.dataset["threadId"] = row.threadId;
    item.toggleAttribute("data-active", active);
    const title = row.title === "" ? this.#strings.untitled : row.title;

    const main = make("button", "row-main", "row-button");
    if (active) {
      main.setAttribute("aria-current", "true");
    }
    const detail = this.rowDetail && this.variant === "list";
    const mark = markOf(row, detail);
    if (mark !== null) {
      item.dataset["status"] = mark;
    }
    const custom = this.#renderRow?.(row) ?? null;
    if (custom !== null) {
      main.append(custom);
    } else {
      this.#drawContent(main, row, title, mark, detail);
    }
    main.addEventListener("click", () => this.#select(row.threadId));
    main.addEventListener("keydown", this.#onArrow);
    item.append(main);
    if (this.#opening?.threadId === row.threadId) {
      item.append(this.#opening.mark);
    }
    if (this.#renaming === row.threadId) {
      main.hidden = true;
      item.append(this.#renameField(row));
      return item;
    }
    if (this.#canRename && this.#confirming !== row.threadId) {
      item.append(this.#renameButton(row, title));
    }
    this.#addDelete(item, main, row.threadId, title);
    return item;
  }

  /** The built-in content: the title and mark, and under detail a line of time and preview below. */
  #drawContent(
    main: HTMLButtonElement,
    row: ThreadRow,
    title: string,
    mark: ThreadsMark | null,
    detail: boolean,
  ): void {
    const head = [make("span", "title", "", title)];
    if (mark !== null) {
      head.push(make("span", "mark", `mark mark-${mark}`, this.#strings[mark]));
    }
    if (!detail) {
      main.append(...head);
      return;
    }
    if (row.unread === true) {
      head.push(make("span", "unread", "row-unread", this.#strings.unread));
    }
    const line = make("span", "head");
    line.append(...head);
    const sub = make("span", "sub");
    sub.append(this.#times.draw(row.updatedAt));
    const drawn = markdownToText(row.preview);
    if (drawn !== "") {
      const preview = make("span", "preview", "row-preview");
      preview.textContent =
        drawn.length <= PREVIEW_DRAWN ? drawn : `${drawn.slice(0, PREVIEW_DRAWN - 1).trimEnd()}…`;
      sub.append(preview);
    }
    main.toggleAttribute("data-detail", true);
    main.append(line, sub);
  }

  #renameButton(row: ThreadRow, title: string): HTMLButtonElement {
    const threadId = row.threadId;
    const button = make("button", "rename", "rename");
    button.innerHTML = ICON_RENAME;
    button.setAttribute(
      "aria-label",
      this.#strings.rename.replaceAll("{title}", () => title),
    );
    button.addEventListener("click", () => {
      this.#refused = null;
      this.#renaming = threadId;
      this.#renameDraft = row.title;
      this.#confirming = null;
      this.#render();
      const field = this.#control(threadId, "rename-input") as HTMLInputElement | null;
      field?.focus();
      field?.select();
    });
    return button;
  }

  /** The inline rename: Enter or leaving the field commits, Escape cancels; either ends it once. */
  #renameField(row: ThreadRow): HTMLInputElement {
    const input = make("input", "rename-input", "rename-input");
    input.type = "text";
    input.setAttribute("aria-label", this.#strings.renameInput);
    input.value = this.#renameDraft;
    input.addEventListener("input", () => {
      this.#renameDraft = input.value;
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        this.#endRename(row, input.value, true);
      } else if (event.key === "Escape") {
        // The list may sit in a host's dialog, which Escape would also close.
        event.preventDefault();
        event.stopPropagation();
        this.#endRename(row, null, true);
      }
    });
    input.addEventListener("blur", () => {
      if (!this.#swapping) {
        this.#endRename(row, input.value, false);
      }
    });
    return input;
  }

  /** Close the rename on `row`, renaming through the chat unless `value` is null, empty or unchanged. */
  #endRename(row: ThreadRow, value: string | null, refocus: boolean): void {
    if (this.#renaming !== row.threadId) {
      return;
    }
    this.#renaming = null;
    const title = value?.trim() ?? "";
    if (title !== "" && title !== row.title) {
      this.#rows = this.#rows.map((each) =>
        each.threadId === row.threadId ? { ...each, title } : each,
      );
      this.#chat?.renameThread?.(row.threadId, title);
      void this.#sayRefused(row.threadId, "rename");
    }
    this.#render();
    if (refocus) {
      this.#control(row.threadId, "rename")?.focus();
    }
  }

  #control(threadId: string, control: string): HTMLElement | null {
    return this.#list.querySelector<HTMLElement>(
      `.row[data-thread-id="${CSS.escape(threadId)}"] .${control}`,
    );
  }

  #addDelete(item: HTMLLIElement, main: HTMLButtonElement, threadId: string, title: string): void {
    const remove = make("button", "delete", "delete");
    remove.innerHTML = ICON_DELETE;
    remove.setAttribute(
      "aria-label",
      this.#strings.delete.replaceAll("{title}", () => title),
    );
    remove.addEventListener("click", () => {
      this.#refused = null;
      this.#confirming = threadId;
      this.#render();
      this.#control(threadId, "no")?.focus();
    });
    item.append(remove);
    if (this.#confirming !== threadId) {
      return;
    }
    item.toggleAttribute("data-confirming", true);
    main.hidden = true;
    remove.hidden = true;
    const confirm = make("div", "confirm", "confirm");
    const question = make("span", "", "", this.#strings.deleteConfirm);
    const yes = make("button", "yes", "", this.#strings.deleteYes);
    yes.addEventListener("click", () => this.#delete(threadId));
    const no = make("button", "no", "", this.#strings.deleteNo);
    no.addEventListener("click", () => {
      this.#confirming = null;
      this.#render();
    });
    confirm.append(question, yes, no);
    item.append(confirm);
  }

  #select(threadId: string): void {
    const proceed = this.dispatchEvent(
      new CustomEvent<ThreadsSelectDetail>(THREADS_SELECT_EVENT, {
        detail: { threadId },
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    if (!proceed || this.#chat === null) {
      return;
    }
    if (this.#refused !== null) {
      this.#refused.item.remove();
      this.#refused = null;
    }
    const opening = this.#markOpening(threadId);
    const done = (): void => {
      if (this.#opening === opening) {
        this.#endOpening();
      }
    };
    // A rejected load leaves the chat where it was, which the list already shows.
    this.#chat.switchThread(threadId).then(done, done);
  }

  /** Mark the row picked as busy once the load has taken a moment, and no other. */
  #markOpening(threadId: string): OpeningRow {
    if (this.#opening?.threadId === threadId) {
      return this.#opening;
    }
    this.#endOpening();
    const mark = make("span", "opening", "row-opening");
    const opening = { threadId, mark, loaded: showLate(mark, this.#strings.opening) };
    this.#opening = opening;
    this.#control(threadId, "row-main")?.after(mark);
    return opening;
  }

  #endOpening(): void {
    this.#opening?.loaded();
    this.#opening?.mark.remove();
    this.#opening = null;
  }

  #delete(threadId: string): void {
    this.#confirming = null;
    // Deleting a thread that is not on screen fires nothing on the chat.
    this.#rows = this.#rows.filter((row) => row.threadId !== threadId);
    this.#chat?.deleteThread(threadId);
    void this.#sayRefused(threadId, "delete");
    this.#render();
    void this.refresh();
  }

  /** Wait for the change just asked of the chat, and say after the thread's row if it was refused. */
  async #sayRefused(threadId: string, change: "rename" | "delete"): Promise<void> {
    const ask = {};
    this.#asked.set(threadId, ask);
    const refusal = (await this.#chat?.conversationStore.changeRefused?.(threadId)) ?? null;
    if (refusal === null) {
      return;
    }
    this.#undone.add(threadId);
    await this.refresh();
    if (this.#asked.get(threadId) !== ask) {
      return;
    }
    const strings = this.#strings;
    const { reason } = refusal;
    const text = reason === null ? strings[`${change}Failed`] : strings[`${change}Refused`];
    const line = make("p", "refused", "row-refused", fillUiString(text, { reason: reason ?? "" }));
    line.setAttribute("role", "alert");
    const item = make("li", "refusal");
    item.append(line);
    this.#refused = { threadId, item, line };
    this.#render();
    // A strip too narrow for it is scrolled to where it starts.
    const said = line.getBoundingClientRect();
    const strip = this.#list.getBoundingClientRect();
    if (said.left < strip.left || said.right > strip.right) {
      const left = this.#rtl ? said.right - strip.right : said.left - strip.left;
      this.#list.scrollBy({ left });
    }
  }
}

/** The one mark a row carries, or `null` for an idle, read row; under detail unread has its own. */
function markOf(row: ThreadRow, detail: boolean): ThreadsMark | null {
  if (row.status === "waiting" || row.status === "failed" || row.status === "running") {
    return row.status;
  }
  return row.unread === true && !detail ? "unread" : null;
}

/** Whose conversations `chat` lists. Its attribute, which it has before its class is defined. */
function ownerOf(chat: ThreadsChat): string {
  return chat.getAttributeNode("user-key")?.value ?? "";
}

/** An element with its class, its part if it has one, and its text; a button never submits. */
function make<K extends "button" | "div" | "input" | "li" | "p" | "span" | "ul">(
  tag: K,
  className: string,
  part = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (tag === "button") {
    made.setAttribute("type", "button");
  }
  made.className = className;
  if (part !== "") {
    made.setAttribute("part", part);
  }
  made.textContent = text;
  return made;
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-threads": AgUiThreads;
  }
}
