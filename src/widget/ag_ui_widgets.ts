import type { A2uiHostCatalog } from "../a2ui/a2ui_host_catalog.js";
import { hostCatalog } from "../a2ui/host_catalog.js";
import {
  WIDGET_DELETED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGET_LOADED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_SHARED_EVENT,
  WIDGET_TAG,
  WIDGETS_LOADED_EVENT,
} from "../constants.js";
import { earlyProperties } from "../core/early_properties.js";
import { readUrl } from "../core/read_url.js";
import { inTime } from "../core/utils.js";
import type { MaybeAsync } from "../core/when_ready.js";
import type { ClientTool } from "../tools/client_tool_registry.js";
import type { ArgumentDisplays } from "../tools/parse_argument_displays.js";
import { StatusLine } from "../ui/busy/status_line.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { nearestLocale } from "../ui/nearest_locale.js";
import type { ToolPayloadFormatter } from "../ui/progress/tool_call_card.js";
import type { AgUiWidget } from "./ag_ui_widget.js";
import { DeleteControl } from "./delete_control.js";
import { keptNames } from "./kept_names.js";
import { ON_PAPER } from "./on_paper.js";
import { MANAGED_MARK, passSlot } from "./pass_slot.js";
import { PRINT_ALL_TEXTS } from "./print_all_text.js";
import { printOnPaper } from "./print_on_paper.js";
import { PrintWait } from "./print_wait.js";
import { ReadTries } from "./read_tries.js";
import { RefreshClock } from "./refresh_clock.js";
import { ShareControl } from "./share_control.js";
import { SharedMark } from "./shared_mark.js";
import { timeInWords } from "./time_in_words.js";
import type {
  ListedWidget,
  Printable,
  WidgetAnswer,
  WidgetDeletedDetail,
  WidgetExporter,
  WidgetPinnedDetail,
  WidgetRow,
  WidgetScope,
  WidgetSharedDetail,
  WidgetStrings,
  WidgetStringsInput,
  WidgetsLoadedDetail,
} from "./types.js";
import {
  button,
  emit,
  hearOnPage,
  isOfMount,
  markFailed,
  part,
  requestAs,
  UNANSWERED,
  write,
} from "./utils.js";
import { WidgetClient } from "./widget_client.js";
import { DEFAULT_WIDGET_STRINGS } from "./widget_strings.js";
import { WIDGET_STYLES } from "./widget_styles.js";
import { WIDGETS_STYLES } from "./widgets_styles.js";

/** `"false"` takes the Delete button off every card. */
const DELETE_BUTTON = "data-delete-button";

/** `"false"` takes Share and Stop sharing off every card. */
const SHARE_BUTTON = "data-share-button";

/** `"false"` takes the list's own Print all button off; each card's Print is `data-print-button`. */
const PRINT_ALL_BUTTON = "data-print-all-button";

/** What of the browser's own lines a print keeps, the list's and each card's. */
const PAGE_HEADER = "data-print-page-header";

/** What of the text beside the widgets Print all keeps, `"false"` for none; unset leaves all of it. */
const PRINT_ALL_TEXT = "data-print-all-text";

/** The attributes each card carries as the list does. */
const PASSED: readonly string[] = [
  "refresh-seconds",
  "chat-about",
  "block-remote-images",
  "data-print-button",
  "data-export-button",
  "data-header-buttons",
  PAGE_HEADER,
  "data-csrf-token",
  "data-csrf-cookie",
  "data-csrf-header",
];

