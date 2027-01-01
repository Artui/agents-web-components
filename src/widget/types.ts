import type { NoticeStrings } from "../a2ui/core/notice_strings.js";
import type { OfferedData } from "../a2ui/core/offered_data.js";
import type { Managed } from "../core/managed.js";
import type { PayloadStrings } from "../ui/progress/payload_strings.js";
import type { UiStrings } from "../ui/ui_strings.js";

/** The element's text. A `{token}` is filled by the element. */
export interface WidgetStrings
  extends PayloadStrings,
    Pick<UiStrings, "argumentNotShown" | "argumentsNotShown">,
    Omit<NoticeStrings, "noticeUnsent"> {
  readonly loading: string;
  /** The widget could not be fetched or drawn. */
  readonly failed: string;
  /** The same after no answer, a `502`, `503` or `504`, while the element still tries by itself. */
  readonly retrying: string;
  /** A `401` to the fetch. */
  readonly signInExpired: string;
  /** A `403` to the fetch or a refresh. */
  readonly forbidden: string;
  /** A `404` to the fetch or a refresh. */
  readonly notFound: string;
  readonly retry: string;
  readonly refresh: string;
  /** Said once a viewer asked for a refresh, then when it is done. */
  readonly refreshing: string;
  readonly refreshed: string;
  /**
   * In this and the next two `{time}` is when the data shown was read, or {@link readBefore}
   * where none of it was read here. A text without it says no time.
   */
  readonly refreshFailed: string;
  /** The same after no answer, a `502`, `503` or `504`, while the element still tries by itself. */
  readonly refreshRetrying: string;
  /** A `401` to a refresh, which keeps the data on the card. */
  readonly refreshSignInExpired: string;
  /** What `{time}` is in those three where no time is known, and on paper, which has its own line. */
  readonly readBefore: string;
  /** Asked inside the server's floor: the refresh is sent in `{seconds}`, when the floor lets it. */
  readonly refreshSoon: string;
  /** The button the `chat-about` attribute puts on a card. */
  readonly chatAbout: string;
  /** The toggle's name, pressed while the widget is pinned. */
  readonly pin: string;
  readonly pinFailed: string;
  /** The button that prints a widget. */
  readonly print: string;
  /** The list's button that prints all its cards as one report. */
  readonly printAll: string;
  /** Under either button while a print waits for cards and images that are on their way. */
  readonly printPreparing: string;
  /** The heading of that report, and with the day the name its file is given. */
  readonly report: string;
  /** The same for a list of the pinned widgets. */
  readonly reportPinned: string;
  /** Under a widget of a report that was not loaded, or its data not read, in time. */
  readonly notReady: string;
  /** The button that exports a widget's data, on a card with some to export. */
  readonly export: string;
  /** Over the choice of a format, `{title}`, and the label of the choice between several tables or charts. */
  readonly exportPrompt: string;
  readonly exportWhich: string;
  /** Before {@link withheld} or {@link unread}, and what a file is then called, `{title}`. */
  readonly exportIncomplete: string;
  readonly exportIncompleteName: string;
  /** The formats the element writes itself. */
  readonly exportCsv: string;
  readonly exportTsv: string;
  readonly exportCancel: string;
  readonly exporting: string;
  /** The exporter ended well; whether the browser kept the file is not known here. */
  readonly exported: string;
  readonly exportFailed: string;
  /** On paper, under a live widget's title: `{time}` is when its data was read. */
  readonly readAt: string;
  /** The same where its data was not read here: `{time}` is when it was printed. */
  readonly printedAt: string;
  /** A snapshot's line; `{time}` is when its data was saved. */
  readonly savedAt: string;
  /** The same, with `{name}`, the person who saved it. */
  readonly savedBy: string;
  /** The notice for data the viewer may not read. */
  readonly withheld: string;
  /** The notice for data whose source is gone or whose read failed. */
  readonly unread: string;
  /** The frozen paths of a live widget, in `{names}`. */
  readonly frozen: string;
  /** The same when there are too many for a line: the list's summary, `{count}` of them. */
  readonly frozenMany: string;
  /** What the path that is the whole of the data is called. */
  readonly frozenAll: string;
  readonly acting: string;
  readonly actionOk: string;
  readonly actionRefused: string;
  readonly actionUnavailable: string;
  readonly actionFailed: string;
  /** A write whose answer was lost, so the server may have run it. */
  readonly actionUnanswered: string;
  /** A write never asked about: its call holds an integer JavaScript would show as another one. */
  readonly consentInexact: string;
  /** The question before an action that writes, where the server asks none. */
  readonly consentPrompt: string;
  /** The line naming the tool that would run, `{tool}`. */
  readonly consentTool: string;
  readonly consentAgree: string;
  readonly consentDecline: string;
  /** `<ag-ui-widgets>` alone reads these: its list is on its way, failed, or was a `403`. */
  readonly listLoading: string;
  readonly listFailed: string;
  /** The same after no answer, a `502`, `503` or `504`, while the list still tries by itself. */
  readonly listRetrying: string;
  /** A `401` to the list. */
  readonly listSignInExpired: string;
  readonly listForbidden: string;
  /** Its list has no widget, with the `pinned` attribute and without it. */
  readonly noPinnedWidgets: string;
  readonly noWidgets: string;
  /** Said when the viewer unpins a widget of the pinned list, `{title}`. */
  readonly unpinned: string;
  /** The button on each card of the list, and the one that answers its question with yes. */
  readonly delete: string;
  /** The question before a delete, `{title}`, and what it adds for a shared widget. */
  readonly deletePrompt: string;
  readonly deleteShared: string;
  readonly deleteCancel: string;
  readonly deleting: string;
  /** A `403` to the delete, then any other failure. */
  readonly deleteForbidden: string;
  readonly deleteFailed: string;
  /** Said when a deleted widget leaves the list, `{title}`. */
  readonly deleted: string;
  /** The button on a card the viewer may share, and the one that answers its question with yes. */
  readonly share: string;
  /** The question before it, `{title}`: who will see the widget, and what reaches them as written. */
  readonly sharePrompt: string;
  readonly shareWho: string;
  readonly shareCheck: string;
  /** What it adds for a snapshot, which holds its saver's data. */
  readonly shareSnapshot: string;
  /** The same on a shared widget the viewer may take back. */
  readonly unshare: string;
  readonly unsharePrompt: string;
  readonly unshareWho: string;
  readonly shareCancel: string;
  readonly sharing: string;
  readonly unsharing: string;
  /** Why a widget with data that was fixed when it was saved is not shared: on its card, and as the answer. */
  readonly shareFrozenPath: string;
  /** Beside the title of a widget that others see too. */
  readonly sharedMark: string;
  /** Under the title of a widget that someone made for others to use: `{name}` manages it. */
  readonly managedBy: string;
  /** A `403` to either, then any other failure; a `400` for another reason says the server's own message. */
  readonly shareForbidden: string;
  readonly unshareForbidden: string;
  readonly shareFailed: string;
  readonly unshareFailed: string;
  /** Said once the server kept it, `{title}`. */
  readonly shared: string;
  readonly unshared: string;
  /** Said when the server has no such widget any more and its card leaves the list, `{title}`. */
  readonly shareGone: string;
}

