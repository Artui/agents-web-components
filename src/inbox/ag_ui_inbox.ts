import type { Interrupt } from "@ag-ui/core";
import type { InboxRow, InboxState } from "../agents/types.js";
import {
  AGENTS_CHANGE_EVENT,
  AGENTS_ERROR_EVENT,
  AGENTS_TAG,
  INBOX_ANSWER_EVENT,
  INBOX_CHANGE_EVENT,
  INBOX_SELECT_EVENT,
} from "../constants.js";
import { earlyProperties } from "../core/early_properties.js";
import { randomRunId } from "../core/random_run_id.js";
import { readUrl } from "../core/read_url.js";
import { RowTimes } from "../core/row_times.js";
import { reflectAttribute } from "../core/utils.js";
import { whenReady } from "../core/when_ready.js";
import { confirmPhrase } from "../tools/confirm_phrase.js";
import type { RelativeTimeFormatter } from "../ui/history/relative_time.js";
import { escapeUnseen } from "../ui/interrupts/escape_unseen.js";
import { DEFAULT_INBOX_STRINGS } from "./inbox_strings.js";
import { INBOX_STYLES } from "./inbox_styles.js";
import { inboxRelativeTime } from "./relative_time.js";
import type {
  InboxAnswerDetail,
  InboxAnswerOutcome,
  InboxItem,
  InboxKind,
  InboxProvider,
  InboxRowRenderer,
  InboxSelectDetail,
  InboxStrings,
  InboxStringsInput,
  InboxVariant,
} from "./types.js";

/** Where focus sat in the list before a redraw: the row's thread, its index and its control. */
interface Held {
  readonly threadId: string;
  readonly index: number;
  readonly control: string;
}

/** An answer given in place: the run it was for, and the string that says what came of it. */
interface Answer {
  readonly runId: string;
  said: "approved" | "denied" | "answeredElsewhere" | "answerFailed";
}

/** The provider events the inbox redraws on: new rows, new agent names, and a read that failed. */
const LISTEN_TO = [INBOX_CHANGE_EVENT, AGENTS_CHANGE_EVENT, AGENTS_ERROR_EVENT] as const;

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * `<ag-ui-inbox>`: the conversations that wait on the user, across every agent
 * of an `<ag-ui-agents>` provider -- an approval, a question, a client tool a
 * detached run parked on.
 *
 * It holds no rows of its own. It reads the provider's `inbox`, which the
 * provider keeps fresh by ETag polling or SSE as the host chose
 * (`data-inbox-transport`), and redraws on each change. A row picked fires the
 * cancelable {@link INBOX_SELECT_EVENT}, then has the provider open it in its
 * chat (`openThread`).
 *
 * A row whose every interrupt is a non-destructive approval, whose agent the
 * provider lists, and whose mount names the parked run (`runId`), also offers
 * Approve and Deny: they POST the mount's `resume/<run_id>/` with a detached
 * run and report the outcome as {@link INBOX_ANSWER_EVENT}. Such a row shows the
 * whole wording of every call it answers; any other cuts its summary to a line,
 * and is answered in its conversation.
 *
 * `variant="badge"` (the default) is a button counting the waiting
 * conversations that opens the list in a popover, for a host's navbar;
 * `variant="list"` is the list alone, for a home page's "needs you" section.
 * Bound to the provider named by `agents="<provider id>"`, else the nearest one
 * around it, or to the one set as {@link provider}.
 *
 * "Nothing needs you" is said only of an inbox that was read. One not read yet
 * says so, and one that could not be read offers Try again, over the rows it had.
 *
 * A host's node in the `icon` slot replaces the badge's tray, one in `empty`,
 * `loading` or `failed` that text, and one in `footer` sits under the list in
 * both variants.
 * Under `data-row-detail` a row adds its time, which
 * {@link formatRelativeTime} can word; {@link renderRow} replaces a row's
 * content.
 */
export class AgUiInbox extends HTMLElement {
  static readonly observedAttributes: string[] = ["agents", "variant", "data-row-detail"];