/** A card's own parts, styled through the list's `::part()` under the same names. */
const CARD_PARTS = [
  "widget",
  "header",
  "title",
  "pin",
  "pin-icon",
  "pin-icon-pinned",
  "refresh",
  "print",
  "print-status",
  "chat-about",
  "saved",
  "surface",
  "footer",
  "messages",
  "withheld",
  "unread",
  "status",
  "status-failed",
  "spinner",
  "retry",
  "frozen",
  "consent",
  "consent-prompt",
  "consent-tool",
  "consent-arguments",
  "consent-arguments-formatted",
  "consent-arguments-raw",
  "consent-raw-toggle",
  "consent-decline",
  "consent-agree",
  "tool-card-raw-toggle",
  "tool-card-fields",
  "tool-card-field",
  "tool-card-field-label",
  "tool-card-field-value",
  "tool-card-field-value-empty",
  "tool-card-field-value-count",
  "tool-card-field-value-json",
  "tool-card-field-value-boolean",
  "tool-card-field-group",
  "tool-card-field-items",
  "tool-card-field-item",
  "tool-card-field-item-empty",
  "tool-card-field-item-count",
  "tool-card-field-item-boolean",
  "tool-card-field-item-label",
  "export",
  "export-question",
  "export-prompt",
  "export-incomplete",
  "export-choice",
  "export-item",
  "export-formats",
  "export-cancel",
  "export-format",
  "export-status",
  "export-status-failed",
  "delete",
  "delete-question",
  "delete-prompt",
  "delete-shared",
  "delete-cancel",
  "delete-agree",
  "delete-status",
  "delete-status-failed",
  "share",
  "share-question",
  "share-prompt",
  "share-who",
  "share-check",
  "share-snapshot",
  "share-cancel",
  "share-agree",
  "share-status",
  "share-status-failed",
  "share-refused",
  "shared-mark",
  "managed-mark",
  // Of a surface, its states only: a token reaches every component, and never a state.
  "a2ui-text-caption",
  "a2ui-image-avatar",
  "a2ui-icon-unknown",
  "a2ui-button-control-primary",
  "a2ui-button-control-borderless",
  "a2ui-choice-picker-option-chip",
  "a2ui-choice-picker-option-selected",
  "a2ui-choice-picker-invalid",
  "a2ui-choice-picker-message-error",
  "a2ui-choice-picker-message-warning",
  "a2ui-check-box-input-invalid",
  "a2ui-check-box-message-error",
  "a2ui-check-box-message-warning",
  "a2ui-text-field-input-invalid",
  "a2ui-text-field-message-error",
  "a2ui-text-field-message-warning",
].join(", ");

/** What each state says under the cards; `drawn` says only that there are none. */
const SAID = {
  unasked: null,
  loading: "listLoading",
  failed: "listFailed",
  retrying: "listRetrying",
  signedOut: "listSignInExpired",
  forbidden: "listForbidden",
  drawn: null,
} as const satisfies Record<string, keyof WidgetStrings | null>;

/** The state for the statuses that take the cards away; any other that is a failure keeps them. */
const REFUSED: Readonly<Record<number, keyof typeof SAID>> = { 401: "signedOut", 403: "forbidden" };

interface Card {
  readonly row: WidgetRow;
  readonly element: AgUiWidget;
  readonly deletion: DeleteControl;
  readonly sharing: ShareControl;
  readonly mark: SharedMark;
  /** What the page gives in place of who manages the widget. */
  readonly managed: HTMLSlotElement;
}

/** Why a card left the list on its viewer's word, as the key of what is said of it. */
type Left = "unpinned" | "deleted" | "unshared" | "shareGone";

/**
 * `<ag-ui-widgets data-widgets-url pinned refresh-seconds chat-about block-remote-images>`:
 * the saved widgets a viewer may see, or with `pinned` the ones they pinned, each an
 * `<ag-ui-widget>` of its own, in the server's order.
 *
 * What is set on the list reaches every card: before a new one connects, so it
 * is fetched once, and whenever it changes. Reading the list again keeps the
 * cards that stay, with what is typed in them and the focus on them.
 *
 * A read of the list that got no answer, or a `502`, `503` or `504`, is sent again by
 * itself a few times while the document is visible, as a card's own is.
 *
 * The pinned list takes away a card its viewer unpins, and reads itself again
 * when a widget of the same URL is pinned or unpinned elsewhere on the page.
 * Every list drops a card whose widget is deleted from another one, and reads itself
 * again when one it shows is shared or taken back there.
 *
 * Each card has a Delete button, which asks first, unless the host turns it off
 * with `data-delete-button="false"` or the server says the viewer may not. A card goes
 * once the server has no such widget. Where the server says the viewer may share its
 * widget, or take it back, a card has a button for that too, or a line that says why it
 * cannot be shared, which `data-share-button="false"` turns off. A shared one is marked,
 * with the page's own content where a child of the list is in the slot `shared-mark-<id>`,
 * and a managed one says who manages it, which the slot `managed-mark-<id>` replaces likewise.
 * The Print all button above the cards prints every card the list shows as one report,
 * and `data-print-all-button="false"` takes it off. `data-print-all-text` names what
 * stays of the text beside the widgets there, and `data-print-page-header` what stays
 * of the lines the browser prints around a page, a card's own print included.
 * `data-print-button="false"` and `data-export-button="false"` take each card's Print and
 * Export buttons off the same way, and `data-header-buttons` names the buttons that
 * stand beside a card's title.
 *
 * A child of the list in the slot `empty` is shown in place of the sentence while the list
 * holds no widget, and the sentence is then only heard.
 */