/** A host's replacements, merged over the English defaults. */
export type WidgetStringsInput = Partial<WidgetStrings>;

/** `detail` of {@link WIDGET_LOADED_EVENT}. */
export interface WidgetLoadedDetail {
  readonly id: string;
  readonly mode: "live" | "snapshot";
  readonly pinned: boolean;
}

/** `detail` of {@link WIDGET_REFRESHED_EVENT}: how many paths ended each way, never which or what. */
export interface WidgetRefreshedDetail {
  readonly id: string;
  readonly ok: number;
  /** Paths this viewer may not read. */
  readonly refused: number;
  /** Paths that are unavailable or failed. */
  readonly unread: number;
}

/** `detail` of {@link WIDGET_ACTED_EVENT}. */
export interface WidgetActedDetail {
  readonly id: string;
  /** The A2UI action's name. */
  readonly name: string;
  readonly status: "ok" | "refused" | "unavailable" | "failed";
}

/** `detail` of {@link WIDGET_PINNED_EVENT}. */
export interface WidgetPinnedDetail {
  readonly id: string;
  readonly pinned: boolean;
}

/** `detail` of {@link WIDGET_DELETED_EVENT}. */
export interface WidgetDeletedDetail {
  readonly id: string;
}

/** `detail` of {@link WIDGET_SHARED_EVENT}. */
export interface WidgetSharedDetail {
  readonly id: string;
  /** Whether others see it now; false once it was taken back. */
  readonly shared: boolean;
}

/** A widget of the list, as a page is told of it. */
export interface ListedWidget {
  readonly id: string;
  readonly title: string;
  /** Whether others see it too, so that deleting it takes it from them. */
  readonly shared: boolean;
  /** Who manages it; absent for an ordinary widget. */
  readonly managed?: Managed;
}

/** `detail` of {@link WIDGETS_LOADED_EVENT}: how many widgets the list holds, and which, in its order. */
export interface WidgetsLoadedDetail {
  readonly count: number;
  readonly widgets: readonly ListedWidget[];
}

/** `detail` of {@link WIDGET_ERROR_EVENT}. */
export interface WidgetErrorDetail {
  readonly id: string;
  readonly during: "load" | "refresh" | "action" | "pin" | "delete" | "share";
  /** The HTTP status, a `200` whose body is no such answer included; `null` when none came. */
  readonly status: number | null;
}

/** What a person exports: the table or chart they chose, and the widget it is from. */
export interface WidgetExport {
  /** The widget's id and title. */
  readonly id: string;
  readonly title: string;
  /** The one they chose: its columns and its rows, which hold those columns alone, as the page has them. */
  readonly data: OfferedData;
  /** When the data was read, or a snapshot's was saved; `null` when none of it was read on this page. */
  readonly readAt: Date | null;
  /** Whether the viewer may not read some of the widget's data, so that some may be missing here. */
  readonly withheld: boolean;
  /** Whether some of the widget's data could not be read, so that some may be missing here. */
  readonly unread: boolean;
}

