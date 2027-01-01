import type { A2uiHostCatalog } from "../a2ui/a2ui_host_catalog.js";
import { ActionGate } from "../a2ui/core/action_gate.js";
import { applyOperations } from "../a2ui/core/apply_operations.js";
import type { DataModel } from "../a2ui/core/data_model.js";
import { drawSurfaces } from "../a2ui/core/draw_surfaces.js";
import { idCounter } from "../a2ui/core/id_counter.js";
import { isObject } from "../a2ui/core/is_object.js";
import { DEFAULT_NOTICES } from "../a2ui/core/notice_strings.js";
import type { OperationsOptions } from "../a2ui/core/operations_options.js";
import type { SurfaceSet } from "../a2ui/core/surface_set.js";
import type { UserAction } from "../a2ui/core/user_action.js";
import { BASIC_FUNCTIONS } from "../a2ui/functions/basic_functions.js";
import { hostCatalog } from "../a2ui/host_catalog.js";
import {
  CHAT_ABOUT_EVENT,
  ICON_PIN,
  WIDGET_ACTED_EVENT,
  WIDGET_DELETED_EVENT,
  WIDGET_ERROR_EVENT,
  WIDGET_LOADED_EVENT,
  WIDGET_PINNED_EVENT,
  WIDGET_REFRESHED_EVENT,
  WIDGET_SHARED_EVENT,
} from "../constants.js";
import { earlyProperties } from "../core/early_properties.js";
import type { Managed } from "../core/managed.js";
import { readUrl } from "../core/read_url.js";
import { inTime } from "../core/utils.js";
import type { MaybeAsync } from "../core/when_ready.js";
import { type ClientTool, ClientToolRegistry } from "../tools/client_tool_registry.js";
import type { ArgumentDisplays } from "../tools/parse_argument_displays.js";
import { StatusLine } from "../ui/busy/status_line.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import { nearestLocale } from "../ui/nearest_locale.js";
import { includeOf } from "../ui/place/include_of.js";
import type { WidgetReference } from "../ui/place/widget_reference.js";
import type { ToolPayload, ToolPayloadFormatter } from "../ui/progress/tool_call_card.js";
import { interceptLinks } from "../ui/transcript/intercept_links.js";
import { applyOutcomes } from "./apply_outcomes.js";
import { consentCard } from "./consent_card.js";
import { ExportControl } from "./export_control.js";
import { ON_PAPER } from "./on_paper.js";
import { MANAGED_MARK } from "./pass_slot.js";
import { placeButtons } from "./place_buttons.js";
import type { PrintAllText } from "./print_all_text.js";
import { printOnPaper } from "./print_on_paper.js";
import { PrintWait } from "./print_wait.js";
import { ReadTries } from "./read_tries.js";
import { RefreshClock } from "./refresh_clock.js";
import { runClientCalls } from "./run_client_calls.js";
import { timeInWords } from "./time_in_words.js";
import type {
  PathOutcome,
  Printable,
  WidgetActedDetail,
  WidgetAnswer,
  WidgetConsent,
  WidgetDeletedDetail,
  WidgetDetail,
  WidgetErrorDetail,
  WidgetExport,
  WidgetExporter,
  WidgetLoadedDetail,
  WidgetPinnedDetail,
  WidgetRefresh,
  WidgetRefreshedDetail,
  WidgetSharedDetail,
  WidgetStrings,
  WidgetStringsInput,
} from "./types.js";
import {
  button,
  emit,
  hearOnPage,
  isOfMount,
  markFailed,
  part,
  pointerTokens,
  requestAs,
  UNANSWERED,
  write,
} from "./utils.js";
import { WidgetClient } from "./widget_client.js";
import { DEFAULT_WIDGET_STRINGS } from "./widget_strings.js";
import { WIDGET_STYLES } from "./widget_styles.js";

const BLOCK_REMOTE_IMAGES = "block-remote-images";
/** `"false"` takes the Print button off. */
const PRINT_BUTTON = "data-print-button";
/** `"false"` takes the Export button off. */
const EXPORT_BUTTON = "data-export-button";
/** The buttons that stand beside the title, by their parts; unset is Pin alone. */
const HEADER_BUTTONS = "data-header-buttons";
/** What of the browser's own lines a print keeps, `"false"` for none; unset leaves them all. */
const PAGE_HEADER = "data-print-page-header";

/** The most frozen paths named in a line; more are a list to open. */
const FROZEN_IN_LINE = 3;

/** What became of an action, said under the surface. */
const ACTED = {
  ok: "actionOk",
  refused: "actionRefused",
  unavailable: "actionUnavailable",
  failed: "actionFailed",
} as const satisfies Record<WidgetActedDetail["status"], keyof WidgetStrings>;

/** Why a widget is not drawn, for the statuses that say; every other is `failed`. */
const NOT_LOADED: Readonly<Record<number, keyof WidgetStrings>> = {
  401: "signInExpired",
  403: "forbidden",
  404: "notFound",
};

/** The messages the next refresh that succeeds answers with "refreshed". */
const UNSETTLED: ReadonlySet<string | undefined> = new Set<keyof WidgetStrings>([
  "refreshing",
  "refreshSoon",
  "refreshFailed",
  "refreshRetrying",
  "refreshSignInExpired",
]);

const FAILURES: ReadonlySet<string | undefined> = new Set<keyof WidgetStrings>([
  "refreshFailed",
  "refreshRetrying",
  "refreshSignInExpired",
  "pinFailed",
  "actionRefused",
  "actionUnavailable",
  "actionFailed",
  "actionUnanswered",
  "consentInexact",
]);

/** The messages that say something is under way, which the spinner stands beside. */
const WORKING: ReadonlySet<string | undefined> = new Set<keyof WidgetStrings>([
  "refreshing",
  "acting",
]);

/** The texts a surface writes into itself, which the frame and the line under it do not redraw. */
const SURFACE_NOTICES = ["noticeCatalog", "noticeComponent", "noticeCycle"] as const;

/** The line under the surface, kept as its key so a change of `strings` redraws it. */
interface Message {
  readonly key: keyof WidgetStrings;
  readonly values: Readonly<Record<string, number>>;
}

/** The widget on screen; a new one, or none, takes its place whole. */
interface Shown {
  readonly client: WidgetClient;
  readonly detail: WidgetDetail;
  readonly options: OperationsOptions;
  readonly gate: ActionGate;
  surfaces: SurfaceSet;
}

/** A control of the surface, to find again once a redraw replaced it. */
interface Place {
  readonly control: Element;
  readonly id: string;
  readonly at: number;
}

/**
 * `<ag-ui-widget data-widgets-url widget-id refresh-seconds chat-about
 * block-remote-images data-print-button data-export-button data-header-buttons
 * data-print-page-header>`: one
 * saved widget, drawn with no chat on the page (`docs/contract/widgets.md`).
 *
 * It fetches the widget, draws its surface with the a2ui renderers and, for a
 * live one, refreshes its bound paths on load, every `refresh-seconds` while
 * the document is visible, and on its button: never sooner than the server's
 * floor, and into the same surface, so what is being typed stays. A path that
 * was not read again is emptied, and one line says so. A snapshot is drawn
 * with when and by whom it was saved, inert, and is never refreshed.
 *
 * A load or a refresh that got no answer, or a `502`, `503` or `504`, is sent
 * again by itself a few times while the document is visible; an action never is.
 *
 * A path whose data the browser holds is read through a tool registered with
 * {@link registerTool} that says `refreshable: true`. An action is posted to
 * the server; one that writes is first shown to the viewer with the tool and
 * every argument, and posted again only once they agree.
 *
 * With `chat-about` it offers a Chat about this button, whose event names the
 * widget for a host to hand to a chat.
 *
 * Its Print button, off with `data-print-button="false"`, prints it alone.
 * `data-print-page-header` names what stays of the lines the browser prints around it.
 *
 * Its Export button, off with `data-export-button="false"`, gives the rows of a chart, or
 * of a host's component that offers its own, as CSV, TSV or a format of {@link exporters}.
 * It shows only where there is something to export.
 *
 * Pin stands beside the title and the other buttons under the surface, unless
 * `data-header-buttons` names, by their parts, the ones that stand beside the title.
 *
 * A widget that someone made for others to use says who manages it, in the slot `managed-mark`,
 * which a page may fill with a logo.
 *
 * With `block-remote-images` its surface loads no image from another origin, as
 * `blockRemoteImages` of `registerA2ui`.
 *
 * Each `ag-ui-widget-*` event bubbles and is composed, and carries no data of
 * the widget's. A click on a link in the surface, and its `openUrl`, fire
 * `ag-ui-link` first, which a host cancels to route its own pages.
 */