export class AgUiWidgets extends HTMLElement {
  static readonly observedAttributes: string[] = [
    "data-widgets-url",
    "pinned",
    DELETE_BUTTON,
    SHARE_BUTTON,
    PRINT_ALL_BUTTON,
    ...PASSED,
  ];

  /** What the page set before the class was defined. First, ahead of the defaults of the other fields. */
  readonly #early = earlyProperties(this);
  readonly #root: ShadowRoot;
  readonly #print = button("widgets-print");
  readonly #printing = new PrintWait(this.#print, "widgets-print-status");
  readonly #grid = part("div", "widgets");
  readonly #messages = part("div", "widgets-messages");
  readonly #status = part("p", "widgets-status");
  readonly #line = new StatusLine(this.#status);
  readonly #empty = part("p", "widgets-empty");
  /** The page's content for an empty list: outside the status region, so its buttons are not announced. */
  readonly #given = document.createElement("slot");
  readonly #retry = button("widgets-retry");
  readonly #heard = document.createElement("div");

  readonly #tools = new Map<string, ClientTool>();
  readonly #warned = new Set<string>();
  #headers: Record<string, string> = {};
  #getHeaders: (() => MaybeAsync<Record<string, string>>) | null = null;
  #credentials: RequestCredentials | null = null;
  #trustedOrigins: readonly string[] = [];
  #catalog: A2uiHostCatalog | null = null;
  #strings: WidgetStrings = DEFAULT_WIDGET_STRINGS;
  #exporters: readonly WidgetExporter[] = [];
  #formatToolPayload: ToolPayloadFormatter | null = null;
  #argumentDisplays: ReadonlyMap<string, ArgumentDisplays> | null = null;
  #connected = false;
  /** Ends what is heard of the widgets elsewhere on the page. */
  #onPage = new AbortController();
  #scheduled = false;
  readonly #clock = new RefreshClock(() => void this.#load(true));
  readonly #tries = new ReadTries(this.#clock);
  /** The read of the list on its way; aborted is superseded. */
  #reading: AbortController | null = null;
  #state: keyof typeof SAID = "unasked";
  /** The cards on screen by their widget's id, in order. */
  #cards: ReadonlyMap<string, Card> = new Map();
  /** The card that last left on its viewer's word and what is said of it, until the list has it again. */
  #left: { readonly row: WidgetRow; readonly said: Left } | null = null;
  /** Cards dropped on hearing of their delete: the page was told, so their own answer tells nothing. */
  readonly #heardGone = new WeakSet<AgUiWidget>();

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: "open" });
    this.#root.adoptedStyleSheets = [WIDGET_STYLES, WIDGETS_STYLES].map((styles) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(styles);
      return sheet;
    });
    this.#grid.setAttribute("role", "list");
    this.#messages.classList.add("messages");
    this.#messages.setAttribute("role", "status");
    this.#messages.setAttribute("aria-atomic", "false");
    // Focus waits here when the card or the button it was on goes and no card is left.
    this.#messages.tabIndex = -1;
    this.#status.classList.add("status");
    this.#retry.classList.add("retry");
    this.#heard.className = "heard";
    this.#heard.setAttribute("role", "status");
    this.#messages.append(this.#status, this.#empty);
    this.#given.name = "empty";
    this.#given.className = "empty-slot";
    this.#given.addEventListener("slotchange", () => this.#offerEmpty());
    const list = document.createElement("div");
    list.className = "list";
    list.append(
      this.#print,
      this.#printing.line,
      this.#grid,
      this.#messages,
      this.#given,
      this.#retry,
      this.#heard,
    );
    this.#root.append(list);
    this.#retry.addEventListener("click", () => void this.#load());
    this.#print.addEventListener("click", () => void this.#printAll());
    for (const type of [WIDGET_LOADED_EVENT, WIDGET_ERROR_EVENT]) {
      this.#root.addEventListener(type, () => this.#offerPrint());
    }
    this.#root.addEventListener(WIDGET_PINNED_EVENT, (event) =>
      this.#pinnedHere((event as CustomEvent<WidgetPinnedDetail>).detail),
    );
    // Heard here before the page, which then finds the list without it.
    this.#root.addEventListener(WIDGET_DELETED_EVENT, (event) =>
      this.#goneHere(event.composedPath()[0] as AgUiWidget, "deleted"),
    );
    this.#say();
  }

  /** Static request headers, sent with the list's request and every card's. */
  get headers(): Record<string, string> {
    return this.#headers;
  }

  set headers(headers: Record<string, string>) {
    this.#headers = headers ?? {};
    this.#each((card) => {
      card.headers = this.#headers;
    });
  }

  /** Live request headers, read per request and laid over {@link headers} (a rotating token). */
  get getHeaders(): (() => MaybeAsync<Record<string, string>>) | null {
    return this.#getHeaders;
  }

  set getHeaders(getHeaders: (() => MaybeAsync<Record<string, string>>) | null) {
    this.#getHeaders = getHeaders ?? null;
    this.#each((card) => {
      card.getHeaders = this.#getHeaders;
    });
  }

  /** The cookie policy, as `fetch`'s own `credentials`; unset keeps the browser default. */
  get credentials(): RequestCredentials | null {
    return this.#credentials;
  }

  set credentials(credentials: RequestCredentials | null) {
    this.#credentials = credentials ?? null;
    this.#each((card) => {
      card.credentials = this.#credentials;
    });
  }

  /** Origins besides the page's that may receive the headers without a console notice. */
  get trustedOrigins(): readonly string[] {
    return this.#trustedOrigins;
  }

  set trustedOrigins(origins: readonly string[]) {
    this.#trustedOrigins = origins ?? [];
    this.#each((card) => {
      card.trustedOrigins = this.#trustedOrigins;
    });
  }

  /**
   * The host's own components, as a single widget's `catalog`. A later change
   * fetches every card again. Throws on a catalog `registerA2ui` would refuse.
   */
  get catalog(): A2uiHostCatalog | null {
    return this.#catalog;
  }

  set catalog(catalog: A2uiHostCatalog | null) {
    hostCatalog(catalog ?? undefined, "ag-ui-widgets catalog");
    this.#catalog = catalog ?? null;
    this.#each((card) => {
      card.catalog = this.#catalog;
    });
  }

  /** The text of the list and its cards: the English default with a host's overrides merged over it. */
  get strings(): WidgetStrings {
    return this.#strings;
  }

  set strings(input: WidgetStringsInput) {
    this.#strings = { ...DEFAULT_WIDGET_STRINGS, ...input };
    this.#say();
    this.#each((card) => {
      card.strings = input;
    });
    this.#drawControls();
  }

  /** The formats the host writes, on every card, as a single widget's `exporters`. */
  get exporters(): readonly WidgetExporter[] {
    return this.#exporters;
  }

  set exporters(exporters: readonly WidgetExporter[]) {
    this.#exporters = exporters ?? [];
    this.#each((card) => {
      card.exporters = this.#exporters;
    });
  }

  /**
   * The widgets whose cards the list shows now, in its order: none before the first answer
   * or once it is refused, and the ones that stay after a read that failed otherwise.
   * Each time a copy, so that a page that changes it changes nothing here.
   */
  get widgets(): readonly ListedWidget[] {
    return [...this.#cards.values()].map(({ row: { id, title, shared, managed } }) => ({
      id,
      title,
      shared,
      ...(managed === undefined ? {} : { managed: structuredClone(managed) }),
    }));
  }

  /** Draws the arguments a card asks about, on every card, as a single widget's `formatToolPayload`. */
  get formatToolPayload(): ToolPayloadFormatter | null {
    return this.#formatToolPayload;
  }

  set formatToolPayload(format: ToolPayloadFormatter | null) {
    this.#formatToolPayload = format ?? null;
    this.#each((card) => {
      card.formatToolPayload = this.#formatToolPayload;
    });
  }

  /** How those arguments read, by tool name, on every card, as a single widget's `argumentDisplays`. */
  get argumentDisplays(): ReadonlyMap<string, ArgumentDisplays> | null {
    return this.#argumentDisplays;
  }

  set argumentDisplays(displays: ReadonlyMap<string, ArgumentDisplays> | null) {
    this.#argumentDisplays = displays ?? null;
    this.#each((card) => {
      card.argumentDisplays = this.#argumentDisplays;
    });
  }

  /** Hand every card a tool the page holds, now and later, as a single widget's `registerTool` does. */
  registerTool(tool: ClientTool): void {
    this.#tools.set(tool.name, tool);
    this.#each((card) => card.registerTool(tool));
  }

  /**
   * Read the list again, and resolve once it is drawn, has failed, or was left
   * for a newer read. A card whose widget is still listed stays as it is.
   * While a try at a failed read is planned it is left to come, and this resolves at once.
   *
   * `widgets` names the cards whose widget is fetched again too, as by its own `reload()`: the ids,
   * of which those not on the list are passed over, or `"all"`. Then it waits for these as well.
   */
  reload(options?: { readonly widgets?: "all" | readonly string[] }): Promise<void> {
    const list = this.#clock.retrying ? Promise.resolve() : this.#load();
    const asked = options?.widgets;
    if (asked === undefined) {
      return list;
    }
    const cards = [...this.#cards].flatMap(([id, { element }]) =>
      asked === "all" || asked.includes(id) ? [element.reload()] : [],
    );
    return Promise.all([list, ...cards]).then(() => {});
  }

  connectedCallback(): void {
    this.#early.handOver();
    if (this.#connected) {
      return;
    }
    this.#connected = true;
    this.#onPage = new AbortController();
    hearOnPage(
      {
        [WIDGET_PINNED_EVENT]: this.#pinnedOnPage,
        [WIDGET_DELETED_EVENT]: this.#deletedOnPage,
        [WIDGET_SHARED_EVENT]: this.#sharedOnPage,
      },
      this.#onPage.signal,
    );
    this.#clock.start();
    this.#schedule();
  }

  disconnectedCallback(): void {
    // Moved within the page, it is connected again by now, and so are its cards.
    if (this.isConnected) {
      return;
    }
    this.#connected = false;
    this.#onPage.abort();
    this.#clock.stop();
    this.#clear();
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (old === value) {
      return;
    }
    if (PASSED.includes(name)) {
      this.#each((card) => this.#pass(card, name));
      return;
    }
    if (name === DELETE_BUTTON || name === SHARE_BUTTON) {
      this.#drawControls();
      return;
    }
    if (name === PRINT_ALL_BUTTON) {
      this.#offerPrint();
      return;
    }
    if (name === "data-widgets-url") {
      this.#clear();
    }
    this.#schedule();
  }

  get #url(): string {
    return readUrl(this, "data-widgets-url") ?? "";
  }

  get #pinned(): boolean {
    return this.hasAttribute("pinned");
  }

  #each(change: (card: AgUiWidget) => void): void {
    for (const { element } of this.#cards.values()) {
      change(element);
    }
  }

  #pass(card: AgUiWidget, name: string): void {
    const value = this.getAttribute(name);
    if (value === null) {
      card.removeAttribute(name);
    } else {
      card.setAttribute(name, value);
    }
  }

  /** Read once this task ends, so what is set or pinned together counts as one change. */
  #schedule(): void {
    // Nothing read before the change is drawn after it, and no try at it is left to come.
    this.#reading?.abort();
    this.#clock.plan(null);
    if (this.#scheduled) {
      return;
    }
    this.#scheduled = true;
    queueMicrotask(() => {
      if (this.#scheduled) {
        void this.#load();
      }
    });
  }

  /** Drop every card and what was asked for. */
  #clear(): void {
    this.#reading?.abort();
    this.#reading = null;
    this.#state = "unasked";
    this.#left = null;
    this.#draw([]);
    this.#say();
  }

  /** `again`: a try made by itself, after one that failed. */
  async #load(again = false): Promise<void> {
    this.#scheduled = false;
    this.#reading?.abort();
    this.#reading = null;
    this.#clock.plan(null);
    if (!again) {
      this.#tries.startOver();
    }
    if (!this.isConnected || this.#url === "") {
      return;
    }
    const reading = new AbortController();
    this.#reading = reading;
    // A try leaves the line and the button: the line is not said twice, nor focus lost.
    if (!again && (this.#cards.size === 0 || !this.#retry.hidden)) {
      this.#state = "loading";
      this.#say();
    }
    const answer = await inTime(
      reading.signal,
      (signal) =>
        WidgetClient.list(
          this.#url,
          this.#pinned,
          (to, init) => requestAs(this, this.#warned, to, init),
          signal,
        ),
      UNANSWERED,
    );
    if (reading.signal.aborted) {
      return;
    }
    this.#reading = null;
    if (answer.body === null) {
      const refused = REFUSED[answer.status ?? 0];
      this.#state = refused ?? (this.#tries.plan(answer.status) ? "retrying" : "failed");
      if (refused !== undefined) {
        // The server no longer serves this viewer, so nothing of the last answer stays.
        this.#draw([]);
      }
      this.#say();
      return;
    }
    this.#state = "drawn";
    this.#draw(answer.body);
    if (this.#left !== null && this.#cards.has(this.#left.row.id)) {
      this.#left = null;
    }
    this.#say();
    emit<WidgetsLoadedDetail>(this, WIDGETS_LOADED_EVENT, {
      count: this.#cards.size,
      widgets: this.widgets,
    });
  }

  /** A card's own pin was kept by the server: unpinned, it leaves the pinned list. */
  #pinnedHere({ id, pinned }: WidgetPinnedDetail): void {
    const card = this.#cards.get(id);
    if (pinned || !this.#pinned || card === undefined) {
      return;
    }
    this.#takeAway(card, "unpinned");
  }

  /** The server has no widget of this card any more: it leaves the list, unless a read took it away. */
  #goneHere(element: AgUiWidget, said: Left): void {
    const card = this.#cardOf(element);
    if (card === undefined) {
      return;
    }
    const reading = this.#reading !== null;
    this.#takeAway(card, said);
    if (reading) {
      // The list on its way may be from before the delete, and have it still.
      this.#schedule();
    }
  }

  /**
   * The server kept a move of this card's widget. The list is read again: only the
   * server knows what the viewer may move it to now, and whether they still see it.
   */
  #movedHere(element: AgUiWidget, scope: WidgetScope): void {
    const shared = scope === "shared";
    const card = this.#cardOf(element);
    if (card !== undefined) {
      const row = { ...card.row, shared, scopes: [] };
      this.#cards = new Map(this.#cards).set(row.id, { ...card, row });
      this.#drawControls();
      if (!shared) {
        // Said once the read finds it gone, and forgotten once it finds it there.
        this.#left = { row, said: "unshared" };
      }
      this.#schedule();
    }
    this.#tell<WidgetSharedDetail>(element, WIDGET_SHARED_EVENT, { shared });
  }

  /**
   * Tell the page of a change of this card's widget that the server kept: from the card,
   * or from the list where a read took the card away meanwhile. A list that left the page,
   * or lists another URL by now, has nobody to tell or would name another widget.
   */
  #tell<T extends { readonly id: string }>(
    element: AgUiWidget,
    type: string,
    change: Omit<T, "id">,
  ): void {
    if (!this.isConnected || element.getAttribute("data-widgets-url") !== this.#url) {
      return;
    }
    const detail = { id: element.getAttribute("widget-id"), ...change };
    emit(this.#cardOf(element) === undefined ? this : element, type, detail);
  }

  #cardOf(element: AgUiWidget): Card | undefined {
    return [...this.#cards.values()].find((each) => each.element === element);
  }

  /** `said` is what is said of it; null where another list on the page says it. */
  #takeAway({ row: gone }: Card, said: Left | null): void {
    this.#draw([...this.#cards.values()].flatMap(({ row }) => (row === gone ? [] : [row])));
    if (said !== null) {
      this.#left = { row: gone, said };
    }
    this.#say();
  }

  #drawControls(): void {
    const deletes = this.getAttribute(DELETE_BUTTON) !== "false";
    const shares = this.getAttribute(SHARE_BUTTON) !== "false";
    for (const { row, deletion, sharing, mark } of this.#cards.values()) {
      mark.draw(row, this.#strings);
      sharing.draw(row, this.#strings, shares);
      deletion.draw(row, this.#strings, deletes && row.deletable);
    }
  }

  /**
   * A widget of this URL was pinned or unpinned on the page: read the list
   * again where it differs, as it does not once {@link #pinnedHere} took a card
   * of its own away, or where the list on its way may be from before that.
   */
  readonly #pinnedOnPage = (event: Event): void => {
    if (!this.#pinned || !isOfMount(event, this.#url)) {
      return;
    }
    const { id, pinned } = (event as CustomEvent<WidgetPinnedDetail>).detail;
    if (this.#reading !== null || pinned !== this.#cards.has(id)) {
      this.#schedule();
    }
  };

  /**
   * A widget of this URL was deleted on the page: its card goes, with nothing asked, unless
   * {@link #goneHere} took it. A list on its way may have it still, so that one is read again.
   */
  readonly #deletedOnPage = (event: Event): void => {
    if (!isOfMount(event, this.#url)) {
      return;
    }
    const card = this.#cards.get((event as CustomEvent<WidgetDeletedDetail>).detail.id);
    if (card !== undefined) {
      this.#heardGone.add(card.element);
      this.#takeAway(card, null);
    }
    if (this.#reading !== null) {
      this.#schedule();
    }
  };

  /** The same for one that was shared or taken back: only the server knows what a row says then. */
  readonly #sharedOnPage = (event: Event): void => {
    if (!isOfMount(event, this.#url)) {
      return;
    }
    const { id, shared } = (event as CustomEvent<WidgetSharedDetail>).detail;
    const row = this.#cards.get(id)?.row;
    if (this.#reading !== null || (row !== undefined && row.shared !== shared)) {
      this.#schedule();
    }
  };

  /** Show a card for each row, in order: one that was there stays the element it was. */
  #draw(rows: readonly WidgetRow[]): void {
    const drawn = [...this.#cards.values()];
    const before = drawn.map(({ element }) => element);
    this.#cards = new Map(
      rows.map((row) => [row.id, { ...(this.#cards.get(row.id) ?? this.#card(row.id)), row }]),
    );
    this.#drawControls();
    const cards = [...this.#cards.values()].map(({ element }) => element);
    const focused = this.#root.activeElement;
    // What a page gives for a mark is the page's own, so the focus in it is not in this root.
    const held = drawn.find(
      ({ element, mark, managed }) =>
        element === focused || mark.focused || managed.matches(":focus-within"),
    )?.element;
    const left = before.findIndex((card) => card === held && !cards.includes(card));
    for (const card of before) {
      if (!cards.includes(card)) {
        card.remove();
      }
    }
    this.#place(cards);
    this.#grid.hidden = cards.length === 0;
    if (left !== -1) {
      // The focus went with its card: on to the next one that stays, else the last one before it.
      const near = [...before.slice(left), ...before.slice(0, left).reverse(), ...cards];
      (frameOf(near.find((card) => cards.includes(card))) ?? this.#messages).focus();
    }
  }

  /**
   * Put the cards in order, moving only those out of place. A card keeps what
   * it shows when it is moved but not the focus, so the one that has it is
   * left where it is and the others go around it.
   */
  #place(cards: readonly AgUiWidget[]): void {
    const { children } = this.#grid;
    const held = this.#root.activeElement;
    cards.forEach((card, at) => {
      if (card === held) {
        while (children[at] !== card) {
          this.#grid.append(children[at] as Element);
        }
      } else if (children[at] !== card) {
        this.#grid.insertBefore(card, children[at] ?? null);
      }
    });
  }

  /** A new card with all the list was given, set before it connects so that it is fetched once. */
  #card(id: string): Omit<Card, "row"> {
    const card = document.createElement(WIDGET_TAG) as AgUiWidget;
    const client = new WidgetClient(this.#url, id, (to, init) =>
      requestAs(this, this.#warned, to, init),
    );
    card.setAttribute("role", "listitem");
    card.setAttribute("exportparts", CARD_PARTS);
    card.setAttribute("data-widgets-url", this.#url);
    card.setAttribute("widget-id", id);
    for (const name of PASSED) {
      this.#pass(card, name);
    }
    card.headers = this.#headers;
    card.getHeaders = this.#getHeaders;
    card.credentials = this.#credentials;
    card.trustedOrigins = this.#trustedOrigins;
    card.catalog = this.#catalog;
    card.strings = this.#strings;
    card.exporters = this.#exporters;
    card.formatToolPayload = this.#formatToolPayload;
    card.argumentDisplays = this.#argumentDisplays;
    for (const tool of this.#tools.values()) {
      card.registerTool(tool);
    }
    const whole = <T>(ask: (signal: AbortSignal) => Promise<WidgetAnswer<T>>) =>
      inTime<WidgetAnswer<T>>(new AbortController().signal, ask, UNANSWERED);
    const sharing = new ShareControl(
      card,
      (scope) => whole((signal) => client.move(scope, signal)),
      (scope) => this.#movedHere(card, scope),
      () => this.#goneHere(card, "shareGone"),
    );
    const deletion = new DeleteControl(
      card,
      () => whole((signal) => client.remove(signal)),
      () => {
        if (!this.#heardGone.has(card)) {
          this.#tell<WidgetDeletedDetail>(card, WIDGET_DELETED_EVENT, {});
        }
      },
    );
    return {
      element: card,
      deletion,
      sharing,
      mark: new SharedMark(card, id),
      managed: passSlot(card, MANAGED_MARK, id),
    };
  }

  /** Show Print all while some card has a widget, or one on its way, and the browser can print. */
  #offerPrint(): void {
    const some = [...this.#cards.values()].some(({ element }) => {
      const card = element[ON_PAPER]("", null);
      return card.surface() !== null || card.pending() !== null;
    });
    const none =
      !some ||
      this.getAttribute(PRINT_ALL_BUTTON) === "false" ||
      typeof window.print !== "function";
    if (none && this.#root.activeElement === this.#print) {
      this.#messages.focus();
    }
    this.#print.hidden = none;
  }

  /** Print every card there is now, in the list's order, under a heading that says when, or as the host chose. */
  #printAll(): Promise<void> {
    const kept = keptNames(this.getAttribute(PRINT_ALL_TEXT), PRINT_ALL_TEXTS);
    const strings = this.#strings;
    const title = strings[this.#pinned ? "reportPinned" : "report"];
    const now = new Date();
    const locale = nearestLocale(this);
    const heading: Printable = {
      element: this,
      pending: () => null,
      surface: () => null,
      lines: () => {
        const report = part("h2", "report");
        report.textContent = title;
        const time = part("time", "saved");
        time.dateTime = now.toISOString();
        time.textContent = fillUiString(strings.printedAt, {
          time: timeInWords(time.dateTime, locale),
        });
        return [report, time];
      },
      signal: () => null,
    };
    // The day tells one report's file from the next one's.
    return printOnPaper(
      `${title} ${dayOf(now)}`,
      [
        ...((kept?.has("heading") ?? true) ? [heading] : []),
        ...[...this.#cards.values()].map(({ row, element }) => element[ON_PAPER](row.title, kept)),
      ],
      this.getAttribute(PAGE_HEADER),
      locale,
      (on) => this.#printing.wait(on),
    );
  }

  /** Show the page's content while the list holds nothing, with the sentence then only heard. */
  #offerEmpty(): void {
    const given = this.#given.assignedElements().length > 0;
    const shown = given && this.#state === "drawn" && this.#cards.size === 0;
    if (!shown && this.#given.matches(":focus-within")) {
      this.#messages.focus();
    }
    this.#given.hidden = !shown;
    this.#empty.classList.toggle("replaced", given);
    this.#messages.classList.toggle("emptied", shown);
  }

  /** The lines under the cards, the one that is only heard, and the buttons. */
  #say(): void {
    const strings = this.#strings;
    this.#printing.draw(strings.printAll, strings.printPreparing);
    this.#offerPrint();
    const key = SAID[this.#state];
    const failed = key !== null && this.#state !== "loading";
    const none = this.#state === "drawn" && this.#cards.size === 0;
    this.#line.say(key === null ? "" : strings[key], key === "listLoading" ? "late" : "plain");
    write(this.#empty, none ? strings[this.#pinned ? "noPinnedWidgets" : "noWidgets"] : "");
    this.#status.hidden = key === null;
    this.#empty.hidden = !none;
    this.#offerEmpty();
    const left = this.#left;
    write(this.#heard, left && fillUiString(strings[left.said], { title: left.row.title }));
    this.#messages.toggleAttribute("data-failed", failed);
    markFailed(this.#status, "widgets-status", failed);
    this.#retry.textContent = strings.retry;
    if (!failed && this.#root.activeElement === this.#retry) {
      this.#messages.focus();
    }
    this.#retry.hidden = !failed;
  }
}

/** The viewer's own day, as a file name can hold it and sort by: 2026-12-23. */
function dayOf(time: Date): string {
  const two = (number: number): string => String(number).padStart(2, "0");
  return `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
}

/** What of a card takes focus: not its Pin button, which a key still held down would press. */
function frameOf(card: AgUiWidget | undefined): HTMLElement | null {
  return card?.shadowRoot?.querySelector<HTMLElement>(".widget") ?? null;
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-widgets": AgUiWidgets;
  }
}