/** A format a host writes, offered beside the ones the element does. */
export interface WidgetExporter {
  /** `csv` and `tsv` are the element's own: an exporter of that id takes the place of it. */
  readonly id: string;
  /** What its button says. */
  readonly label: string;
  /**
   * Called when the button is pressed. The card says that it failed when it throws or
   * its promise rejects, and says nothing when that is with an `AbortError`: the person
   * changed their mind.
   */
  readonly handler: (exported: WidgetExport) => void | Promise<void>;
}

/** One data path's outcome, as a refresh answers it. */
export interface PathOutcome {
  readonly path: string;
  readonly status: "ok" | "refused" | "unavailable" | "failed" | "client";
  /** Present exactly when `status` is `ok`. */
  readonly value?: unknown;
}

/** A call the browser makes for a path whose data it holds. */
export interface ClientCall {
  readonly id: string;
  readonly tool: string;
  readonly args: Record<string, unknown>;
}

/**
 * One widget, or the heading of several, as a print takes it. Each function is asked
 * again as it is laid out, since a widget may load, change or go meanwhile. One with no
 * surface and no line is left out.
 */
export interface Printable {
  /** The element on the page, whose tokens, font and direction the paper takes. */
  readonly element: HTMLElement;
  /** What is on its way to it, to be waited for a little; `null` when nothing is. */
  readonly pending: () => Promise<unknown> | null;
  /** What is moved onto the paper, and back; `null` where there is only something to say. */
  readonly surface: () => HTMLElement | null;
  /** What is written above it, made anew each time. */
  readonly lines: () => readonly Node[];
  /** Aborted once the widget drops what it shows; `null` for a heading, which is not printed by itself. */
  readonly signal: () => AbortSignal | null;
}

/** What the server asks the viewer to agree to. */
export interface WidgetConsent {
  readonly token: string;
  readonly tool: string;
  readonly arguments: Readonly<Record<string, unknown>>;
  readonly prompt: string | null;
}

/** One widget of the list, as far as a list element needs it. */
export interface WidgetRow extends ListedWidget {
  /** Whether it holds its saver's data, which everyone it is shared with sees. */
  readonly snapshot: boolean;
  /** The scopes this viewer may move it to; none from a server that does not say. */
  readonly scopes: readonly unknown[];
  /** Whether this viewer may delete it; true from a server that does not say. */
  readonly deletable: boolean;
  /** The one thing that keeps this viewer from sharing it, as the server names it, or null. */
  readonly shareRefused: string | null;
}

/** Who sees a widget: the person who saved it, or everyone the server shows shared ones to. */
export type WidgetScope = "personal" | "shared";

/** The texts of a question a card of the list asks. */
export interface CardQuestionText {
  /** On the button in the header, and on the one that agrees. */
  readonly button: string;
  readonly cancel: string;
  readonly prompt: string;
  /** The lines under the prompt, in their order. */
  readonly lines: readonly string[];
}

/** A fetched widget, its body read. */
export interface WidgetDetail {
  readonly title: string;
  readonly shared: boolean;
  readonly live: boolean;
  readonly savedAt: string | null;
  readonly savedBy: string | null;
  readonly pinned: boolean;
  readonly operations: readonly unknown[];
  readonly bound: readonly string[];
  readonly frozen: readonly string[];
  /** The actions the widget binds to nothing. */
  readonly unbound: readonly string[];
  readonly minRefreshSeconds: number;
  /** Goes up when the widget is saved again; `null` from a server that does not say. */
  readonly version: number | null;
  /** Who manages it, or `null` for an ordinary widget. */
  readonly managed: Managed | null;
}

/** One leg's answer, read. */
export interface WidgetRefresh {
  readonly outcomes: readonly PathOutcome[];
  readonly calls: readonly ClientCall[];
  /** The version of the widget the values were read for, as {@link WidgetDetail.version}. */
  readonly version: number | null;
}

/** What became of an action, read. */
export type WidgetActed =
  | { readonly status: "consent"; readonly consent: WidgetConsent }
  /** A consent whose call cannot be shown as it is, so it is not asked for. */
  | { readonly status: "inexact" }
  | { readonly status: WidgetActedDetail["status"]; readonly operations: readonly unknown[] };

/**
 * What a request came to: the body it was for, or why there is none. `status`
 * is the HTTP status, `null` when no answer came.
 */
export type WidgetAnswer<T> =
  | { readonly body: T }
  | {
      readonly body: null;
      readonly status: number | null;
      /** A `429`'s wait in seconds, when it named one the page may read. */
      readonly retryAfter: number | null;
      /** What a `400` says in the server's own words, if it says anything. */
      readonly refusal?: string;
      /** The word a `400` gives for why, if it gives one. */
      readonly reason?: string;
    };