export class AgUiWidget extends HTMLElement {
  static readonly observedAttributes: string[] = [
    "data-widgets-url",
    "widget-id",
    "refresh-seconds",
    "chat-about",
    BLOCK_REMOTE_IMAGES,
    PRINT_BUTTON,
    EXPORT_BUTTON,
    HEADER_BUTTONS,
  ];

  /** What the page set before the class was defined. First, ahead of the defaults of the other fields. */
  readonly #early = earlyProperties(this);
  /** Static request headers, sent with every request. */
  headers: Record<string, string> = {};
  /** Live request headers, read per request and laid over {@link headers} (a rotating token). */
  getHeaders: (() => MaybeAsync<Record<string, string>>) | null = null;
  /**
   * Draws the arguments on the question before an action that writes, `null` for the
   * built-in list, as `<ag-ui-chat>`'s property of this name does. Its payload says
   * `asked: true` and `source: { kind: "widget", id }`. Read when the question is asked.
   */
  formatToolPayload: ToolPayloadFormatter | null = null;

  /**
   * How the arguments on that question read, by tool name: titles, date formats, choice
   * labels, and which are left out of the list. View raw keeps every one.
   */
  argumentDisplays: ReadonlyMap<string, ArgumentDisplays> | null = null;

  /** The cookie policy, as `fetch`'s own `credentials`; unset keeps the browser default. */
  credentials: RequestCredentials | null = null;
  /** Origins besides the page's that may receive the headers without a console notice. */
  trustedOrigins: readonly string[] = [];

  readonly #root: ShadowRoot;
  readonly #frame = part("section", "widget");
  readonly #header = part("div", "header");
  readonly #title = part("h3", "title");
  readonly #pin = button("pin");
  readonly #pinIcon = document.createElement("span");
  readonly #pinLabel = document.createElement("span");
  readonly #refresh = button("refresh");
  readonly #print = button("print");
  readonly #chatAbout = button("chat-about");
  /** Who manages the widget: the words, or the page's own content in the slot of the part's name. */
  readonly #managed = part("div", MANAGED_MARK);
  readonly #managedSlot = document.createElement("slot");
  readonly #saved = part("time", "saved");
  readonly #surface = part("div", "surface");
  readonly #asking = document.createElement("div");
  readonly #footer = part("div", "footer");
  readonly #messages = part("div", "messages");
  readonly #withheld = part("p", "withheld");
  readonly #unread = part("p", "unread");
  readonly #status = part("p", "status");
  readonly #line = new StatusLine(this.#status);
  readonly #retry = button("retry");
  readonly #frozen = part("div", "frozen");

