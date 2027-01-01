import type { AgUiChat } from "../core/ag_ui_chat.js";
import type { ThreadMeta } from "../core/conversation_store.js";

/** A row as `<ag-ui-threads>` lists it: the chat store's {@link ThreadMeta}. */
export type ThreadRow = ThreadMeta;

/**
 * The part of `<ag-ui-chat>` the list drives: its public thread API and the
 * store it lists from. Typed from the element itself so the two cannot drift;
 * `renameThread` and `formatRelativeTime` are optional, so a host's own object
 * with the first four still fits.
 */
export type ThreadsChat = HTMLElement &
  Pick<AgUiChat, "threadId" | "conversationStore" | "switchThread" | "deleteThread"> &
  Partial<Pick<AgUiChat, "renameThread" | "formatRelativeTime">>;

/**
 * A host's own content for a row: the node goes inside the row's select
 * button in place of the title, marks and detail, so it should hold no
 * controls of its own. `null` draws the built-in row.
 */
export type ThreadsRowRenderer = (row: ThreadRow) => Node | null;

/** How the list is drawn: rows down a rail, or a strip of pills for a bar; both delete. */
export type ThreadsVariant = "list" | "pills";

/** `detail` shape of the {@link THREADS_SELECT_EVENT} CustomEvent. */
export interface ThreadsSelectDetail {
  /** The conversation picked. */
  readonly threadId: string;
}

/** Every piece of text the list draws; set `strings` to translate it. */
export interface ThreadsStrings {
  /** The list's accessible name. */
  readonly label: string;
  /** A row whose thread has no title yet. */
  readonly untitled: string;
  /** The list mode's text when there is nothing to list. */
  readonly empty: string;
  /** The line while the list is on its way, once that takes a moment. */
  readonly loading: string;
  /** Said when the list could not be read and no row is known. Over `tryAgain`. */
  readonly unavailable: string;
  /** The same over the rows that are still known. */
  readonly outdated: string;
  /** The button under either, which reads the list again. */
  readonly tryAgain: string;
  /** The delete button's accessible name; `{title}` is the row's title. */
  readonly delete: string;
  /** The inline confirm's question. */
  readonly deleteConfirm: string;
  /** The inline confirm's yes. */
  readonly deleteYes: string;
  /** The inline confirm's no. */
  readonly deleteNo: string;
  /** The mark on a row whose run works now. */
  readonly running: string;
  /** The mark on a row whose run waits on a person. */
  readonly waiting: string;
  /** The mark on a row whose last run failed. */
  readonly failed: string;
  /** The mark on a row that changed since it was read. */
  readonly unread: string;
  /** The mark on the row picked, while its conversation loads. */
  readonly opening: string;
  /** The rename button's accessible name (under `data-rename`); `{title}` is the row's title. */
  readonly rename: string;
  /** The inline rename field's accessible name. */
  readonly renameInput: string;
  /** Said at a row whose rename was not made, when the server gave no reason. */
  readonly renameFailed: string;
  /** The same with the server's reason, `{reason}`. */
  readonly renameRefused: string;
  /** Said at a row whose delete was not made, when the server gave no reason. */
  readonly deleteFailed: string;
  /** The same with the server's reason, `{reason}`. */
  readonly deleteRefused: string;
  /** A row's time under `data-row-detail`, under a minute ago. */
  readonly justNow: string;
  /** A row's time in minutes; `{n}` is the count. */
  readonly minutesAgo: string;
  /** A row's time in hours; `{n}` is the count. */
  readonly hoursAgo: string;
  /** A row's time in days; `{n}` is the count. */
  readonly daysAgo: string;
  /** A row's time in weeks; `{n}` is the count. */
  readonly weeksAgo: string;
}

/** The mark a row carries, by precedence: what needs the user before what is merely new. */
export type ThreadsMark = "waiting" | "failed" | "running" | "unread";

/** What the `strings` setter takes: any of {@link ThreadsStrings}. */
export type ThreadsStringsInput = Partial<ThreadsStrings>;