  /** What the page set before the class was defined. First, ahead of the defaults of the other fields. */
  readonly #early = earlyProperties(this);
  /**
   * The host's words for the built-in rows' times, `null` (the default) for the
   * {@link strings}. Read at each write, so one set on drawn rows applies by the
   * next minute's update. A time it throws for is said by the {@link strings}.
   */
  formatRelativeTime: RelativeTimeFormatter | null = null;

  readonly #badge: HTMLButtonElement;
  readonly #count: HTMLSpanElement;
  readonly #panel: HTMLDivElement;
  readonly #heading: HTMLParagraphElement;
  readonly #list: HTMLUListElement;
  readonly #empty: HTMLParagraphElement;
  readonly #loading: HTMLParagraphElement;
  readonly #failed: HTMLParagraphElement;
  readonly #stale: HTMLParagraphElement;
  readonly #retry: HTMLButtonElement;
  #renderRow: InboxRowRenderer | null = null;
  #provider: InboxProvider | null = null;
  /** The provider set by property, which wins over `agents` and the nearest one. */
  #explicit: InboxProvider | null = null;
  #items: readonly InboxItem[] = [];
  #strings: InboxStrings = DEFAULT_INBOX_STRINGS;
  #open = false;
  #root: Node | null = null;
  /** Set on first connect: a constructor may not write its host's attributes. */
  #upgraded = false;
  /** The last in-place answer of each listed thread; only one that failed can be sent again. */
  readonly #answers = new Map<string, Answer>();
  /** Set while a Try again pressed here is out. */
  #retrying = false;
  /** The formatter last warned about, so that one set is warned about once. */
  #warnedFormat: unknown;
  /** Fits each drawn wording again when its width changes: that wraps it anew. */
  readonly #fits = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      this.#fit(target as HTMLElement);
    }
  });
  /** The built-in rows' times, which move on with no change in the provider. */
  readonly #times = new RowTimes((timestamp) => this.#timeInWords(timestamp));

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(INBOX_STYLES);
    root.adoptedStyleSheets = [sheet];
    this.#badge = made("button", "badge", "badge");
    this.#badge.setAttribute("aria-haspopup", "dialog");
    this.#badge.setAttribute("aria-expanded", "false");
    const icon = document.createElement("slot");
    icon.name = "icon";
    icon.append(inboxIcon());
    this.#badge.append(icon);
    this.#count = made("span", "count", "count");
    this.#count.setAttribute("aria-hidden", "true");
    this.#badge.append(this.#count);
    this.#badge.addEventListener("click", () => this.#toggle(!this.#open));
    this.#badge.addEventListener("keydown", this.#closeOnEscape);
    this.#panel = made("div", "panel", "panel");
    this.#panel.id = "panel";
    this.#badge.setAttribute("aria-controls", "panel");
    this.#heading = made("p", "heading", "heading");
    this.#heading.id = "heading";
    this.#list = made("ul", "list", "list");
    this.#empty = slotted("empty");
    this.#loading = slotted("loading");
    this.#failed = slotted("failed");
    this.#stale = made("p", "stale", "stale");
    const messages = document.createElement("div");
    messages.setAttribute("role", "status");
    messages.append(this.#loading, this.#failed, this.#stale);
    this.#retry = made("button", "action retry", "retry-button");
    this.#retry.addEventListener("click", () => void this.#tryAgain());
    const footer = made("div", "footer", "footer");
    const footerSlot = document.createElement("slot");
    footerSlot.name = "footer";
    footer.append(footerSlot);
    this.#panel.append(this.#heading, messages, this.#retry, this.#list, this.#empty, footer);
    this.#panel.addEventListener("keydown", this.#onPanelKey);
    this.#panel.setAttribute("aria-labelledby", "heading");
    root.addEventListener("focusout", this.#onFocusOut);
    root.append(this.#badge, this.#panel);
    this.#render();
    this.#early.putBack();
  }

  /**
   * The provider this inbox reads. Setting it binds to that element and
   * ignores `agents` until it is set back to `null`.
   */
  get provider(): InboxProvider | null {
    return this.#provider;
  }

  set provider(provider: InboxProvider | null) {
    this.#explicit = provider;
    this.#bind();
  }

  /** `badge` (the default: a count that opens the list) or `list` (the list alone). */
  get variant(): InboxVariant {
    return this.getAttribute("variant") === "list" ? "list" : "badge";
  }

  set variant(variant: InboxVariant) {
    reflectAttribute(this, "variant", variant);
  }

  /** Whether rows draw the time they last changed (`data-row-detail`). */
  get rowDetail(): boolean {
    return this.hasAttribute("data-row-detail");
  }

  set rowDetail(on: boolean) {
    this.toggleAttribute("data-row-detail", Boolean(on));
  }

  /** A host's content for each row, inside its button; `null` (the default) draws the built-in. */
  get renderRow(): InboxRowRenderer | null {
    return this.#renderRow;
  }

  set renderRow(render: InboxRowRenderer | null) {
    this.#renderRow = render ?? null;
    this.#render();
  }

  /** The text the inbox draws, merged over the English defaults. */
  get strings(): InboxStrings {
    return this.#strings;
  }

  set strings(strings: InboxStringsInput) {
    this.#strings = { ...DEFAULT_INBOX_STRINGS, ...strings };
    this.#render();
  }

  /** The conversations that wait on the user, newest first, as the provider last listed them. */
  get items(): readonly InboxItem[] {
    return this.#items;
  }

  /** Whether the badge's list is open. Always `false` for `variant="list"`. */
  get open(): boolean {
    return this.#open;
  }

  set open(open: boolean) {
    this.#toggle(Boolean(open));
  }

  connectedCallback(): void {
    this.#early.handOver();
    this.#upgraded = true;
    this.#root = this.getRootNode();
    for (const type of LISTEN_TO) {
      this.#root.addEventListener(type, this.#onRootEvent);
    }
    this.#bind();
    this.#render();
    // One opened off the page has nothing listening, no box it was measured by and no focus.
    if (this.#open) {
      this.#arrive();
    }
  }

  disconnectedCallback(): void {
    for (const type of LISTEN_TO) {
      this.#root?.removeEventListener(type, this.#onRootEvent);
    }
    this.#root = null;
    this.#toggle(false);
    this.#unbind();
  }

  attributeChangedCallback(name: string): void {
    if (name === "agents") {
      this.#bind();
    } else if (name === "data-row-detail") {
      this.#render();
    } else {
      this.#toggle(false);
      this.#render();
    }
  }

  #bind(): void {
    const provider = this.#explicit ?? (this.#root === null ? null : this.#find());
    if (provider === this.#provider) {
      return;
    }
    this.#unbind();
    if (provider === null) {
      return;
    }
    this.#provider = provider;
    for (const type of LISTEN_TO) {
      provider.addEventListener(type, this.#onProviderEvent);
    }
    this.#read();
  }

  #unbind(): void {
    const provider = this.#provider;
    if (provider === null) {
      return;
    }
    for (const type of LISTEN_TO) {
      provider.removeEventListener(type, this.#onProviderEvent);
    }
    this.#provider = null;
    this.#read();
  }

  /** The provider named by `agents`, else the nearest `<ag-ui-agents>` around the inbox. */
  #find(): InboxProvider | null {
    const id = this.getAttribute("agents");
    if (id === null) {
      return this.closest<InboxProvider>(AGENTS_TAG);
    }
    const root = this.#root as Document | ShadowRoot;
    return root.getElementById(id) as InboxProvider | null;
  }

  /** A provider reporting in while the inbox has none, or holds one that left the page. */
  readonly #onRootEvent = (): void => {
    if (this.#provider === null || !this.#provider.isConnected) {
      this.#bind();
    }
  };

  readonly #onProviderEvent = (): void => {
    this.#read();
  };

  #read(): void {
    this.#items = (this.#provider?.inbox ?? []).filter(needsYou);
    const runs = new Map(this.#items.map((item) => [item.threadId, item.runId]));
    for (const [threadId, { runId }] of this.#answers) {
      // Gone, or parked again on another run, which nobody has answered.
      if (runs.get(threadId) !== runId) {
        this.#answers.delete(threadId);
      }
    }
    this.#render();
  }

  /**
   * What the provider says of its inbox; one that keeps no state has read it once it has an
   * `inbox`. One whose script has not run yet is going to read what its address names.
   */
  #state(): InboxState {
    const provider = this.#provider;
    if (provider === null) {
      return "off";
    }
    if (provider.inboxState !== undefined) {
      return provider.inboxState;
    }
    if (provider.inbox !== undefined) {
      return "read";
    }
    return readUrl(provider, "data-inbox-url") === null ? "off" : "loading";
  }

  async #tryAgain(): Promise<void> {
    if (this.#retrying) {
      return;
    }
    this.#retrying = true;
    this.#render();
    await this.#provider?.refresh?.();
    this.#retrying = false;
    this.#render();
  }

  #toggle(open: boolean): void {
    const next = open && this.variant === "badge";
    if (next === this.#open) {
      return;
    }
    this.#open = next;
    if (!next) {
      document.removeEventListener("pointerdown", this.#onOutside, true);
      window.removeEventListener("resize", this.#place);
    }
    this.#render();
    if (next && this.isConnected) {
      this.#arrive();
    }
  }

  /** What an open panel does on the page: hear a press outside and a resize, fit, take the focus. */
  #arrive(): void {
    document.addEventListener("pointerdown", this.#onOutside, true);
    window.addEventListener("resize", this.#place);
    this.#place();
    this.#list.querySelector<HTMLButtonElement>(".row-main")?.focus();
  }

  /** Measures the open panel unshifted, then slides it back inside the viewport's edges. */
  readonly #place = (): void => {
    this.#panel.style.setProperty("--_shift", "0px");
    const box = this.#panel.getBoundingClientRect();
    const overRight = box.right - document.documentElement.clientWidth;
    this.#panel.style.setProperty(
      "--_shift",
      `${Math.max(0, -box.left) - Math.max(0, overRight)}px`,
    );
  };

  readonly #onOutside = (event: Event): void => {
    if (!event.composedPath().includes(this)) {
      this.#toggle(false);
    }
  };

  /** Escape closes an open popover and hands focus to the badge; else the key is not ours. */
  readonly #closeOnEscape = (event: KeyboardEvent): boolean => {
    if (event.key !== "Escape" || !this.#open) {
      return false;
    }
    event.stopPropagation();
    this.#toggle(false);
    this.#badge.focus();
    return true;
  };

  /** Focus leaving for the page closes the popover where it went; a removed row moves it nowhere. */
  readonly #onFocusOut = (event: Event): void => {
    const next = (event as FocusEvent).relatedTarget;
    if (
      next instanceof Node &&
      !this.contains(next) &&
      !this.#badge.contains(next) &&
      !this.#panel.contains(next)
    ) {
      this.#toggle(false);
    }
  };

  readonly #onPanelKey = (event: KeyboardEvent): void => {
    if (this.#closeOnEscape(event)) {
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    // On a long wording the arrows scroll it, which is how the keyboard reads to its end.
    if ((event.composedPath()[0] as Element).classList.contains("wording")) {
      return;
    }
    const buttons = [...this.#list.querySelectorAll<HTMLButtonElement>(".row-main")];
    const at = buttons.indexOf((this.shadowRoot as ShadowRoot).activeElement as HTMLButtonElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    // Off the rows (the footer link) ArrowDown starts before the first row and ArrowUp at it.
    const from = at < 0 ? (step > 0 ? -1 : 0) : at;
    const next = buttons[(from + step + buttons.length) % buttons.length];
    if (next !== undefined) {
      event.preventDefault();
      next.focus();
    }
  };

  /** A formatter words the time only: one that fails must not cost the rows that wait. */
  #timeInWords(timestamp: number): string {
    const format = this.formatRelativeTime;
    // A host that is not typed may set `undefined`, which is none set, as `null` is.
    if (format !== null && format !== undefined) {
      try {
        return format(timestamp);
      } catch (error) {
        if (!Object.is(format, this.#warnedFormat)) {
          this.#warnedFormat = format;
          console.warn(
            "ag-ui-inbox: formatRelativeTime failed, so the inbox's own words say the time",
            error,
          );
        }
      }
    }
    return inboxRelativeTime(timestamp, this.#strings);
  }

  #render(): void {
    const strings = this.#strings;
    const badge = this.variant === "badge";
    const count = this.#items.length;
    const state = this.#state();
    const failed = state === "failed";
    const said = failed && this.#retrying ? "loading" : state;
    const empty = count === 0 && state === "read";
    if (this.#upgraded) {
      this.toggleAttribute("data-empty", empty);
      this.setAttribute("data-count", String(count));
    }
    this.#badge.hidden = !badge;
    this.#badge.setAttribute(
      "aria-label",
      count > 0 || said === "read"
        ? strings.badge.replace("{count}", String(count))
        : strings[said === "off" ? "label" : said],
    );
    this.#badge.setAttribute("aria-expanded", String(this.#open));
    // A closed badge with no mark reads as nothing waiting, which a failed read does not know.
    this.#count.hidden = count === 0 && !failed;
    this.#count.textContent = count === 0 ? "!" : count > 99 ? "99+" : String(count);
    this.#panel.hidden = badge && !this.#open;
    this.#panel.setAttribute("role", badge ? "dialog" : "group");
    if (badge) {
      this.#panel.removeAttribute("tabindex");
    } else {
      this.#panel.tabIndex = -1;
    }
    this.#heading.hidden = !badge;
    this.#heading.textContent = strings.label;
    this.#list.setAttribute("aria-label", strings.label);
    const held = this.#held();
    const retryHeld = (this.shadowRoot as ShadowRoot).activeElement === this.#retry;
    const read = this.#readTo();
    this.#times.clear();
    this.#fits.disconnect();
    this.#list.replaceChildren(...this.#items.map((item, index) => this.#row(item, index)));
    for (const wording of this.#wordings()) {
      this.#fit(wording);
      wording.scrollTop = read.get(placeOf(wording)) ?? 0;
      this.#fits.observe(wording);
    }
    this.#times.follow(this.isConnected);
    this.#list.hidden = count === 0;
    for (const [line, text, shown] of [
      [this.#empty, strings.empty, empty],
      [this.#loading, strings.loading, said === "loading"],
      [this.#failed, strings.failed, said === "failed" && count === 0],
      [this.#stale, strings.stale, said === "failed" && count > 0],
    ] as const) {
      line.hidden = !shown;
      const words = line.firstElementChild ?? line;
      // Written again, a live region is read out again.
      if (words.textContent !== text) {
        words.textContent = text;
      }
    }
    this.#retry.textContent = strings.retry;
    this.#retry.hidden = !failed || this.#provider?.refresh === undefined;
    // Not disabled, which would drop the focus of whoever pressed it.
    this.#retry.setAttribute("aria-disabled", String(this.#retrying));
    if (held !== null) {
      this.#refocus(held);
    } else if (retryHeld && this.#retry.hidden) {
      (this.#open && count === 0 ? this.#badge : this.#neighbour(0)).focus();
    }
  }

  #wordings(): HTMLElement[] {
    return [...this.#list.querySelectorAll<HTMLElement>(".wording")];
  }

  /** Marks a wording taller than its limit, and has the keyboard reach it, by a name, to scroll. */
  #fit(wording: HTMLElement): void {
    const scrolls = wording.scrollHeight > wording.clientHeight;
    if (scrolls === wording.hasAttribute("data-scrolls")) {
      return;
    }
    wording.toggleAttribute("data-scrolls", scrolls);
    if (scrolls) {
      wording.tabIndex = 0;
      wording.setAttribute("role", "group");
      wording.setAttribute("aria-label", this.#strings.approval);
    } else {
      wording.removeAttribute("tabindex");
      wording.removeAttribute("role");
      wording.removeAttribute("aria-label");
    }
  }

  /** How far each wording is scrolled, so that a redraw does not send its reader back to the top. */
  #readTo(): Map<string, number> {
    return new Map(this.#wordings().map((wording) => [placeOf(wording), wording.scrollTop]));
  }

  /** The row, its index and the control that hold focus in the list, to find after a redraw. */
  #held(): Held | null {
    const active = (this.shadowRoot as ShadowRoot).activeElement;
    const row = active?.closest<HTMLElement>(".row");
    if (active === null || active === undefined || row === null || row === undefined) {
      return null;
    }
    const control = ["approve", "deny", "wording"].find((name) => active.classList.contains(name));
    return {
      threadId: row.dataset["threadId"] as string,
      index: [...this.#list.children].indexOf(row),
      control: control ?? "row-main",
    };
  }

  /** Refocus the rebuilt control, else its row's button; a row gone hands focus to a neighbour. */
  #refocus(held: Held): void {
    const row = [...this.#list.children].find(
      (child) => (child as HTMLElement).dataset["threadId"] === held.threadId,
    );
    // A busy button takes no focus, nor does a wording that no longer scrolls.
    const control = row?.querySelector<HTMLElement>(
      `.${held.control}:is(button:enabled, [tabindex])`,
    );
    if (control !== null && control !== undefined) {
      control.focus();
    } else if (row !== undefined) {
      (row.querySelector(".row-main") as HTMLButtonElement).focus();
    } else if (this.#open) {
      this.#badge.focus();
    } else if (this.variant === "list") {
      this.#neighbour(held.index).focus();
    }
  }

  /** The row now at a gone row's index, else the last one before it, else the list itself. */
  #neighbour(index: number): HTMLElement {
    const rows = [...this.#list.children];
    const row = rows[Math.min(index, rows.length - 1)];
    return row === undefined ? this.#panel : (row.querySelector(".row-main") as HTMLElement);
  }

  #row(item: InboxItem, index: number): HTMLLIElement {
    const row = made("li", "row", "row");
    row.dataset["threadId"] = item.threadId;
    row.dataset["agentId"] = item.agentId;
    const main = made("button", "row-main", "row-button");
    const agent = this.#provider?.agents.find((entry) => entry.id === item.agentId);
    const custom = this.#renderRow?.(item) ?? null;
    const answered = agent !== undefined && answerable(item);
    if (custom !== null) {
      main.toggleAttribute("data-custom", true);
      main.append(custom);
    } else {
      this.#drawContent(main, item, agent?.name ?? "", !answered);
    }
    main.addEventListener("click", () => this.#select(item));
    row.append(main);
    if (answered) {
      const actions = this.#actions(item);
      const wording = custom === null ? this.#wording(item.interrupts) : null;
      if (wording !== null) {
        // The text and not its box, whose own name would be read out in place of it.
        const text = wording.firstElementChild as Element;
        text.id = `wording-${index}`;
        for (const button of actions.querySelectorAll("button")) {
          button.setAttribute("aria-describedby", text.id);
        }
        row.append(wording);
      }
      row.append(actions);
    }
    return row;
  }

  /** The built-in content: mark, title and agent, under detail the time, then the summary. */
  #drawContent(main: HTMLButtonElement, item: InboxItem, agentName: string, worded: boolean): void {
    const strings = this.#strings;
    const mark = made("span", "mark", "mark");
    mark.setAttribute("aria-hidden", "true");
    const title = document.createElement("span");
    title.className = "title";
    // An approval is answered in this row, so what names its thread hides nothing either.
    const approval = kindOf(item.interrupts[0] as Interrupt) === "approval";
    const name = approval ? escapeUnseen(item.title) : item.title;
    title.textContent = name === "" ? strings.untitled : name;
    if (agentName !== "") {
      const agent = made("span", "agent", "agent");
      agent.textContent = ` · ${agentName}`;
      title.append(agent);
    }
    main.append(mark, title);
    if (this.rowDetail) {
      main.toggleAttribute("data-detail", true);
      main.append(this.#times.draw(item.updatedAt));
    }
    main.append(this.#summary(item.interrupts, worded));
  }

  /** Approve and Deny, and what was answered, or that the answer failed. */
  #actions(item: InboxItem & { runId: string }): HTMLDivElement {
    const strings = this.#strings;
    const actions = made("div", "actions", "actions");
    const said = this.#answers.get(item.threadId)?.said;
    const failed = said === "answerFailed";
    const busy = said !== undefined && !failed;
    const approve = this.#action("approve", strings.approve, busy);
    approve.addEventListener("click", () => void this.#answer(item, true));
    const deny = this.#action("deny", strings.deny, busy);
    deny.addEventListener("click", () => void this.#answer(item, false));
    actions.append(approve, deny);
    if (said !== undefined) {
      const name = failed ? "answer-error" : "decision";
      const line = made("p", name, name);
      line.setAttribute("role", "status");
      line.textContent = strings[said];
      actions.append(line);
    }
    return actions;
  }

  #action(name: "approve" | "deny", label: string, busy: boolean): HTMLButtonElement {
    const button = made("button", `action ${name}`, `${name}-button`);
    button.textContent = label;
    button.disabled = busy;
    return button;
  }

  /** Answer every interrupt of the row at once: a partial answer is a `400`. */
  async #answer(item: InboxItem & { runId: string }, approved: boolean): Promise<void> {
    const provider = this.#provider;
    const entry = provider?.agents.find((agent) => agent.id === item.agentId);
    const last = this.#answers.get(item.threadId);
    const sent = last !== undefined && last.said !== "answerFailed";
    if (provider === null || entry === undefined || sent) {
      return;
    }
    const answer: Answer = { runId: item.runId, said: approved ? "approved" : "denied" };
    this.#answers.set(item.threadId, answer);
    this.#render();
    const status = await this.#post(provider, entry.endpoint, item, approved);
    const outcome: InboxAnswerOutcome =
      status >= 200 && status < 300
        ? "answered"
        : status === 404 || status === 409
          ? "elsewhere"
          : "failed";
    if (outcome !== "answered") {
      answer.said = outcome === "failed" ? "answerFailed" : "answeredElsewhere";
    }
    this.#render();
    this.dispatchEvent(
      new CustomEvent<InboxAnswerDetail>(INBOX_ANSWER_EVENT, {
        detail: {
          agentId: item.agentId,
          threadId: item.threadId,
          runId: item.runId,
          approved,
          outcome,
          status,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** The resume's HTTP status, or `0` on a network error. */
  async #post(
    provider: InboxProvider,
    endpoint: string,
    item: InboxItem & { runId: string },
    approved: boolean,
  ): Promise<number> {
    const base = new URL(endpoint.endsWith("/") ? endpoint : `${endpoint}/`, location.href);
    const url = new URL(`resume/${encodeURIComponent(item.runId)}/`, base);
    const resume = item.interrupts.map((interrupt) =>
      approved
        ? { interruptId: interrupt.id, status: "resolved", payload: { approved: true } }
        : { interruptId: interrupt.id, status: "cancelled" },
    );
    const body = {
      threadId: item.threadId,
      runId: randomRunId(),
      state: {},
      messages: [],
      tools: [],
      context: [],
      forwardedProps: { detach: true },
      resume,
    };
    const send = (live: Record<string, string> | undefined): Promise<Response> => {
      const init: RequestInit = {
        method: "POST",
        headers: {
          ...provider.headers,
          ...live,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify(body),
      };
      if (typeof provider.credentials === "string") {
        init.credentials = provider.credentials;
      }
      return fetch(url, init);
    };
    const source = provider.getHeaders?.();
    try {
      const response = await whenReady(source, send);
      // The detached run goes on without this reader; drained, not aborted, the stream ends cleanly.
      response.text().catch(() => undefined);
      return response.status;
    } catch {
      return 0;
    }
  }

  /**
   * The whole text of every call the row answers, or `null` for a lone call without any. It is beside the
   * row's button, not in it: a long one scrolls, so it takes focus, and a button may hold nothing
   * that does.
   */
  #wording(interrupts: readonly Interrupt[]): HTMLDivElement | null {
    const texts = interrupts.map((interrupt) => escapeUnseen(wordingOf(interrupt)));
    const wording = made("div", "wording", "wording");
    if (texts.length === 1) {
      const text = document.createElement("span");
      text.append(...texts);
      wording.append(text);
      return text.textContent === "" ? null : wording;
    }
    const calls = document.createElement("ol");
    for (const text of texts) {
      const call = document.createElement("li");
      // One press answers this call too, so a call the server sent no text for still counts.
      call.textContent = text === "" ? this.#strings.approval : text;
      calls.append(call);
    }
    wording.append(calls);
    return wording;
  }

  /**
   * What the row waits on: its first interrupt's kind and, when `worded`, its message and how
   * many more there are.
   */
  #summary(interrupts: readonly Interrupt[], worded: boolean): HTMLSpanElement {
    const strings = this.#strings;
    const first = interrupts[0] as Interrupt;
    const kind = kindOf(first);
    const summary = made("span", "summary", "summary");
    const label = document.createElement("span");
    label.className = "kind";
    label.dataset["kind"] = kind;
    label.textContent = strings[kind];
    summary.append(label);
    if (kind === "approval" && isDestructive(first)) {
      const destructive = made("span", "destructive", "destructive");
      destructive.textContent = ` · ${strings.destructive}`;
      summary.append(destructive);
    }
    if (!worded) {
      return summary;
    }
    const wording = wordingOf(first);
    if (wording !== "") {
      // An approval reads here as it does on the chat's own card.
      summary.append(`: ${kind === "approval" ? escapeUnseen(wording) : wording}`);
    }
    if (interrupts.length > 1) {
      summary.append(` ${strings.more.replace("{count}", String(interrupts.length - 1))}`);
    }
    return summary;
  }

  #select(item: InboxItem): void {
    const proceed = this.dispatchEvent(
      new CustomEvent<InboxSelectDetail>(INBOX_SELECT_EVENT, {
        detail: { agentId: item.agentId, threadId: item.threadId },
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    this.#toggle(false);
    if (proceed) {
      // A rejected load leaves the chat where it was; the row stays until the inbox says otherwise.
      this.#provider?.openThread(item.agentId, item.threadId).catch(() => undefined);
    }
  }
}

/** Whether a row is answered in place: its run is named and every call is a safe approval. */
function answerable(item: InboxItem): item is InboxItem & { runId: string } {
  return (
    typeof item.runId === "string" &&
    item.interrupts.every(
      (interrupt) => kindOf(interrupt) === "approval" && !isDestructive(interrupt),
    )
  );
}

/** An interrupt's text: an approval's `x-confirm`, else its message; empty when it has none. */
function wordingOf(interrupt: Interrupt): string {
  const phrase = kindOf(interrupt) === "approval" ? confirmPhrase(interrupt) : undefined;
  const wording: unknown = phrase ?? interrupt.message;
  return typeof wording === "string" ? wording : "";
}

/** A wording's row and text: a changed text is another one, read from its top. */
function placeOf(wording: HTMLElement): string {
  const row = wording.parentElement as HTMLElement;
  return JSON.stringify([row.dataset["threadId"], wording.textContent]);
}

/** Whether a row waits on the user: a parked run with at least one interrupt. */
function needsYou(row: InboxRow): row is InboxItem {
  return row.status === "waiting" && row.interrupts !== undefined && row.interrupts.length > 0;
}

function metadataOf(interrupt: Interrupt): Record<string, unknown> {
  const metadata = (interrupt as { metadata?: unknown }).metadata;
  return typeof metadata === "object" && metadata !== null
    ? (metadata as Record<string, unknown>)
    : {};
}

/** The interrupt's `metadata.kind`; one this element does not know waits on an action. */
function kindOf(interrupt: Interrupt): InboxKind {
  const kind = metadataOf(interrupt)["kind"];
  return kind === "approval" || kind === "question" ? kind : "external";
}

/** Destructive unless the server says otherwise: a missing flag is not a safe one. */
function isDestructive(interrupt: Interrupt): boolean {
  return metadataOf(interrupt)["destructive"] !== false;
}

/** An element with its class and its part; a button never submits. */
function made<K extends "button" | "div" | "li" | "p" | "span" | "ul">(
  tag: K,
  className: string,
  part: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (tag === "button") {
    element.setAttribute("type", "button");
  }
  element.className = className;
  element.setAttribute("part", part);
  return element;
}

/** A line of text a host can replace: its slot, whose fallback holds the inbox's own words. */
function slotted(name: "empty" | "loading" | "failed"): HTMLParagraphElement {
  const line = made("p", name, name);
  const slot = document.createElement("slot");
  slot.name = name;
  line.append(slot);
  return line;
}

/** An inbox tray, drawn rather than a glyph so it follows `currentColor` and the font size. */
function inboxIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.75");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("part", "icon");
  const tray = document.createElementNS(SVG_NS, "path");
  tray.setAttribute("d", "M3 13h5l1.5 3h5L16 13h5");
  const box = document.createElementNS(SVG_NS, "path");
  box.setAttribute("d", "M5.5 5h13L21 13v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z");
  svg.append(tray, box);
  return svg;
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-inbox": AgUiInbox;
  }
}