  readonly #export: ExportControl;
  readonly #printing = new PrintWait(this.#print, "print-status");
  readonly #tools = new ClientToolRegistry();
  readonly #clock = new RefreshClock(() => void this.#due());
  readonly #nextId = idCounter();
  readonly #warned = new Set<string>();
  /** What the console was told of the browser's tools, so a refresh does not repeat it. */
  readonly #told = new Set<string>();
  #strings: WidgetStrings = DEFAULT_WIDGET_STRINGS;
  /** Each surface keeps this object for as long as it lives, so new `strings` are written into it. */
  readonly #notices = { ...DEFAULT_NOTICES };
  #catalog: A2uiHostCatalog | null = null;
  #renderers: OperationsOptions["catalogs"] = this.#renderersOf(null);
  #connected = false;
  /** Ends what is heard of the other widgets on the page. */
  #onPage = new AbortController();
  #scheduled = false;
  /** Whether what is scheduled is no more than what {@link reload} asked for. */
  #asked = false;
  /** Whether {@link reload} was called for what is scheduled, which a change of widget may share. */
  #reloading = false;
  #offering = false;
  /** Cancels everything the widget on screen, or on its way, asked for; aborted is superseded. */
  #life = new AbortController();
  #shown: Shown | null = null;
  #pinned = false;
  #pinning = false;
  /** The refresh in flight, which a newer one or an action that ended `ok` replaces. */
  #run: AbortController | null = null;
  #reading: Promise<void> = Promise.resolve();
  /** The fetch and first refresh of the widget on its way, which a refresh asked for meanwhile joins. */
  #loading: Promise<void> | null = null;
  /** Tries made by themselves since a refresh that worked, or since the viewer or a page asked with none waiting. */
  readonly #tries = new ReadTries(this.#clock);
  /** The last pin heard while this one was fetching or pressing, which a later answer must not undo. */
  #heardPin: boolean | null = null;
  /** The last move of the widget heard since its fetch was sent, which is newer than what that reads. */
  #heardShared: boolean | null = null;
  /** The `client` paths whose second leg has not come, so what they show is from before. */
  #owed: readonly string[] = [];
  /** Set while a second leg the server had nothing kept for is started over, which is done once. */
  #restarted = false;
  /** Set by a fetch that a refresh of another version caused, until a refresh agrees or differs again. */
  #refetched = false;
  /** Set from a fetch of the widget that was shown until a refresh of the new drawing succeeds. */
  #redrawn = false;
  /** What an action or a pin on its way holds back, since the fetch would drop it: a refresh, or the fetch itself. */
  #putOff: "refresh" | "fetch" | null = null;
  /** The first leg that told of another version, whose calls are the browser's to make once that one is drawn. */
  #unfinished: WidgetRefresh | null = null;
  /** When the server lets the widget be fetched again, where it said so. */
  #fetchFrom = 0;
  /** What an action or a pin came to before such a fetch, to be said again once the widget is drawn. */
  #outcome: keyof WidgetStrings | null = null;
  /** When the data on the card was read; `null` when none of it was read here. */
  #readAt: Date | null = null;
  /** Why the last refresh failed, kept until one succeeds, whatever the line has come to say since. */
  #stale: keyof WidgetStrings | null = null;
  #message: Message | null = null;
  /** The control last clicked in the surface, to give focus back to. */
  #clicked: Place | null = null;
  /** The height the emptied card keeps while an updated widget is on its way, or `null`. */
  #held: string | null = null;

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(WIDGET_STYLES);
    this.#root.adoptedStyleSheets = [sheet];
    this.#frame.tabIndex = -1;
    this.#asking.className = "asking";
    this.#title.id = "title";
    this.#frame.setAttribute("aria-labelledby", "title");
    // One live region that is always there: only a line whose text changed is said.
    this.#messages.setAttribute("role", "status");
    this.#messages.setAttribute("aria-atomic", "false");
    this.#messages.append(this.#withheld, this.#unread, this.#status);
    this.#pinIcon.className = "pin-icon";
    this.#pinIcon.setAttribute("aria-hidden", "true");
    this.#pinIcon.innerHTML = ICON_PIN;
    this.#pin.append(this.#pinIcon, this.#pinLabel);
    this.#header.append(this.#title);
    this.#managedSlot.name = MANAGED_MARK;
    this.#managedSlot.addEventListener("slotchange", () => this.#drawManaged());
    this.#managed.append(this.#managedSlot);
    this.#footer.append(this.#pin, this.#refresh, this.#print, this.#chatAbout);
    this.#frame.append(
      this.#header,
      this.#saved,
      this.#surface,
      this.#asking,
      this.#footer,
      this.#messages,
      this.#retry,
      this.#frozen,
    );
    this.#root.append(this.#frame);
    this.#export = new ExportControl(this.#root, () => this.#exported());
    this.#footer.after(this.#printing.line);
    this.#pin.addEventListener("click", () => void this.#togglePin());
    this.#refresh.addEventListener("click", () => this.#askRefresh());
    this.#print.addEventListener("click", () => void this.print());
    this.#chatAbout.addEventListener("click", () => {
      // Hidden on a card that holds no widget, where a script can still click it.
      if (this.#shown === null) {
        return;
      }
      const id = this.#id;
      this.#emit<WidgetReference>(CHAT_ABOUT_EVENT, {
        id,
        title: this.#shown.detail.title || id,
        include: includeOf(this.getAttribute("chat-about")),
      });
    });
    this.#retry.addEventListener("click", () => {
      if (this.#loading === null && this.#heldBack()) {
        return;
      }
      // The button goes as the fetch starts, so focus waits on the frame.
      this.#focusFrame();
      if (this.#loading === null) {
        void this.#load();
        return;
      }
      // A try is on its way by itself: this press joins it, and starts the count over.
      this.#tries.startOver();
      this.#retry.hidden = true;
      this.#say("loading");
    });
    this.#surface.addEventListener(
      "click",
      (event) => {
        this.#clicked = this.#placeOf(event.target as Element);
      },
      { capture: true },
    );
    // Not the whole root: a link in what the host drew on a question is the host's.
    interceptLinks(this.#surface, this, () => null);
    this.#clear();
    this.#early.putBack();
  }

  /**
   * The host's own components, the object `registerA2ui` takes as `catalog`, so
   * a surface saved under its id can be drawn. Set it before the widget is
   * fetched, in the same task as the element; a later change fetches again.
   * Throws on a catalog `registerA2ui` would refuse.
   */
  get catalog(): A2uiHostCatalog | null {
    return this.#catalog;
  }

  set catalog(catalog: A2uiHostCatalog | null) {
    this.#renderers = this.#renderersOf(catalog);
    this.#catalog = catalog ?? null;
    this.#schedule();
  }

  /** The element's text: the English default with a host's overrides merged over it. */
  get strings(): WidgetStrings {
    return this.#strings;
  }

  set strings(input: WidgetStringsInput) {
    const before = this.#strings;
    this.#strings = { ...DEFAULT_WIDGET_STRINGS, ...input };
    Object.assign(this.#notices, this.#strings);
    const shown = this.#shown;
    // A surface is drawn again only for its own words: that loses what a component holds, as a tab.
    if (shown !== null && SURFACE_NOTICES.some((key) => before[key] !== this.#strings[key])) {
      this.#draw(() => this.#drawSurfaces(shown.surfaces));
    }
    this.#drawFrame();
    this.#drawMessages();
  }

  /**
   * Whether others see the widget too, as its fetch said, or a list on the page that shared it
   * or took it back since; `null` while no widget is shown.
   */
  get shared(): boolean | null {
    return this.#shown === null ? null : (this.#heardShared ?? this.#shown.detail.shared);
  }

  /** Who manages the widget, as its fetch said; `null` for an ordinary one, and while none is shown. */
  get managed(): Managed | null {
    return structuredClone(this.#shown?.detail.managed ?? null);
  }

  /**
   * The formats the host writes, offered beside CSV and TSV: a spreadsheet's own, or
   * one its server makes. One with the id `csv` or `tsv` takes the place of that one.
   */
  get exporters(): readonly WidgetExporter[] {
    return this.#export.exporters;
  }

  set exporters(exporters: readonly WidgetExporter[]) {
    this.#export.exporters = exporters ?? [];
    this.#offer();
  }

  /**
   * Hand the widget a tool the page holds, as `<ag-ui-chat>`'s `registerTool`
   * does, replacing one of the same name. A refresh runs it only when it says
   * `refreshable: true` and its `parameters` do not carry `x-destructive`.
   */
  registerTool(tool: ClientTool): void {
    this.#tools.register(tool);
  }

  /**
   * Read the widget's data again, and resolve once it is drawn or has failed.
   * Inside the server's floor it resolves at once, and the refresh is sent when
   * the floor lets it. A widget that could not be fetched is fetched again.
   * While a try at a failed read is planned it is left to come, and this
   * resolves at once. Nothing for a snapshot, or for a widget with no bound path.
   */
  refresh(): Promise<void> {
    return this.#refreshNow(true);
  }

  /**
   * Fetch the widget again, drawing and data, whenever the last refresh was, and a snapshot
   * too: what was typed in it goes. Resolves once it is drawn and its data is read, or is to be
   * read later, or it failed; it never rejects. A load or a refresh on its way is dropped for it. An
   * action, its question or a pin on its way is answered first, and a try planned after a load
   * that failed is left to come: then this resolves at once. Where the server said how long to
   * wait, a refresh waits that long and the fetch does not; told so of the fetch, it waits too.
   */
  async reload(): Promise<void> {
    this.#clock.lift();
    this.#reloading = true;
    if (!this.#scheduled) {
      this.#schedule(true);
    }
    // The fetch starts when this task ends, ahead of this.
    await null;
    let waited: Promise<void> | null = null;
    // Another may take the place of the one that was waited for.
    while (this.#loading !== waited && this.#loading !== null) {
      waited = this.#loading;
      await waited;
    }
  }

  /** `leaveTry`: a try planned by itself comes in place of this, as for a page that asks. */
  #refreshNow(leaveTry = false): Promise<void> {
    if (this.#scheduled) {
      // The fetch starts when this task ends, ahead of this: join it then.
      return Promise.resolve().then(() => this.#refreshNow(leaveTry));
    }
    if (leaveTry && this.#clock.retrying) {
      return Promise.resolve();
    }
    this.#tries.startOver();
    if (this.#loading !== null) {
      return this.#loading;
    }
    return this.#retry.hidden ? this.#ask() : this.#load();
  }

  /**
   * Open the browser's print dialog for this widget alone, and resolve once it
   * is closed, or was refused, and the card is whole again. Nothing where no
   * widget is drawn, or while another print is under way.
   */
  print(): Promise<void> {
    const shown = this.#shown;
    if (shown === null) {
      return Promise.resolve();
    }
    // What drops the widget, a 403 or another id, leaves nothing to print, and so ends its print.
    const still = (): boolean => this.#shown === shown;
    const item: Printable = {
      element: this,
      pending: () => null,
      surface: () => (still() ? this.#surface : null),
      lines: () => (still() ? this.#onPaper() : []),
      signal: () => this.#life.signal,
    };
    return printOnPaper(
      shown.detail.title,
      [item],
      this.getAttribute(PAGE_HEADER),
      nearestLocale(this),
      (on) => this.#printing.wait(on),
    );
  }

  /**
   * What the list prints of this card, whatever it has come to by then: the widget, or
   * `name` and why it is not there, or nothing once the card is off the page. Of the
   * lines only the `kept` ones, and without the notes nothing of a card with no widget.
   *
   * @internal
   */
  [ON_PAPER](name: string, kept: PrintAllText | null): Printable {
    return {
      element: this,
      pending: () => this.#pending,
      surface: () => this.#shown && this.#surface,
      lines: () => (this.isConnected ? this.#inReport(name, kept) : []),
      signal: () => this.#life.signal,
    };
  }

  /** What the clock planned: a try at the load that failed, else a refresh. */
  #due(): Promise<void> {
    return this.#retry.hidden ? this.#ask() : this.#load(true);
  }

  #ask(): Promise<void> {
    if (this.#run !== null || !this.#refreshable) {
      return this.#reading;
    }
    if (this.#clock.wait > 0) {
      this.#clock.plan(0);
      return this.#reading;
    }
    return this.#read();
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
        [WIDGET_ACTED_EVENT]: this.#actedOnPage,
      },
      this.#onPage.signal,
    );
    this.#clock.start();
    this.#schedule();
  }

  disconnectedCallback(): void {
    // Moved within the page, it is connected again by now, and keeps what it shows.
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
    if (name === "refresh-seconds") {
      if (!this.#clock.retrying) {
        this.#planNext();
      }
      return;
    }
    if (
      name === "chat-about" ||
      name === PRINT_BUTTON ||
      name === EXPORT_BUTTON ||
      name === HEADER_BUTTONS
    ) {
      this.#offer();
      return;
    }
    this.#clear();
    if (name !== BLOCK_REMOTE_IMAGES) {
      // Another widget: nothing of the last one stays, its floor included.
      this.#clock.hold(0);
      this.#fetchFrom = 0;
    }
    this.#schedule();
  }

  /** What draws a surface of each catalog id; its images ask the attribute, so it is never out of date. */
  #renderersOf(catalog: A2uiHostCatalog | null): OperationsOptions["catalogs"] {
    return hostCatalog(catalog ?? undefined, "ag-ui-widget catalog", () =>
      this.hasAttribute(BLOCK_REMOTE_IMAGES),
    ).renderers;
  }

  /** Whether there is anything to refresh: never for a snapshot, or a surface not drawn. */
  get #refreshable(): boolean {
    const shown = this.#shown;
    return (
      shown?.detail.live === true && shown.detail.bound.length > 0 && modelOf(shown) !== undefined
    );
  }

  /** Fetch once this task ends, so attributes and properties set together count as one change, and calls too. */
  #schedule(asked = false): void {
    this.#asked = asked;
    if (this.#scheduled) {
      return;
    }
    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;
      const reloading = this.#reloading;
      this.#reloading = false;
      if (this.isConnected) {
        void (this.#asked ? this.#reloadNow() : this.#load(false, reloading));
      }
    });
  }

  /** What {@link reload} asked for, unless something is to be answered first or comes by itself. */
  #reloadNow(): void {
    if (this.#busy) {
      this.#putOff = "fetch";
    } else if (this.#shown !== null || !this.#clock.retrying) {
      void this.#fetchAnew(true);
    }
    // Else a load is tried again by itself, which reads what this would.
  }

  /** Whether an action, its question or a pin is on its way, which a fetch would drop. */
  get #busy(): boolean {
    return this.#shown?.gate.held === true || this.#pinning;
  }

  /** Fetch what the card shows, or was to show, again: it stays as high meanwhile, and its line is said again after. */
  #fetchAnew(asked = false): Promise<void> {
    const key = this.#message?.key;
    const settled = key === undefined || key === "refreshed" || UNSETTLED.has(key);
    const outcome = this.#shown === null ? this.#outcome : settled ? null : key;
    const unfinished = this.#unfinished;
    // Lower, the page under it would move, and a browser does not put back what it scrolled to the top.
    this.#empty(getComputedStyle(this.#frame).height);
    // The load may answer with what is set here, which until now can be a refresh that waits for the load.
    this.#reading = Promise.resolve();
    const loading = this.#load(false, asked);
    // Set here, since the load starts with a clear.
    this.#redrawn = true;
    this.#outcome = outcome;
    this.#unfinished = unfinished;
    return loading;
  }

  /** Drop the widget on screen and everything it asked for, and the height kept unless it is `held`. */
  #clear(held: string | null = null): void {
    this.#hold(held);
    this.#life.abort();
    this.#run?.abort();
    this.#run = null;
    this.#clock.plan(null);
    this.#shown = null;
    this.#loading = null;
    this.#tries.startOver();
    this.#heardPin = null;
    this.#heardShared = null;
    this.#pinning = false;
    this.#owed = [];
    this.#restarted = false;
    this.#refetched = false;
    this.#redrawn = false;
    this.#putOff = null;
    this.#unfinished = null;
    this.#outcome = null;
    this.#readAt = null;
    this.#stale = null;
    this.#message = null;
    this.#clicked = null;
    this.#retry.hidden = true;
    this.#surface.replaceChildren();
    this.#asking.replaceChildren();
    this.#export.reset();
    this.#withheld.hidden = true;
    this.#unread.hidden = true;
    this.#drawFrame();
    this.#drawMessages();
  }

  /** Keep the card this high at least, as a computed style says it, or let it go with `null`. */
  #hold(height: string | null): void {
    this.#held = height;
    this.#frame.style.minHeight = height ?? "";
    this.#frame.toggleAttribute("data-held", height !== null);
  }

  /** Focus the frame, and scroll to it unless an update, which nobody here asked for, is on its way. */
  #focusFrame(): void {
    this.#frame.focus({ preventScroll: this.#held !== null });
  }

  /** `again`: a try made by itself, after one that failed; `asked`: {@link reload} was called. */
  #load(again = false, asked = false): Promise<void> {
    if (!again && this.#heldBack()) {
      return Promise.resolve();
    }
    const loading = this.#fetchWidget(again, asked);
    this.#loading = loading;
    return loading;
  }

  /** Whether the server said to wait before the widget is fetched again: it is, then, by itself. */
  #heldBack(): boolean {
    const wait = this.#fetchFrom - performance.now();
    if (wait <= 0) {
      return false;
    }
    if (!this.#clock.retrying) {
      this.#clear(this.#held);
      this.#retry.hidden = false;
      this.#say("retrying");
      this.#clock.retry(wait / 1000);
    }
    return true;
  }

  async #fetchWidget(again: boolean, asked: boolean): Promise<void> {
    if (again) {
      // A print that names this card as failed listens to it, and to the next one from then on.
      this.#life.abort();
      // The card is empty already. Its line and its button stay: the line is not said twice, nor focus lost.
      this.#heardPin = null;
      this.#heardShared = null;
    } else {
      this.#clear(this.#held);
    }
    const url = readUrl(this, "data-widgets-url") ?? "";
    const id = this.#id;
    if (url === "" || id === "") {
      this.#hold(null);
      return;
    }
    const life = new AbortController();
    this.#life = life;
    const client = new WidgetClient(url, id, (to, init) => requestAs(this, this.#warned, to, init));
    if (!again) {
      this.#say("loading");
    }
    const answer = await inTime(life.signal, (signal) => client.fetch(signal), UNANSWERED);
    if (life.signal.aborted) {
      return;
    }
    if (answer.body === null) {
      if (answer.status === 429 && answer.retryAfter !== null) {
        this.#fetchFrom = performance.now() + answer.retryAfter * 1000;
        if (asked) {
          // Tried once by itself. The try is not `asked`, so one told to wait as well plans none.
          this.#clock.retry(Math.max(1, answer.retryAfter));
        }
      }
      this.#notLoaded(answer.status);
      return;
    }
    const detail = answer.body;
    const gate = new ActionGate(detail.unbound);
    const options: OperationsOptions = {
      catalogs: this.#renderers,
      functions: BASIC_FUNCTIONS,
      locale: () => nearestLocale(this),
      live: detail.live,
      gate,
      strings: this.#notices,
      nextId: this.#nextId,
      onAction: (action) => {
        if (this.#shown === shown) {
          // A copy: a field edited before the viewer agrees must not change what they agreed to.
          void this.#act(shown, structuredClone(action), null);
        }
      },
      onOffer: () => this.#offerSoon(),
      onError: (error) => console.warn("ag-ui-widget: A2UI error", error),
    };
    const surfaces = applyOperations(detail.operations, options);
    const shown: Shown = { client, detail, options, gate, surfaces };
    if (surfaces.size === 0 || !this.#draw(() => this.#drawSurfaces(surfaces))) {
      this.#notLoaded(200);
      return;
    }
    this.#shown = shown;
    // A pin heard while this was fetching is newer than what the fetch read.
    this.#pinned = this.#heardPin ?? detail.pinned;
    this.#heardPin = null;
    if (this.#root.activeElement === this.#retry) {
      this.#focusFrame();
    }
    this.#retry.hidden = true;
    this.#say(this.#outcome);
    this.#drawFrame();
    this.#emit<WidgetLoadedDetail>(WIDGET_LOADED_EVENT, {
      id,
      mode: detail.live ? "live" : "snapshot",
      pinned: this.#pinned,
      ...(detail.managed === null ? {} : { managed: structuredClone(detail.managed) }),
    });
    if (!life.signal.aborted) {
      this.#loading = null;
      await (this.#finish(shown) ?? this.#readNew(shown));
      // Not before its data is in, where that is on its way: a fetch may come without.
      if (!life.signal.aborted) {
        this.#hold(null);
      }
    }
  }

  /** Make the calls that the refresh which told of this version left to the browser, if it did. */
  #finish(shown: Shown): Promise<void> | null {
    const first = this.#unfinished;
    if (first === null || this.#scheduled) {
      // A fetch that is asked for already makes them.
      return null;
    }
    this.#unfinished = null;
    // A drawing of a catalog this page lacks has no data model to read into.
    return first.version === shown.detail.version && this.#refreshable
      ? this.#read(false, first)
      : null;
  }

  /** The first refresh of a new drawing. Where it has to wait and a place is empty, the line says until when. */
  #readNew(shown: Shown): Promise<void> {
    const { wait } = this.#clock;
    if (wait > 0 && this.#message === null && this.#refreshable && this.#blank(shown)) {
      this.#say("refreshSoon", { seconds: Math.ceil(wait / 1000) });
    }
    return this.#refreshNow();
  }

  /**
   * Empty the card of a widget that is gone, or keep it as high as it is `held` for the one on its
   * way. Says whether an action was on its way, which this drops.
   */
  #empty(held: string | null = null): boolean {
    const focused = this.#root.activeElement;
    // Read before the clear, which aborts the action's request and drops its line.
    const acting = this.#message?.key === "acting";
    this.#clear(held);
    if (focused !== null && focused.closest(".of-list") === null) {
      // What had it is gone, so it waits on the frame, as on Try again.
      this.#focusFrame();
    }
    return acting;
  }

  /** `acting`: an action was on its way, which this drops unanswered, so the line says so. */
  #notLoaded(status: number | null, during: "load" | "refresh" = "load", acting = false): void {
    this.#loading = null;
    this.#surface.replaceChildren();
    this.#retry.hidden = false;
    const failed = this.#tries.plan(status) || this.#clock.retrying ? "retrying" : "failed";
    if (failed === "failed") {
      this.#hold(null);
    }
    this.#say(acting ? "actionUnanswered" : (NOT_LOADED[status ?? 0] ?? failed));
    this.#fail(during, status);
  }

  /** The refresh button: say what comes of it, since a floor may hold it back. */
  #askRefresh(): void {
    const wait = this.#clock.wait;
    // Asked by hand, so it may fetch the widget once more.
    this.#refetched = false;
    if (this.#message?.key === "acting") {
      // Its line says why the controls are off, until the action is answered.
    } else if (this.#run === null && wait > 0) {
      this.#say("refreshSoon", { seconds: Math.ceil(wait / 1000) });
    } else {
      this.#say("refreshing");
    }
    void this.#refreshNow();
  }

  /**
   * Start a refresh, in place of one in flight; `acted` when an action that ended `ok` asks for it.
   * `first` is a first leg that is answered already, to go on from.
   */
  #read(acted = false, first: WidgetRefresh | null = null): Promise<void> {
    this.#run?.abort();
    this.#run = new AbortController();
    this.#clock.plan(null);
    this.#reading = this.#readLegs(this.#shown as Shown, this.#run, acted, first);
    return this.#reading;
  }

  async #readLegs(
    shown: Shown,
    run: AbortController,
    acted: boolean,
    answered: WidgetRefresh | null,
  ): Promise<void> {
    const floor = shown.detail.minRefreshSeconds;
    let answer: WidgetAnswer<WidgetRefresh>;
    if (answered === null) {
      // From the request, and again from its answer: the server counts from somewhere between.
      this.#clock.hold(floor);
      answer = await inTime(run.signal, (signal) => shown.client.refresh(signal), UNANSWERED);
      if (this.#run !== run) {
        return;
      }
      this.#clock.hold(floor);
    } else {
      answer = { body: answered };
    }
    let second = false;
    const first = answer.body;
    if (isOfAnother(shown, first)) {
      return this.#updated(shown, first);
    }
    if (first !== null && leavesSome(first)) {
      this.#take(shown, first.outcomes);
      const results = await runClientCalls(first.calls, this.#tools, this.#told);
      second = true;
      // Nothing is sent for a refresh that was put aside meanwhile: its signal is aborted.
      answer = await inTime(
        run.signal,
        (signal) => shown.client.finishRefresh(results, signal),
        UNANSWERED,
      );
      if (this.#run !== run) {
        return;
      }
      if (isOfAnother(shown, answer.body)) {
        return this.#updated(shown, null);
      }
    }
    this.#run = null;
    if (answer.body === null) {
      this.#notRefreshed(shown, answer, second);
      return;
    }
    const ended = this.#take(shown, answer.body.outcomes.map(settled));
    this.#restarted = false;
    const firstOfDrawing = this.#redrawn;
    this.#redrawn = false;
    this.#refetched = false;
    this.#tries.startOver();
    this.#readAt = ended.ok > 0 ? new Date() : null;
    this.#stale = null;
    const key = this.#message?.key;
    if (UNSETTLED.has(key)) {
      this.#say("refreshed");
    } else if (key === "refreshed" || (key === "actionOk" && !acted && !firstOfDrawing)) {
      // Its own refresh, and a new drawing's first, leave an action's outcome to be read.
      this.#say(null);
    }
    this.#planNext();
    this.#emit<WidgetRefreshedDetail>(WIDGET_REFRESHED_EVENT, { id: this.#id, ...ended });
  }

  /**
   * The widget was saved again since it was drawn, so none of the answer is taken: its
   * paths need not be the drawing's. The widget is fetched again, once: where the
   * refresh after that differs too, as from a server that lags, it counts as failed,
   * and only the one after that may fetch it again. `first` is the first leg that said so, or
   * `null` where the second did.
   */
  async #updated(shown: Shown, first: WidgetRefresh | null): Promise<void> {
    this.#run = null;
    if (this.#busy) {
      this.#putOff ??= "refresh";
      return;
    }
    if (this.#refetched) {
      this.#refetched = false;
      this.#redrawn = false;
      this.#notRefreshed(shown, { body: null, status: 200, retryAfter: null }, first === null);
      return;
    }
    const loading = this.#fetchAnew();
    this.#refetched = true;
    this.#unfinished = first !== null && leavesSome(first) ? first : null;
    await loading;
  }

  /** Ask for what waited for an action or a pin to end. */
  #resume(): void {
    const due = this.#putOff;
    this.#putOff = null;
    if (due === "fetch") {
      // Once this task ends, when the line says what the action or the pin came to.
      void this.reload();
    } else if (due === "refresh") {
      this.#clock.plan(0);
    }
  }

  /**
   * A refresh request that failed keeps what is drawn, less a `client` path
   * whose data never came: a `401` too, often a sign-in that only expired. A
   * `403` or `404` empties the card, since access or the widget is gone. One
   * that got no answer is tried again, and does not wait the floor out: where
   * the server did count it, the next is a `429` that says how long to wait.
   */
  #notRefreshed(
    shown: Shown,
    answer: Extract<WidgetAnswer<WidgetRefresh>, { body: null }>,
    second: boolean,
  ): void {
    if (answer.status === 403 || answer.status === 404) {
      this.#notLoaded(answer.status, "refresh", this.#empty());
      return;
    }
    if (this.#owed.length > 0) {
      this.#write(
        shown,
        this.#owed.map((path) => ({ path, status: "failed" })),
      );
      this.#owed = [];
      this.#unread.hidden = false;
    }
    if (answer.status === 429) {
      // No failure: the server read this data for the viewer moments ago. Ask when it says.
      this.#clock.hold(Math.max(1, answer.retryAfter ?? shown.detail.minRefreshSeconds), true);
      const key = this.#message?.key;
      if (
        key === "refreshing" ||
        key === "refreshRetrying" ||
        (key === undefined && this.#blank(shown))
      ) {
        this.#say("refreshSoon", { seconds: Math.ceil(this.#clock.wait / 1000) });
      }
      this.#clock.plan(0);
      return;
    }
    const key = this.#message?.key;
    // A try made by itself says nothing over what an action or a pin came to meanwhile.
    const kept = this.#tries.begun && key !== undefined && !UNSETTLED.has(key);
    const passing = ReadTries.isPassing(answer.status);
    if (passing) {
      this.#clock.hold(0);
    }
    const retrying = this.#tries.plan(answer.status);
    this.#stale = retrying
      ? "refreshRetrying"
      : answer.status === 401
        ? "refreshSignInExpired"
        : "refreshFailed";
    if (key !== "acting" && !kept) {
      this.#say(this.#stale);
    }
    if (retrying) {
      // Planned already.
    } else if (second && answer.status === 409 && !this.#restarted) {
      // The server kept nothing of the first leg: start over, once, when the floor allows.
      this.#restarted = true;
      this.#clock.plan(0);
    } else {
      // The interval still keeps to the floor, which only the viewer may now pass.
      this.#planNext(passing ? shown.detail.minRefreshSeconds : 0);
    }
    this.#fail("refresh", answer.status);
  }

  /** Whether a bound path shows nothing: withheld or unread before this fetch, and not yet read again. */
  #blank(shown: Shown): boolean {
    const model = modelOf(shown) as DataModel;
    return shown.detail.bound.some((path) => model.get(path) == null);
  }

  /** Plan the interval's next refresh, from now, in `least` seconds or more; none without `refresh-seconds`. */
  #planNext(least = 0): void {
    const seconds = Number(this.getAttribute("refresh-seconds"));
    if (this.#run === null) {
      const every = Number.isFinite(seconds) && seconds > 0 && this.#refreshable;
      this.#clock.plan(every ? Math.max(1, seconds, least) : null);
    }
  }

  /**
   * Take one leg's outcomes into the surface and its notices. A bound path the
   * answer leaves out was not read either, so it is emptied as a failed one is.
   * One that is not bound is passed over, so no answer touches what is kept as saved.
   */
  #take(
    shown: Shown,
    outcomes: readonly PathOutcome[],
  ): Pick<WidgetRefreshedDetail, "ok" | "refused" | "unread"> {
    const all = shown.detail.bound.map(
      (path): PathOutcome =>
        outcomes.find((outcome) => outcome.path === path) ?? { path, status: "failed" },
    );
    const count = (...statuses: PathOutcome["status"][]): number =>
      all.filter(({ status }) => statuses.includes(status)).length;
    this.#write(shown, all);
    this.#owed = all.filter(isClient).map(({ path }) => path);
    const ended = {
      ok: count("ok"),
      refused: count("refused"),
      unread: count("unavailable", "failed"),
    };
    const waiting = this.#owed.length > 0;
    for (const [notice, paths] of [
      [this.#withheld, ended.refused],
      [this.#unread, ended.unread],
    ] as const) {
      // While a second leg is awaited a notice is never taken down, or each refresh would say it again.
      notice.hidden = paths === 0 && (notice.hidden || !waiting);
    }
    return ended;
  }

  /**
   * Write outcomes into the surface's own model, at once, so every control on
   * it stays. Where a host's renderer throws, the rest of the surface may still
   * show what was there before: it is drawn again, or else not at all.
   */
  #write(shown: Shown, outcomes: readonly PathOutcome[]): void {
    const model = modelOf(shown) as DataModel;
    const written = this.#draw(() => model.set("", applyOutcomes(model.get(""), outcomes)));
    if (!written && !this.#draw(() => this.#drawSurfaces(shown.surfaces))) {
      this.#surface.replaceChildren();
    }
  }

  /** Post `action`, with the token of the consent the viewer gave, and do what the answer says. */
  async #act(shown: Shown, action: UserAction, token: string | null): Promise<void> {
    const { signal } = this.#life;
    shown.gate.hold(true);
    this.#say("acting");
    const answer = await inTime(signal, (its) => shown.client.act(action, token, its), UNANSWERED);
    if (signal.aborted) {
      return;
    }
    if (answer.body === null) {
      this.#release(shown);
      this.#say(unanswered(answer.status) ? "actionUnanswered" : "actionFailed");
      this.#fail("action", answer.status);
      return;
    }
    const acted = answer.body;
    if (acted.status === "consent") {
      this.#askConsent(shown, action, acted.consent);
      return;
    }
    this.#release(shown);
    if (acted.status === "inexact") {
      // The server ran nothing: it asked, and waits for a token that is never sent.
      this.#say("consentInexact");
      this.#fail("action", 200);
      return;
    }
    this.#say(ACTED[acted.status]);
    if (acted.status === "ok") {
      this.#applyTo(shown, acted.operations);
      // The server lets one refresh through after an action, so one in flight, read before it, goes.
      this.#clock.hold(0);
      this.#tries.startOver();
      // A fetch that waited for this reads the data too, and the server lets no second refresh through.
      if (this.#refreshable && !this.#scheduled) {
        void this.#read(true);
      }
    }
    this.#emit<WidgetActedDetail>(WIDGET_ACTED_EVENT, {
      id: this.#id,
      name: action.name,
      status: acted.status,
    });
  }

  /** Ask the viewer about the exact call; only their Agree posts its token. */
  #askConsent(shown: Shown, action: UserAction, consent: WidgetConsent): void {
    this.#say(null);
    const displays = this.argumentDisplays?.get(consent.tool);
    const drawn = {
      source: { kind: "widget" as const, id: this.#id },
      display: {
        locale: nearestLocale(this),
        ...(displays === undefined ? {} : { arguments: displays }),
      },
      format: (payload: ToolPayload) => this.formatToolPayload?.(payload) ?? null,
    };
    const answer = (agreed: boolean): void => {
      card.remove();
      if (agreed) {
        void this.#act(shown, action, consent.token);
      } else {
        this.#release(shown);
      }
    };
    const card = consentCard(consent, this.#strings, answer, drawn);
    this.#asking.replaceChildren(card);
    if (!this.#elsewhere) {
      card.focus();
    }
  }

  /** Let the surface's controls work again, and focus return to the one that was used. */
  #release(shown: Shown): void {
    shown.gate.hold(false);
    this.#refocus(this.#clicked);
    this.#resume();
  }

  /** Apply the messages an action's answer carried; a data model update needs no redraw. */
  #applyTo(shown: Shown, operations: readonly unknown[]): void {
    this.#draw(() => {
      shown.surfaces = applyOperations(operations, shown.options, shown.surfaces);
      if (!operations.every((operation) => isObject(operation) && "updateDataModel" in operation)) {
        this.#drawSurfaces(shown.surfaces);
      }
    });
    // A surface the operations deleted leaves nothing to refresh, so the button goes.
    this.#drawFrame();
  }

  #drawSurfaces(surfaces: SurfaceSet): void {
    this.#surface.replaceChildren(...drawSurfaces(surfaces, this.#notices));
  }

  /**
   * Run a change to what is drawn, and put focus back where the change took it
   * from. A host's renderer that throws is reported, and answers `false`.
   */
  #draw(change: () => void): boolean {
    const focused = this.#root.activeElement;
    const held =
      focused !== null && this.#surface.contains(focused) ? this.#placeOf(focused) : null;
    try {
      change();
      return true;
    } catch (error) {
      console.warn("ag-ui-widget: a component could not be drawn", error);
      return false;
    } finally {
      this.#refocus(held);
    }
  }

  #placeOf(target: Element): Place {
    const control = target.closest("[data-a2ui-control]") ?? target;
    const owner = control.closest("[data-a2ui-id]");
    const id = owner?.getAttribute("data-a2ui-id") ?? "";
    return { control, id, at: this.#drawnAs(id).indexOf(owner as Element) };
  }

  /** Every component drawn under this id: a list template draws one per item. */
  #drawnAs(id: string): Element[] {
    return [...this.#surface.querySelectorAll("[data-a2ui-id]")].filter(
      (element) => element.getAttribute("data-a2ui-id") === id,
    );
  }

  /** Focus `place` again, unless the viewer's focus is somewhere by now. */
  #refocus(place: Place | null): void {
    if (place === null || this.#root.activeElement !== null || this.#elsewhere) {
      return;
    }
    const control = place.control.isConnected
      ? place.control
      : this.#drawnAs(place.id)[place.at]?.querySelector("[data-a2ui-control]");
    (control as HTMLElement | null | undefined)?.focus();
  }

  /** Whether focus is on something else of the page, and not to be taken from it. */
  get #elsewhere(): boolean {
    const focused = document.activeElement;
    return focused !== null && focused !== document.body && this.#root.activeElement === null;
  }

  async #togglePin(): Promise<void> {
    const shown = this.#shown as Shown;
    if (this.#pinning) {
      return;
    }
    const { signal } = this.#life;
    const pinned = !this.#pinned;
    this.#pinning = true;
    this.#setPinned(pinned);
    if (this.#message?.key === "pinFailed") {
      this.#say(null);
    }
    const answer = await inTime(
      signal,
      (its) => (pinned ? shown.client.pin(its) : shown.client.unpin(its)),
      UNANSWERED,
    );
    if (signal.aborted) {
      return;
    }
    this.#pinning = false;
    this.#resume();
    const heard = this.#heardPin;
    this.#heardPin = null;
    if (answer.body === null) {
      // Back to what was heard meanwhile, which the press did not change, else to what it was.
      this.#setPinned(heard ?? !pinned);
      this.#say("pinFailed");
      this.#fail("pin", answer.status);
      return;
    }
    this.#emit<WidgetPinnedDetail>(WIDGET_PINNED_EVENT, { id: this.#id, pinned });
  }

  /** The server kept a pin of this widget drawn elsewhere on the page: this one shows it too. */
  readonly #pinnedOnPage = (event: Event): void => {
    if (!this.#isOfThis(event)) {
      return;
    }
    const { pinned } = (event as CustomEvent<WidgetPinnedDetail>).detail;
    // One on its way from here says what it came to itself; a fetch on its way reads before this.
    if (this.#pinning || this.#shown === null) {
      this.#heardPin = pinned;
    } else {
      this.#setPinned(pinned);
    }
  };

  /** Deleted from a list on the page: said as a refresh that finds it gone says it, with nothing asked. */
  readonly #deletedOnPage = (event: Event): void => {
    if (!this.#isOfThis(event)) {
      return;
    }
    const acting = this.#empty();
    this.#retry.hidden = false;
    this.#say(acting ? "actionUnanswered" : "notFound");
  };

  /** Shared or taken back from a list on the page. */
  readonly #sharedOnPage = (event: Event): void => {
    if (this.#isOfThis(event)) {
      this.#heardShared = (event as CustomEvent<WidgetSharedDetail>).detail.shared;
    }
  };

  /** Whether an event tells of this widget: its id, from an element of the same widgets URL. */
  #isOfThis(event: Event): boolean {
    const { id } = (event as CustomEvent<WidgetDeletedDetail>).detail;
    return id === this.#id && isOfMount(event, this.getAttribute("data-widgets-url") ?? "");
  }

  /**
   * An action taken on this widget drawn elsewhere on the page: what this one
   * shows is from before it. That one's own refresh starts the server's floor
   * again, so this one asks once it has passed, with a second for it to be sent.
   */
  readonly #actedOnPage = (event: Event): void => {
    const { id, status } = (event as CustomEvent<WidgetActedDetail>).detail;
    if (
      event.composedPath()[0] === this ||
      status !== "ok" ||
      id !== this.#id ||
      !isOfMount(event, this.getAttribute("data-widgets-url") ?? "") ||
      !this.#refreshable
    ) {
      return;
    }
    this.#run?.abort();
    this.#run = null;
    this.#tries.startOver();
    this.#clock.hold((this.#shown as Shown).detail.minRefreshSeconds + 1);
    this.#clock.plan(0);
  };

  #setPinned(pinned: boolean): void {
    this.#pinned = pinned;
    this.#pin.setAttribute("aria-pressed", String(pinned));
    // ::part() takes no attribute selector, so the state is a part name, stated for the parts check.
    if (pinned) {
      this.#pinIcon.setAttribute("part", "pin-icon pin-icon-pinned");
    } else {
      this.#pinIcon.setAttribute("part", "pin-icon");
    }
  }

  /** Under the title: taken out and not hidden, since a host's `::part()` could lay a hidden one out. */
  #drawManaged(): void {
    const managed = this.#shown?.detail.managed ?? null;
    write(
      this.#managedSlot,
      managed && fillUiString(this.#strings.managedBy, { name: managed.by }),
    );
    if (managed === null) {
      this.#managed.remove();
    } else if (!this.#managed.isConnected) {
      this.#header.after(this.#managed);
    }
    this.#managed.hidden =
      this.#managedSlot.textContent?.trim() === "" &&
      this.#managedSlot.assignedElements({ flatten: true }).length === 0;
  }

  /** What stands around the surface: the title, the buttons, the saved line and the frozen paths. */
  #drawFrame(): void {
    const strings = this.#strings;
    const detail = this.#shown?.detail;
    const none = detail === undefined;
    this.#title.hidden = none;
    this.#pin.hidden = none;
    this.#title.textContent = detail?.title ?? "";
    this.#pinLabel.textContent = strings.pin;
    this.#setPinned(this.#pinned);
    this.#refresh.textContent = strings.refresh;
    this.#refresh.hidden = !this.#refreshable;
    this.#offer();
    this.#printing.draw(strings.print, strings.printPreparing);
    this.#chatAbout.textContent = strings.chatAbout;
    this.#retry.textContent = strings.retry;
    this.#withheld.textContent = strings.withheld;
    this.#unread.textContent = strings.unread;
    this.#drawManaged();
    const savedAt = detail === undefined || detail.live ? null : detail.savedAt;
    this.#saved.hidden = savedAt === null;
    this.#saved.dateTime = savedAt ?? "";
    this.#saved.textContent =
      savedAt === null
        ? ""
        : fillUiString(detail?.savedBy ? strings.savedBy : strings.savedAt, {
            time: timeInWords(savedAt, nearestLocale(this)),
            name: detail?.savedBy ?? "",
          });
    const frozen = detail?.live ? detail.frozen.map((path) => this.#nameOf(path)) : [];
    this.#frozen.hidden = frozen.length === 0;
    this.#frozen.replaceChildren(...frozenLine(frozen, strings));
  }

  /**
   * Show the buttons an attribute decides on, for a widget that is drawn, each in its
   * row. A list's own stay: a widget that cannot be drawn may be deleted or taken back too.
   */
  #offer(): void {
    const none = this.#shown === null;
    this.#chatAbout.hidden = none || !this.hasAttribute("chat-about");
    // Some browsers inside an app have no print() at all.
    this.#print.hidden =
      none || this.getAttribute(PRINT_BUTTON) === "false" || typeof window.print !== "function";
    const exports = !none && this.getAttribute(EXPORT_BUTTON) !== "false";
    this.#export.draw(exports ? offersOf(this.#shown as Shown) : [], this.#strings);
    placeButtons(this.#root);
  }

  /** The same once this task ends: a draw offers the data of each component by itself. */
  #offerSoon(): void {
    if (!this.#offering) {
      this.#offering = true;
      queueMicrotask(() => {
        this.#offering = false;
        this.#offer();
      });
    }
  }

  /** What an exporter is told of the widget, beside the data. */
  #exported(): Omit<WidgetExport, "data"> {
    const shown = this.#shown as Shown;
    const { title, live, savedAt } = shown.detail;
    const saved = new Date(savedAt ?? "");
    const readAt = live ? this.#readAt : Number.isNaN(saved.getTime()) ? null : saved;
    const withheld = !this.#withheld.hidden;
    // Emptied before this page read any of it: no line says so then, and nor why.
    const blank = this.#readAt === null && !withheld && this.#blank(shown);
    return { id: this.#id, title, readAt, withheld, unread: !this.#unread.hidden || blank };
  }

  /**
   * What stands above the surface on paper: the title, how old the data is, and
   * what of it is old, missing or kept as saved. A live widget's names nobody,
   * since the data is its viewer's own. Only what `kept` names; `null` is all of it.
   */
  #onPaper(kept: PrintAllText | null = null): readonly Node[] {
    const strings = this.#strings;
    const copy = (line: HTMLElement): HTMLElement => line.cloneNode(true) as HTMLElement;
    const time = part("time", "saved");
    const at = (this.#readAt ?? new Date()).toISOString();
    time.dateTime = at;
    time.textContent = fillUiString(this.#readAt === null ? strings.printedAt : strings.readAt, {
      time: timeInWords(at, nearestLocale(this)),
    });
    const failed = part("p", "failed");
    // The time has a line of its own here, which a host may leave out.
    failed.textContent =
      this.#stale && fillUiString(strings[this.#stale], { time: strings.readBefore });
    const frozen = copy(this.#frozen);
    for (const list of frozen.querySelectorAll("details")) {
      list.open = true;
    }
    const lines = [
      ["title", copy(this.#title)],
      ["time", this.#saved.hidden ? time : copy(this.#saved)],
      ["notes", failed],
      ["notes", copy(this.#withheld)],
      ["notes", copy(this.#unread)],
      ["time", frozen],
    ] as const;
    return lines.flatMap(([name, line]) =>
      (kept?.has(name) ?? true) && !line.hidden && line.textContent !== "" ? [line] : [],
    );
  }

  /** The lines of {@link #onPaper} in a report, where a widget that is not there or not read is named. */
  #inReport(name: string, kept: PrintAllText | null): readonly Node[] {
    const notes = kept?.has("notes") ?? true;
    const strings = this.#strings;
    const why = part("p", "failed");
    why.textContent = strings.notReady;
    if (this.#shown !== null) {
      if (this.#run === null) {
        // Nothing is on its way, as where the server asked to wait longer than a print can.
        why.textContent = strings.unread;
      }
      const lines = this.#onPaper(kept);
      return this.#unready && notes ? [...lines, why] : lines;
    }
    if (!notes) {
      return [];
    }
    const title = part("h3", "title");
    title.textContent = name;
    if (this.#message !== null && this.#message.key !== "loading") {
      // On paper nothing is tried again.
      const { key } = this.#message;
      why.textContent = key === "retrying" ? strings.failed : this.#status.textContent;
    }
    return [title, why];
  }

  /** The widget on its way, or the first read of its data; `null` when neither is. */
  get #pending(): Promise<unknown> | null {
    if (this.#scheduled) {
      return Promise.resolve().then(() => this.#loading);
    }
    return this.#loading ?? (this.#unready && this.#run !== null ? this.#reading : null);
  }

  /** Whether the widget is drawn with an empty place where data is to come, and no line says why. */
  get #unready(): boolean {
    const said = this.#stale !== null || !this.#withheld.hidden || !this.#unread.hidden;
    return (
      this.#refreshable &&
      this.#readAt === null &&
      (this.#run !== null || !said) &&
      this.#blank(this.#shown as Shown)
    );
  }

  #nameOf(path: string): string {
    return pointerTokens(path).join(" / ") || this.#strings.frozenAll;
  }

  #say(key: keyof WidgetStrings | null, values: Message["values"] = {}): void {
    this.#message = key === null ? null : { key, values };
    this.#drawMessages();
  }

  #drawMessages(): void {
    const message = this.#message;
    const read = this.#readAt;
    const time =
      read === null
        ? this.#strings.readBefore
        : timeInWords(read.toISOString(), nearestLocale(this));
    const text =
      message === null ? "" : fillUiString(this.#strings[message.key], { time, ...message.values });
    const key = message?.key;
    this.#line.say(text, key === "loading" ? "late" : WORKING.has(key) ? "busy" : "plain");
    this.#status.hidden = text === "";
    const failed = FAILURES.has(key) || !this.#retry.hidden;
    this.#messages.toggleAttribute("data-failed", failed);
    markFailed(this.#status, "status", failed);
  }

  get #id(): string {
    return this.getAttribute("widget-id") ?? "";
  }

  #emit<T>(type: string, detail: T): void {
    emit(this, type, detail);
  }

  #fail(during: WidgetErrorDetail["during"], status: number | null): void {
    this.#emit<WidgetErrorDetail>(WIDGET_ERROR_EVENT, { id: this.#id, during, status });
  }
}

/** The data model the widget's paths point into: that of the one surface it draws. */
function modelOf(shown: Shown) {
  return [...shown.surfaces.values()].find(({ surface }) => surface !== null)?.surface?.model;
}

/** What reads the data each of the widget's components offers. */
function offersOf({ surfaces }: Shown) {
  return [...surfaces.values()].flatMap(({ surface }) => surface?.offers ?? []);
}

/** Whether a refresh read its values for another version of the widget than the one drawn. */
function isOfAnother({ detail }: Shown, read: WidgetRefresh | null): boolean {
  const version = read?.version ?? null;
  return version !== null && detail.version !== null && version !== detail.version;
}

/** Whether a first leg leaves something to the browser. */
function leavesSome({ calls, outcomes }: WidgetRefresh): boolean {
  return calls.length > 0 || outcomes.some(isClient);
}

function isClient({ status }: PathOutcome): boolean {
  return status === "client";
}

/** Whether a write's answer left it open that the server ran it: none came, or a gateway's, or an unreadable one. */
function unanswered(status: number | null): boolean {
  return status === null || status === 502 || status === 504 || (status >= 200 && status < 300);
}

/** The last leg's outcome: a path still left to the browser then was not read. */
function settled(outcome: PathOutcome): PathOutcome {
  return isClient(outcome) ? { path: outcome.path, status: "failed" } : outcome;
}

/** The frozen paths' names in a line, or behind a summary when there are many. */
function frozenLine(names: readonly string[], strings: WidgetStrings): Node[] {
  if (names.length <= FROZEN_IN_LINE) {
    return [document.createTextNode(fillUiString(strings.frozen, { names: names.join(", ") }))];
  }
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = fillUiString(strings.frozenMany, { count: names.length });
  const list = document.createElement("ul");
  for (const name of names) {
    const item = document.createElement("li");
    item.textContent = name;
    list.append(item);
  }
  details.append(summary, list);
  return [details];
}

declare global {
  interface HTMLElementTagNameMap {
    "ag-ui-widget": AgUiWidget;
  }
}
