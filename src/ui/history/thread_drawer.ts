import { ICON_CLOSE, ICON_DELETE, ICON_RENAME } from "../../constants.js";
import type { ThreadMeta } from "../../core/conversation_store.js";
import { RowTimes } from "../../core/row_times.js";
import { fillUiString } from "../fill_ui_string.js";
import { FocusTrap } from "../shell/focus_trap.js";
import { textButton } from "../shell/text_button.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../ui_strings.js";
import { ListNotice } from "./list_notice.js";
import { markdownToText } from "./markdown_to_text.js";
import { nestThreads, type ThreadNode } from "./nest_threads.js";
import { type RelativeTimeFormatter, relativeTime } from "./relative_time.js";

/**
 * How many conversations there have to be before the filter appears.
 *
 * A search box above a list you can already read in one glance is a control
 * asking to be used on nothing.
 */
export const FILTER_FROM = 8;

// Characters of a preview the row draws, counted after the markdown is gone.
const PREVIEW_DRAWN = 100;

/**
 * When the search box shows: from {@link FILTER_FROM} conversations (`auto`),
 * over any list (`always`), or not at all (`never`).
 */
export type ThreadsSearch = "auto" | "always" | "never";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Actions the host ({@link AgUiChat}) wires to the drawer's rows. */
export interface ThreadDrawerCallbacks {
  /** A row was picked — load that thread and make it active. */
  readonly onSelect: (threadId: string) => void;
  /** The "New chat" action — start a fresh thread. */
  readonly onNew: () => void;
  /** A row was renamed to `title`. */
  readonly onRename: (threadId: string, title: string) => void;
  /** A row was deleted (after the inline confirm). */
  readonly onDelete: (threadId: string) => void;
}

/**
 * The chat-history drawer: a slide-over listing the user's threads (title,
 * relative time, preview), with select / new / rename / delete actions, and a
 * line of its own for a list that is empty, still to come, or could not be read. Pure DOM, like {@link SkillsMenu}: the host appends
 * {@link element}, toggles it, feeds rows via {@link setThreads}, and acts on
 * the callbacks.
 *
 * A view only — it never mutates the store. After a callback the host updates
 * the store and calls {@link setThreads} to refresh. All visible text comes
 * from {@link UiStrings}; {@link setStrings} re-localizes a drawer built before
 * its strings resolved.
 */
export class ThreadDrawer {
  /** The drawer root (backdrop + panel). Append to the chat shell; hidden until opened. */
  readonly element: HTMLDivElement;

  readonly #callbacks: ThreadDrawerCallbacks;
  readonly #panel: HTMLDivElement;
  readonly #heading: HTMLSpanElement;
  readonly #newButton: HTMLButtonElement;
  readonly #list: HTMLDivElement;
  readonly #times = new RowTimes((timestamp) => this.#formatTime(timestamp));
  #formatRelativeTime: () => RelativeTimeFormatter | null = () => null;
  #strings: UiStrings;
  #threads: readonly ThreadMeta[] = [];
  /** Says over the rows that they are being read, or could not be. */
  readonly #notice = new ListNotice();
  /** Reads the list again, while it is known to have failed. */
  #again: (() => Promise<void>) | null = null;
  /** The change last refused, said at its row until the next one or a close. */
  #refused: { readonly threadId: string; readonly line: HTMLElement } | null = null;
  /** The rename field or the delete question open in a row, which a redraw puts back in it. */
  readonly #open = new Map<string, HTMLElement>();
  /** Set while the rows are drawn again: Chromium blurs a removed field, which is no commit. */
  #redrawing = false;
  #asking = false;
  #activeId = "";
  /** Dismisses the list without starting a new conversation. */
  #closeButton: HTMLButtonElement;
  /** Narrows the list. Only rendered once there is enough of a list to narrow. */
  #filter: HTMLInputElement;
  /** The current filter text, lowercased once rather than per row. */
  #query = "";
  #search: ThreadsSearch = "auto";

  /** Keeps Tab in the panel, and restores focus on close. */
  readonly #focusTrap: FocusTrap;

  constructor(callbacks: ThreadDrawerCallbacks, strings: UiStrings = DEFAULT_UI_STRINGS) {
    this.#callbacks = callbacks;
    this.#strings = strings;

    this.element = document.createElement("div");
    this.element.className = "drawer";
    this.element.setAttribute("part", "drawer");
    this.element.hidden = true;

    const backdrop = document.createElement("div");
    backdrop.className = "drawer-backdrop";
    backdrop.setAttribute("part", "drawer-backdrop");
    backdrop.addEventListener("click", () => this.close());

    this.#panel = document.createElement("div");
    this.#panel.className = "drawer-panel";
    this.#panel.setAttribute("part", "drawer-panel");
    this.#panel.setAttribute("role", "dialog");
    this.#panel.setAttribute("aria-modal", "true");
    this.#panel.setAttribute("aria-label", strings.chatHistory);
    this.#focusTrap = new FocusTrap(this.#panel);
    // Escape closes the drawer; Tab is trapped within the panel while it's open.
    this.#panel.addEventListener("keydown", (event) => this.#onPanelKeydown(event));

    const header = document.createElement("div");
    header.className = "drawer-header";
    header.setAttribute("part", "drawer-header");
    this.#heading = document.createElement("span");
    this.#heading.className = "drawer-title";
    this.#heading.setAttribute("part", "drawer-title");
    this.#heading.textContent = strings.chats;
    this.#newButton = textButton("drawer-new", "drawer-new", strings.newChat);
    this.#newButton.addEventListener("click", () => {
      this.close();
      this.#callbacks.onNew();
    });
    // An explicit way back. The backdrop closes on click, which is enough
    // wherever a strip of it is showing -- but the embedded placement widens
    // the panel to the full width of the host's box, so there is no backdrop
    // left to hit and the only exits were Escape, picking a row, or starting a
    // new conversation. The first is invisible and the last is destructive of
    // the thing you were looking at.
    this.#closeButton = iconButton("drawer-close", ICON_CLOSE, strings.closeHistory);
    this.#closeButton.addEventListener("click", () => this.close());
    header.append(this.#heading, this.#newButton, this.#closeButton);

    // Hidden until the list is long enough to be worth narrowing. A search box
    // above four conversations is a control asking to be used on something
    // already entirely visible.
    this.#filter = document.createElement("input");
    this.#filter.type = "search";
    this.#filter.className = "drawer-filter";
    this.#filter.setAttribute("part", "drawer-filter");
    this.#filter.placeholder = strings.searchConversations;
    this.#filter.setAttribute("aria-label", strings.searchConversations);
    this.#filter.addEventListener("input", () => {
      this.#query = this.#filter.value.trim().toLowerCase();
      this.#renderList();
    });

    this.#list = document.createElement("div");
    this.#list.className = "drawer-list";
    this.#list.setAttribute("part", "drawer-list");

    this.#panel.append(header, this.#filter, this.#notice.element, this.#list);
    this.element.append(backdrop, this.#panel);
  }

  /** Re-localize the drawer's chrome and rows (the host calls this on connect). */
  /**
   * Where to read the host's timestamp formatter, `null` for the built-in. Read
   * at every write, since a host may set the property at any time.
   *
   * The built-in is deliberately locale-neutral -- it words the time from the
   * component's strings, without `Intl`, so it never disagrees with a host's own
   * formatting by guessing a locale. That is a defensible default and a poor
   * requirement, so this is the way out.
   */
  readRelativeTimeFormatter(read: () => RelativeTimeFormatter | null): void {
    this.#formatRelativeTime = read;
  }

  /** This row's timestamp, through the host's formatter when it set one. */
  #formatTime(timestamp: number): string {
    const format = this.#formatRelativeTime();
    return format !== null ? format(timestamp) : relativeTime(timestamp, undefined, this.#strings);
  }

  setStrings(strings: UiStrings): void {
    this.#strings = strings;
    this.#panel.setAttribute("aria-label", strings.chatHistory);
    this.#heading.textContent = strings.chats;
    this.#newButton.textContent = strings.newChat;
    this.#closeButton.title = strings.closeHistory;
    this.#closeButton.setAttribute("aria-label", strings.closeHistory);
    this.#filter.placeholder = strings.searchConversations;
    this.#filter.setAttribute("aria-label", strings.searchConversations);
    this.#drawFailure();
    this.#renderList();
  }

  isOpen(): boolean {
    return !this.element.hidden;
  }

  open(): void {
    if (this.isOpen()) {
      return;
    }
    // Remember what had focus so it's restored on close, then move focus into
    // the panel (its first control) so keyboard users land inside the dialog.
    this.#focusTrap.capture();
    this.element.hidden = false;
    this.#followTimes();
    this.#newButton.focus();
  }

  close(): void {
    if (!this.isOpen()) {
      return;
    }
    this.element.hidden = true;
    this.#forgetRefused();
    this.#followTimes();
    this.#focusTrap.restore();
    for (const [threadId, open] of this.#open) {
      // A rename field is left to its blur, which commits it.
      if (!(open instanceof HTMLInputElement)) {
        this.#open.delete(threadId);
      }
    }
  }

  /** Stop the clock of the rows' times: the chat left the page. Its next draw starts it again. */
  stopTimes(): void {
    this.#times.follow(false);
  }

  /** Keep the rows' times current while they are open and on the page. */
  #followTimes(): void {
    this.#times.follow(this.isOpen() && this.element.isConnected);
  }

  toggle(): void {
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  /** Escape-to-close and a Tab focus trap while the dialog is open. */
  #onPanelKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      this.close();
      return;
    }
    this.#focusTrap.onKeydown(event);
  }

  /** Choose when the search box shows; the host's `data-threads-search`. */
  setSearchMode(mode: ThreadsSearch): void {
    this.#search = mode;
    this.#renderList();
  }

  /** The list is being read: without rows, say so once it takes a moment, and not that there are none. */
  setLoading(): void {
    if (this.#threads.length === 0) {
      this.#notice.loading(this.#strings.threadsLoading);
      this.#renderList();
    }
  }

  /**
   * Render the rows (or the empty state), highlighting the active thread. With `again` the list
   * could not be read and these are the rows still known: a line over them says so, and its button
   * calls `again`, which must not reject.
   */
  setThreads(
    threads: readonly ThreadMeta[],
    activeId: string,
    again: (() => Promise<void>) | null = null,
  ): void {
    this.#threads = threads;
    this.#activeId = activeId;
    this.#again = again;
    if (again === null && this.#notice.clear()) {
      this.#newButton.focus();
    }
    this.#drawFailure();
    this.#renderList();
  }

  #drawFailure(): void {
    if (this.#again !== null) {
      const { threadsUnavailable, threadsOutdated, tryAgain } = this.#strings;
      this.#notice.failed(
        this.#threads.length === 0 ? threadsUnavailable : threadsOutdated,
        tryAgain,
        this.#again,
      );
    }
  }

  /** Whether the change its callback now runs for was asked for here, rather than through the chat. */
  get asking(): boolean {
    return this.#asking;
  }

  /**
   * Say under `threadId`'s row that its rename or delete was refused, in the server's words if it
   * gave any. Read out only with `aloud`: who asked elsewhere is told there.
   */
  setRefused(
    threadId: string,
    change: "rename" | "delete",
    reason: string | null,
    aloud = true,
  ): void {
    const strings = this.#strings;
    const line = document.createElement("div");
    line.className = "drawer-row-refused";
    line.setAttribute("part", "drawer-row-refused");
    if (aloud) {
      line.setAttribute("role", "alert");
    }
    if (reason === null) {
      line.textContent =
        change === "rename" ? strings.threadRenameFailed : strings.threadDeleteFailed;
    } else {
      line.textContent = fillUiString(
        change === "rename" ? strings.threadRenameRefused : strings.threadDeleteRefused,
        { reason },
      );
    }
    this.#forgetRefused();
    this.#refused = { threadId, line };
    this.#renderList();
  }

  /** Let go of the rows, and of what was being done to one: another person is here. */
  forget(): void {
    this.#forgetRefused();
    this.setThreads([], "");
  }

  #ask(change: () => void): void {
    this.#asking = true;
    try {
      change();
    } finally {
      this.#asking = false;
    }
  }

  #forgetRefused(): void {
    this.#refused?.line.remove();
    this.#refused = null;
  }

  #renderList(): void {
    this.#times.clear();
    if (this.#refused?.line.isConnected === true) {
      // Said already: put back among the new rows, it would be read out again.
      this.#refused.line.removeAttribute("role");
    }
    const focused = this.#list.querySelector<HTMLElement>(":focus");
    this.#redrawing = true;
    this.#drawList();
    this.#redrawing = false;
    for (const [threadId, open] of this.#open) {
      if (!this.#list.contains(open)) {
        this.#open.delete(threadId);
      }
    }
    if (focused?.isConnected === true) {
      // A field still has its caret or selection.
      focused.focus({ preventScroll: true });
    }
    this.#followTimes();
  }

  #drawList(): void {
    this.#list.replaceChildren();
    const hideFilter =
      this.#search === "auto" ? this.#threads.length < FILTER_FROM : this.#search === "never";
    this.#filter.hidden = hideFilter;
    // Cleared as it goes, or the query outlives the control that set it: a
    // list that drops below the threshold while a query matches nothing shows
    // "no conversations match that" over conversations that are right there,
    // with nothing left on screen to clear. Reopening does not help either --
    // only a new drawer would.
    if (hideFilter && this.#query !== "") {
      this.#filter.value = "";
      this.#query = "";
    }
    this.#drawRows(this.#matching());
    const refused = this.#refused?.line;
    // Its row is not listed, or the filter leaves it out.
    if (refused !== undefined && !this.#list.contains(refused)) {
      this.#list.prepend(refused);
    }
  }

  #drawRows(shown: readonly ThreadMeta[]): void {
    if (this.#threads.length === 0 && this.#notice.pending) {
      return;
    }
    if (shown.length === 0) {
      const empty = document.createElement("div");
      empty.className = "drawer-empty";
      empty.setAttribute("part", "drawer-empty");
      // Two different situations wearing one sentence would be a small lie:
      // "no conversations yet" reads as data loss when what happened is that a
      // filter matched nothing.
      empty.textContent =
        this.#threads.length === 0 ? this.#strings.noConversations : this.#strings.noMatches;
      this.#list.appendChild(empty);
      return;
    }
    const groups = this.#groups(nestThreads(shown));
    for (const [label, nodes] of groups) {
      // One group would label the whole list, which says nothing the rows do not.
      if (groups.length > 1) {
        const heading = document.createElement("div");
        heading.className = "drawer-group-label";
        heading.setAttribute("part", "drawer-group-label");
        heading.setAttribute("role", "heading");
        heading.setAttribute("aria-level", "3");
        heading.textContent = label;
        this.#list.appendChild(heading);
      }
      for (const node of nodes) {
        this.#renderTree(node, this.#list, false);
      }
    }
  }

  /**
   * A row, then its children in a group under it. Nested rather than marked with
   * a depth, so each level's indent adds to its parent's without a rule per level.
   */
  #renderTree(node: ThreadNode, into: HTMLElement, child: boolean): void {
    into.appendChild(this.#renderRow(node.row, child));
    if (node.row.threadId === this.#refused?.threadId) {
      into.appendChild(this.#refused.line);
    }
    if (node.children.length === 0) {
      return;
    }
    const group = document.createElement("div");
    group.className = "drawer-children";
    group.setAttribute("part", "drawer-children");
    into.appendChild(group);
    for (const below of node.children) {
      this.#renderTree(below, group, true);
    }
  }

  /**
   * The top-level rows by age from local midnight, in list order within each group, empty
   * groups dropped. A date that does not parse is never today, so it lands in Older.
   */
  #groups(nodes: readonly ThreadNode[]): [string, ThreadNode[]][] {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const recent: ThreadNode[] = [];
    const week: ThreadNode[] = [];
    const older: ThreadNode[] = [];
    for (const node of nodes) {
      const at = node.row.updatedAt;
      (at >= today ? recent : at >= today - 7 * DAY_MS ? week : older).push(node);
    }
    const groups: [string, ThreadNode[]][] = [
      [this.#strings.threadsToday, recent],
      [this.#strings.threadsPreviousWeek, week],
      [this.#strings.threadsOlder, older],
    ];
    return groups.filter(([, inGroup]) => inGroup.length > 0);
  }

  /**
   * The rows the filter leaves.
   *
   * Title and preview both, because the title is often the model's summary of
   * a conversation and the thing being looked for is as likely to be a phrase
   * from inside it. Client-side over what the drawer already holds: the server
   * index is fetched whole, so a query would be a round trip to filter a list
   * already in memory.
   */
  #matching(): readonly ThreadMeta[] {
    if (this.#query === "") {
      return this.#threads;
    }
    return this.#threads.filter(
      (meta) =>
        meta.title.toLowerCase().includes(this.#query) ||
        markdownToText(meta.preview).toLowerCase().includes(this.#query),
    );
  }

  #renderRow(meta: ThreadMeta, child: boolean): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "drawer-row";
    row.setAttribute("part", "drawer-row");
    if (child) {
      row.classList.add("drawer-row--child");
      row.setAttribute("part", "drawer-row drawer-row-child");
    }
    if (meta.threadId === this.#activeId) {
      row.classList.add("drawer-row--active");
    }

    const select = document.createElement("button");
    select.type = "button";
    select.className = "drawer-row-select";
    select.setAttribute("part", "drawer-row-select");
    const title = document.createElement("span");
    title.className = "drawer-row-title";
    title.setAttribute("part", "drawer-row-title");
    title.textContent = meta.title;
    const time = document.createElement("span");
    time.className = "drawer-row-time";
    time.setAttribute("part", "drawer-row-time");
    this.#times.write(time, meta.updatedAt);
    const preview = document.createElement("span");
    preview.className = "drawer-row-preview";
    preview.setAttribute("part", "drawer-row-preview");
    // The one place markdown is removed: a preview may be the raw message.
    const drawn = markdownToText(meta.preview);
    preview.textContent =
      drawn.length <= PREVIEW_DRAWN ? drawn : `${drawn.slice(0, PREVIEW_DRAWN - 1).trimEnd()}…`;
    select.append(title);
    if (meta.routine !== undefined) {
      const badge = document.createElement("span");
      badge.className = "drawer-row-routine";
      badge.setAttribute("part", "drawer-row-routine");
      badge.title = fillUiString(this.#strings.routineBadge, { name: meta.routine.name });
      badge.textContent = meta.routine.name;
      select.append(badge);
    }
    select.append(time, preview);
    select.addEventListener("click", () => {
      this.close();
      this.#callbacks.onSelect(meta.threadId);
    });

    const rename = iconButton(
      "drawer-row-rename",
      ICON_RENAME,
      this.#strings.renameConversation,
      this.#strings.rename,
    );
    rename.addEventListener("click", () => this.#startRename(row, meta));

    const remove = iconButton(
      "drawer-row-delete",
      ICON_DELETE,
      this.#strings.deleteConversation,
      this.#strings.delete,
    );
    remove.addEventListener("click", () => this.#confirmDelete(row, meta));

    const actions = document.createElement("div");
    actions.className = "drawer-row-actions";
    actions.setAttribute("part", "drawer-row-actions");
    actions.append(rename, remove);

    const open = this.#open.get(meta.threadId);
    if (open === undefined) {
      row.append(select, actions);
    } else {
      row.append(open);
    }
    return row;
  }

  /** Swap a row for an inline rename input; Enter/blur commits, Escape cancels. */
  #startRename(row: HTMLDivElement, meta: ThreadMeta): void {
    this.#forgetRefused();
    const input = document.createElement("input");
    input.type = "text";
    input.className = "drawer-rename-input";
    input.setAttribute("part", "drawer-rename-input");
    input.value = meta.title;
    // One-shot: Enter, Escape and blur can all fire for a single edit, and the first ends it, so
    // that a rename isn't submitted twice.
    const end = (): boolean =>
      this.#open.get(meta.threadId) === input && this.#open.delete(meta.threadId);
    const commit = (): void => {
      if (!end()) {
        return;
      }
      const value = input.value.trim();
      if (value === "" || value === meta.title) {
        this.#renderList();
      } else {
        this.#ask(() => this.#callbacks.onRename(meta.threadId, value));
      }
    };
    const cancel = (): void => {
      if (end()) {
        this.#renderList();
      }
    };
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit();
      } else if (event.key === "Escape") {
        // Stop the panel's Escape handler from also closing the drawer.
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    });
    input.addEventListener("blur", () => {
      if (!this.#redrawing) {
        commit();
      }
    });
    this.#open.set(meta.threadId, input);
    row.replaceChildren(input);
    input.focus();
    input.select();
  }

  /** Swap a row for an inline "Delete? [Delete] [Cancel]" confirm. */
  #confirmDelete(row: HTMLDivElement, meta: ThreadMeta): void {
    this.#forgetRefused();
    const confirm = document.createElement("div");
    confirm.className = "drawer-confirm";
    confirm.setAttribute("part", "drawer-confirm");
    const label = document.createElement("span");
    label.className = "drawer-confirm-label";
    label.setAttribute("part", "drawer-confirm-label");
    label.textContent = this.#strings.deletePrompt;
    const yes = textButton("drawer-confirm-yes", "drawer-confirm-yes", this.#strings.delete);
    yes.addEventListener("click", () => {
      this.#open.delete(meta.threadId);
      this.#ask(() => this.#callbacks.onDelete(meta.threadId));
    });
    const no = textButton("drawer-confirm-no", "drawer-confirm-no", this.#strings.cancel);
    no.addEventListener("click", () => {
      this.#open.delete(meta.threadId);
      this.#renderList();
    });
    confirm.append(label, yes, no);
    this.#open.set(meta.threadId, confirm);
    row.replaceChildren(confirm);
  }
}

/**
 * A button that reads `glyph` alone, `label` its name and `title` its tooltip.
 * The glyph is an author-written constant, so it is assigned as it is.
 */
function iconButton(name: string, glyph: string, label: string, title = label): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = name;
  button.setAttribute("part", name);
  button.title = title;
  button.setAttribute("aria-label", label);
  button.innerHTML = glyph;
  return button;
}
