// The package's single home for enums and constant-like values.

/** The root every sessionStorage and localStorage key this package writes starts with. */
export const STORAGE_ROOT = "agents-web-components";

/** The Custom Element tag name registered by {@link defineChat}. */
export const ELEMENT_TAG = "ag-ui-chat";

/**
 * User submitted a message. `detail` is {@link SubmitDetail}.
 *
 * Fires for every turn the user sends: with Send, through `sendMessage`, and
 * as the next turn of a run resumed or forked from the checkpoint panel. A
 * listener runs while that turn is already the one in flight, so a
 * `sendMessage` from it is refused rather than starting a second run.
 */
export const SUBMIT_EVENT = "ag-ui-submit";

/**
 * Collapsed state changed, via the built-in toggle or `setCollapsed`; and,
 * under `collapse-to="none"`, once at connect with the state it mounted in.
 * `detail` is {@link ToggleDetail}.
 */
export const TOGGLE_EVENT = "ag-ui-toggle";

/**
 * Maximized state changed, via the built-in header control, the `maximized`
 * property or attribute, or on leaving it for a collapse, a placement without
 * the control, or a viewport at or below the phone cut
 * (`data-small-viewport-breakpoint`, 600px by default). `detail` is {@link MaximizeDetail}.
 */
export const MAXIMIZE_EVENT = "ag-ui-maximize";

/**
 * The bottom sheet (`data-small-viewport="sheet"`) came to rest at a detent: on
 * every open, at the first detent, and on each rest at another one; never
 * mid-drag or on close. `detail` is {@link SheetDetentDetail}.
 */
export const SHEET_DETENT_EVENT = "ag-ui-sheet-detent";

/**
 * The bottom bar's height changed (`collapse-to="bar"`): the host pads its
 * page by it. `detail` is {@link BarHeightDetail}; 0 when no bar is drawn.
 */
export const BAR_HEIGHT_EVENT = "ag-ui-bar-height";

/**
 * The width a docked panel covers at rest changed (`placement="sidebar"` or
 * `"side"`): the host pushes its page by it. `detail` is {@link DockWidthDetail};
 * 0 when the panel covers none of the page.
 */
export const DOCK_WIDTH_EVENT = "ag-ui-dock-width";

/**
 * The count of answers that arrived while collapsed changed. `detail` is
 * {@link UnreadDetail}. The built-in launcher badge renders exactly this; a
 * host driving its own chrome sets `data-unread-badge="false"` and listens.
 */
export const UNREAD_EVENT = "ag-ui-unread";

/**
 * The `theme` attribute changed. `detail` is `{ scheme }`, the scheme the panel
 * is drawn in now (`chat.colorScheme`): `"light"` or `"dark"`.
 */
export const THEME_EVENT = "ag-ui-theme";

/**
 * The welcome that `data-welcome` turns on is on view in a conversation that was opened empty: once
 * for each, and again when the page then changes `data-newcomer`. `detail` is {@link WelcomeDetail},
 * which `chat.welcomeShown` holds for a page that listens later.
 */
export const WELCOME_EVENT = "ag-ui-welcome";

/**
 * How this works was asked for, from the More menu or the welcome. Cancelable: cancelled, the chat
 * opens nothing, and the page shows help of its own. `detail` is `null`.
 */
export const HOW_IT_WORKS_EVENT = "ag-ui-how-it-works";

/**
 * AG-UI shared state changed — a streamed `STATE_SNAPSHOT` / `STATE_DELTA`, or
 * a host assignment to `sharedState`. `detail` is {@link StateDetail}.
 *
 * The protocol's own state channel, distinct from `registerPageState`, which
 * exposes host state to the agent as ordinary tools.
 */
export const STATE_EVENT = "ag-ui-state";

/**
 * The attachment tray changed — a file queued, an upload finishing or failing,
 * a chip removed, the tray cleared after a send. `detail` is
 * {@link AttachmentsDetail}, carrying the refs that finished uploading and how
 * many are still in flight. A host driving its own composer uses this to know
 * whether a send would leave files behind.
 */
export const ATTACHMENT_EVENT = "ag-ui-attachments";

/**
 * An interaction's first run has started, on the server's word. `detail` is
 * {@link RunStartedDetail}. Fires once per interaction, as {@link RUN_FINISHED_EVENT}
 * does, before anything of the answer is drawn. Each is followed by exactly one
 * finish with the same `threadId` and `runId`.
 */
export const RUN_STARTED_EVENT = "ag-ui-run-started";

/**
 * An interaction has finished, whatever ended it. `detail` is
 * {@link RunFinishedDetail}, listing the tools that ran and which side ran them.
 *
 * For hosts that render data the agent can change. A server-side tool writes
 * without the page's knowledge — nothing else the element dispatches implies
 * "something may have moved underneath you", so a page showing that data has no
 * reason to refetch and quietly goes stale. Shared state
 * ({@link STATE_EVENT}) is the richer channel, but it needs the agent to emit
 * state; this needs nothing of the agent at all.
 *
 * Fires once per interaction rather than once per tool round, on completion,
 * error and cancellation alike, since a partial write is still a write. A chat
 * that follows its server's runs fires it too for one it only found over, once drawn.
 */
export const RUN_FINISHED_EVENT = "ag-ui-run-finished";

/**
 * Calls ran that no {@link RUN_FINISHED_EVENT} lists, such as one approved in another
 * tab, or that one listed before they had run. `detail` is {@link MissedCallsDetail}: a host refetches on it as on a run's end.
 */
export const MISSED_CALLS_EVENT = "ag-ui-missed-calls";

/**
 * The conversation on screen changed: a new chat, a thread switched to, the
 * active thread deleted, the stored thread restored, or a `user-key` change
 * handing the element to another principal. `detail` is {@link ThreadDetail}.
 *
 * Fires once per change, after the transcript has been replaced, so a listener
 * reads the conversation it is told about. A host listing conversations in its
 * own chrome marks the active one from here rather than watching attributes.
 */
export const THREAD_EVENT = "ag-ui-thread";

/**
 * The title of the thread on screen changed: its first send, a rename, a
 * switch, a new chat or a delete, or a title the conversation list brought in.
 * `detail` is {@link ThreadTitleDetail}. `title-text="auto"` draws it in the
 * header without a listener; a host drawing its own chrome listens.
 */
export const THREAD_TITLE_EVENT = "ag-ui-thread-title";

/**
 * The agent sent an AG-UI `CUSTOM` event. `detail` is {@link CustomAgentDetail}.
 *
 * `CUSTOM` is one of exactly two carriers whose payload name the protocol leaves
 * an open string, and it is the **imperative** one: something for the host page
 * to *do*, with no place in the transcript. Its sibling `ACTIVITY_SNAPSHOT`
 * carries transcript **content**, which is why that one is materialised into a
 * message, persisted, and replayed on restore while this one is not.
 *
 * That asymmetry is the rule for choosing between them. Content has a place in
 * the conversation and should replay; an imperative has no place and no meaning
 * once acted on, so replaying it on a thread load would be a bug. Anything that
 * must survive a reload belongs on the other carrier.
 *
 * The element takes no view of what a name means -- it forwards every one. A
 * host that does not recognise a name ignores the event, which is the graceful
 * outcome the open field exists for.
 */
export const CUSTOM_AGENT_EVENT = "ag-ui-custom";

/**
 * The agent named resources its write has moved. `detail` is
 * {@link InvalidateDetail}.
 *
 * A convention on top of {@link CUSTOM_AGENT_EVENT}, not a second channel: the
 * wire carries an ordinary AG-UI `CUSTOM` event whose `name` is
 * {@link INVALIDATE_CUSTOM_NAME}, and this is that one name routed to its own
 * DOM event so a host does not have to string-match. Every other name still
 * arrives as `ag-ui-custom`.
 *
 * Fires **as each announcement arrives**, during the run, which is what makes a
 * long multi-step run feel live: the list refreshes as the third of eight writes
 * lands rather than when everything finishes. {@link RUN_FINISHED_EVENT} carries
 * the same keys again at the end, de-duplicated, for a host that would rather
 * refetch once.
 */
export const INVALIDATE_EVENT = "ag-ui-invalidate";

/**
 * Fired when the user rates an assistant message from its action row.
 *
 * `detail` is a {@link FeedbackDetail}: which message was rated -- its AG-UI
 * `messageId` and the `threadId` it belongs to, plus the `runId` that streamed
 * it when it arrived live (absent on a restored message, which carries no run
 * id) -- with its text and the rating. A host stores the rating against
 * `messageId`, not `content`: two answers can read the same. A restored
 * message is named by the id its store returns, so with a server-backed store
 * the id holds across a reload only where the server persists the ids it
 * streamed; the built-in browser store keeps them as they streamed.
 *
 * **Nothing is stored** -- a rating belongs to whatever the host already uses
 * to hold product signals, and a write-only table inside a chat widget is a
 * schema nobody reads.
 */
export const FEEDBACK_EVENT = "ag-ui-feedback";

/**
 * Fired when the user presses one of the host's own buttons in an answer's
 * action row, the ones `messageActions` returned for it.
 *
 * `detail` is a {@link MessageActionDetail}: the action's `id`, the answer's
 * `messageId`, its `threadId` and its text. Bubbles and is composed, like
 * {@link FEEDBACK_EVENT}; the component does nothing else with the press.
 */
export const MESSAGE_ACTION_EVENT = "ag-ui-message-action";

/**
 * Fired when the user clicks a link in an answer (an `<ag-ui-chat>` answer's
 * bubble, or an `<ag-ui-answer>` body), in a surface in the chat or in an
 * `<ag-ui-widget>`, and before a surface's `openUrl` opens its URL. Bubbles, is
 * composed and is cancelable.
 *
 * `detail` is a {@link LinkDetail}: the link's resolved `href` and the answer's
 * `messageId`, `null` in a surface or a widget. Calling `preventDefault()` keeps
 * the browser from following the link, so a host can route its own pages in
 * place; without that the link opens in a new tab as it always did. A click on a
 * link with a modifier key held, or with any button but the main one, fires
 * nothing and is the browser's.
 */
export const LINK_EVENT = "ag-ui-link";

/**
 * The `activity_type` carrying server-pushed follow-up prompts.
 *
 * A WC contract name, as django-ag-ui's `SUGGESTIONS_ACTIVITY_TYPE` implements it. A convention inside the
 * protocol's open `activity_type` field, not an extension of it -- so a client
 * that has never heard of it ignores the event, and this one is not privileged.
 */
export const SUGGESTIONS_ACTIVITY_TYPE = "suggestions";

/**
 * The AG-UI `CUSTOM` event `name` that carries an invalidation.
 *
 * Matched exactly. Namespaced so it cannot collide with a host's own custom
 * events, which share the field.
 */
export const INVALIDATE_CUSTOM_NAME = "ag_ui.invalidate";

/**
 * The AG-UI `CUSTOM` event `name` a run sends when it saved a stored skill.
 *
 * A WC contract name that django-ag-ui implements (`SKILLS_CHANGED_EVENT_NAME`); its value is
 * `{ name }`, never a body. The element refetches its skill catalog (and the
 * skill editor's list, when open) on it, and still forwards it to the page as
 * {@link CUSTOM_AGENT_EVENT}, as it did before it knew the name.
 */
export const SKILLS_CHANGED_CUSTOM_NAME = "ag_ui.skills_changed";

/**
 * The AG-UI `CUSTOM` event `name` carrying one step a delegated sub-agent took.
 *
 * Matched exactly, and namespaced the way {@link INVALIDATE_CUSTOM_NAME} is, so
 * it cannot collide with a host's own custom events on the same open field.
 *
 * Routed to the delegating tool card rather than dispatched to the page: the
 * payload keys on the **parent's own `delegate_task` call id**, so what it
 * describes is already on screen and the progress belongs beside it. Every other
 * name still reaches the host as {@link CUSTOM_AGENT_EVENT}.
 *
 * **This carries the steps only.** The delegation's own lifetime arrives on the
 * protocol's `SUBAGENT_STARTED` / `SUBAGENT_FINISHED` / `SUBAGENT_ERROR` events,
 * which name the same card through their `parentToolCallId`. The two are joined
 * by that id, which is why the panel is keyed on it rather than on the
 * `subagentRunId` the protocol's events carry.
 *
 * Deliberately on the imperative carrier and not on an activity, which means it
 * is **never persisted and never replayed**. That is the right half of the
 * split: a delegation that was live an hour ago is not live now, and replaying
 * its progress on a thread restore would be a lie about a run that is over. On a
 * reload mid-run the nested detail is gone and the tool card remains. The three
 * lifecycle events share that property -- `@ag-ui/client` dispatches them to
 * subscribers without writing them into `agent.messages` -- which is what made
 * them safe to adopt while the steps stayed here.
 */
export const SUBAGENT_CUSTOM_NAME = "ag_ui.subagent";

/**
 * The phases one delegation moves through, as the panel draws them.
 *
 * Exactly one `STARTED` opens a delegation and exactly one `FINISHED`,
 * `FAILED`, `CANCELLED` or `UNFINISHED` closes it; the two tool phases repeat in
 * between, once per call the child makes and once per result it gets back.
 *
 * Under the server's task control the six task phases (`BACKGROUNDED` through
 * `RETRIED`) arrive between them too, on the same `CUSTOM` carrier with `tool:
 * null` and a `task` record. They report that something happened, never what was
 * said: the steering message, the question and the answer stay on the server.
 * `CANCELLED` and `UNFINISHED` are the element's names for a `SUBAGENT_ERROR`
 * whose `code` is `cancelled` (the parent stopped the task) or `unfinished` (the
 * run ended while the task was still open); neither is a failure of the child.
 *
 * **These are this element's visual states, and they no longer come off one
 * wire.** The two tool phases and the six task phases are spelled by the
 * server, on the {@link SUBAGENT_CUSTOM_NAME} payload's `phase` field. The other
 * five are this element's own names for the protocol's `SUBAGENT_STARTED` /
 * `SUBAGENT_FINISHED` / `SUBAGENT_ERROR` events, which carry no phase field of
 * their own because the event type (and an error's `code`) *is* the phase. Keeping one vocabulary is what lets the panel stay
 * a single state machine with one `data-phase` attribute for a script or a test to read.
 *
 * `FAILED` carries **no exception text** from us — the protocol's error event
 * has a required `message`, and the server sends only the sub-agent's name in
 * it, on the same reasoning that redacts a `RUN_ERROR`, since an exception's
 * words are written for an operator. The detail rides the ordinary
 * `TOOL_CALL_RESULT` for that delegation, on the card the progress is already
 * attached to.
 */
export const SUBAGENT_PHASE = {
  STARTED: "started",
  TOOL_CALL: "tool_call",
  TOOL_RESULT: "tool_result",
  FINISHED: "finished",
  FAILED: "failed",
  BACKGROUNDED: "backgrounded",
  STEERED: "steered",
  QUESTION: "question",
  ANSWERED: "answered",
  CANCEL_REQUESTED: "cancel_requested",
  RETRIED: "retried",
  CANCELLED: "cancelled",
  UNFINISHED: "unfinished",
} as const;

/**
 * The `SUBAGENT_ERROR` codes that close a delegation without the child failing,
 * mapped to the phase the panel draws for each. Any other code, or none, is
 * {@link SUBAGENT_PHASE}`.FAILED`. A map rather than an object, so a code that
 * names an `Object.prototype` key reads as unknown. Built in a pure call, so that a
 * bundle which never reads it drops it: esbuild keeps a bare `new Map([...])`.
 */
export const SUBAGENT_ERROR_CODE_PHASE: ReadonlyMap<string, "cancelled" | "unfinished"> =
  /* @__PURE__ */ (() =>
    new Map([
      ["cancelled", SUBAGENT_PHASE.CANCELLED],
      ["unfinished", SUBAGENT_PHASE.UNFINISHED],
    ]))();

/** Roles a chat message can take. */
export const MESSAGE_ROLE = {
  USER: "user",
  ASSISTANT: "assistant",
} as const;

/**
 * Schema-root key marking a tool destructive: the element gates its execution
 * behind the confirmation card unless `autoConfirm` is set. All four `x-*` keys
 * below are WC contract keys that django-ag-ui implements.
 */
export const X_DESTRUCTIVE_KEY = "x-destructive";

/**
 * Schema-root key holding a confirmation prompt (e.g. `"Activate this
 * project?"`), shown instead of the generic `Run "<tool>"?`.
 */
export const X_CONFIRM_KEY = "x-confirm";

/**
 * Schema-root key holding a short label for a tool (e.g. `"Query orders"` for
 * `query_model`), shown on the card instead of the raw tool name.
 */
export const X_SUMMARY_KEY = "x-summary";

/**
 * Schema-root key holding a label with `{name}` placeholders (e.g.
 * `"Search orders for {query}"`), filled from the call's top-level arguments.
 * A placeholder the arguments cannot fill shows the static label instead.
 */
export const X_SUMMARY_TEMPLATE_KEY = "x-summary-template";

/**
 * Schema-root key marking a tool as navigating — its handler triggers a full
 * page reload. The element checkpoints the call before the reload and resumes
 * the run loop once the next page mounts.
 */
export const X_NAVIGATES_KEY = "x-navigates";

/**
 * The built-in tool that re-reads the current page, registered only when a
 * page-map provider is set. Named here because the stale-page guard must exempt
 * it: refusing the one call that would refresh the agent's view deadlocks.
 */
export const READ_PAGE_TOOL = "read_page";

/** The description of the context entry carrying the page map. */
export const PAGE_MAP_CONTEXT = "page_map";

/**
 * The attribute {@link pageMapFrom} stamps on each element it lists. An entry's
 * handle is the selector for it, so the default resolvePageTarget finds it.
 */
export const PAGE_MAP_HANDLE_ATTRIBUTE = "data-agent-handle";

/** Marks an element whose subtree the page-map walker never reads. */
export const PAGE_MAP_IGNORE_ATTRIBUTE = "data-agent-ignore";

/** Every element tag of this package starts so; the walker skips their subtrees. */
export const ELEMENT_TAG_PREFIX = "ag-ui-";

/** How many entries of each kind the page-map walker lists before it counts the rest. */
export const PAGE_MAP_LIMITS = {
  headings: 30,
  landmarks: 20,
  tabs: 30,
  fields: 50,
  buttons: 50,
  links: 50,
  tables: 10,
  dialogs: 5,
  alerts: 5,
} as const;

/** The longest name or text, in characters, the page-map walker keeps. */
export const PAGE_MAP_TEXT_LIMIT = 80;

/** The longest alert text the walker keeps: a refusal clipped at a name's length loses its reason. */
export const PAGE_MAP_ALERT_TEXT_LIMIT = 200;

/** The most column headers the page-map walker lists for one table. */
export const PAGE_MAP_TABLE_HEADER_LIMIT = 20;

/**
 * The description of the context entry carrying the place the chip shows. Its
 * value is the place as JSON: the label, and the detail and href when set.
 */
export const PLACE_CONTEXT = "place";

/**
 * The description of the context entry naming the saved widget the conversation
 * is about. Its value is JSON, `{id, title, include}`, never the widget's data.
 */
export const WIDGET_CONTEXT = "widget";

/**
 * The description of the context entry carrying what the ready-made message says. The model reads
 * it, and django-ag-ui cuts a description at 120 characters.
 */
export const WELCOME_CONTEXT =
  "Ready-made text shown above this chat, written by the site and not by you. The user may be answering it.";

/** What of a widget a reference can include, in the order the chip offers them. */
export const WIDGET_INCLUDES = ["both", "widget", "data"] as const;

/**
 * Default upper bound on frontend tool-call → re-run rounds within one send.
 * Overridable via `data-max-tool-rounds`, or `AgUiClientConfig.maxToolRounds`
 * for a host driving the client directly. A send that uses them all ends with the
 * `"round-limit"` outcome and an offer to go on.
 */
export const MAX_TOOL_ROUNDS = 10;

/**
 * The actions a finished assistant message's row can carry, and the tokens
 * `data-message-actions` selects them by.
 *
 * All three are on when the attribute is absent. Naming them individually
 * rather than shipping one on/off switch is what the three differ over: feedback
 * is only useful to a host listening for {@link FEEDBACK_EVENT}, retry re-runs
 * the agent and a constrained surface may not permit that, and copy is the one
 * nobody objects to. A single switch would make dropping either of the first two
 * cost the third, and a host that only wanted one gone would rebuild the row
 * from `attachMessageActions` -- reimplementing the part names, the accessible
 * grouping and the retry hand-off to lose two buttons.
 */
export const MESSAGE_ACTIONS = {
  COPY: "copy",
  RETRY: "retry",
  FEEDBACK: "feedback",
} as const;

/**
 * The controls of the chat's header, by the names `data-hidden-controls` leaves
 * them out by. Each is the control's class after `header-btn--`.
 */
export const HEADER_CONTROLS = [
  "skills",
  "routines",
  "connectors",
  "named-agents",
  "history",
  "checkpoints",
  "new",
  "theme",
  "maximize",
  "collapse",
  "make-routine",
  "how-it-works",
] as const;

/** One of {@link HEADER_CONTROLS}. */
export type HeaderControl = (typeof HEADER_CONTROLS)[number];

/**
 * Lifecycle status of a rendered tool-call card. A card opens as `PENDING`
 * while the call runs, then settles to `DONE`, `ERROR`, `DECLINED` or
 * `INTERRUPTED`.
 *
 * `INTERRUPTED` is a call that never produced a result and that nobody refused:
 * the run was stopped or failed before it finished, or no tool here answered it.
 * Neither of the older terminal states is true of it. `DONE` claimed a success
 * nothing achieved, and `DECLINED` says a person or a guard refused.
 *
 * `DEFERRED` is the one non-terminal state that is not "running": a server-side
 * tool a `ToolGuard` gated never executed, the run finished on an interrupt, and
 * the call is waiting on a person. Without it such a card sat at `PENDING` and
 * read "running…" while the stream was over and the server idle — a status enum
 * missing a state does not omit that state, it renders it as whichever neighbour
 * is closest, and here the closest one claimed the opposite of the truth. A
 * *frontend* tool waiting on its own card (`ask_user`) stays `PENDING`, because
 * the browser really is running it.
 */
export const TOOL_CALL_STATUS = {
  PENDING: "pending",
  DEFERRED: "deferred",
  DONE: "done",
  ERROR: "error",
  DECLINED: "declined",
  INTERRUPTED: "interrupted",
} as const;

/**
 * How a tool call ended, as the server states it under `outcome` in a
 * `TOOL_CALL_RESULT`'s `metadata`.
 *
 * The vocabulary is pydantic-ai's own `ToolReturnPart.outcome`, carried whole
 * rather than re-spelled, so the four repos that pass a refusal along agree on
 * one word for it.
 *
 * **Absent means {@link TOOL_OUTCOME.SUCCESS}, and that is load-bearing.** Every
 * server written before the field existed omits it, so a missing field has to
 * render exactly as a plain result did — which is why this is an optional
 * key in the event's metadata and not a required field. `FAILED` is a call that ran
 * and failed; `DENIED` is one a person or a guard refused, so it never ran at
 * all. The two are worth distinguishing on screen because only the second is
 * something the user did. `INTERRUPTED` is a call that produced no result because
 * the run ended first: pydantic-ai writes it when it repairs a history a
 * cancelled stream left, and the element writes it for the same reason when a
 * run ends with a call still unanswered, so the next request carries a result
 * for every call without claiming anyone refused one.
 *
 * Anything *else* on the wire — a value from a later protocol version — is read
 * as a success rather than rejected.
 * A card is a claim about what happened, and "I do not know this word" is not
 * grounds for claiming failure. `toolStatusFromOutcome` is where that is done.
 */
export const TOOL_OUTCOME = {
  SUCCESS: "success",
  FAILED: "failed",
  DENIED: "denied",
  INTERRUPTED: "interrupted",
} as const;

/**
 * Lifecycle status of a pending-attachment chip in the composer tray. A chip
 * opens as `UPLOADING` (with a progress bar), then settles to `READY` (a durable
 * ref) or `ERROR` (with a retry control).
 */
export const ATTACHMENT_STATUS = {
  UPLOADING: "uploading",
  READY: "ready",
  ERROR: "error",
} as const;

/**
 * Default client-side upload size cap (10 MiB), which django-ag-ui's
 * `ATTACHMENT_MAX_BYTES` also uses. Overridable via `data-attachment-max-bytes`; the
 * server stays authoritative.
 */
export const DEFAULT_ATTACHMENT_MAX_BYTES: number = 10 * 1024 * 1024;

/**
 * How much detail a tool-call card shows. Set via `data-tool-display`; the
 * default is `grouped`.
 *
 * - `grouped` — a run's consecutive calls fold into one quiet row ("Worked
 *   through 5 steps"), with the calls one click down as `full` cards, or as
 *   {@link TOOL_GROUP_DISPLAY} names.
 * - `inline` — one status row (icon + summary), no card chrome, result behind
 *   its own toggle. Reads as a line of the answer rather than a boxed card.
 * - `minimal` — tool name + status pill only. No args, no result body.
 * - `compact` — name + status, args and result behind one "Details" toggle.
 * - `full` — args inline, result behind its own toggle.
 */
export const TOOL_DISPLAY = {
  GROUPED: "grouped",
  INLINE: "inline",
  MINIMAL: "minimal",
  COMPACT: "compact",
  FULL: "full",
} as const;

/**
 * How an opened step group draws its calls. Set via `data-tool-group-display`
 * and read only while `data-tool-display` is `grouped`; an outer card mode
 * flattens the groups into its own cards and this value is ignored there.
 *
 * The same four card modes as {@link TOOL_DISPLAY}, applied to the calls inside
 * the group: `compact` (the default, and what an absent or unknown value reads
 * as), `full` (the opt-out), `minimal` and `inline`. A call waiting on an approval shows
 * its arguments in every one of them.
 */
export const TOOL_GROUP_DISPLAY = {
  INLINE: "inline",
  MINIMAL: "minimal",
  COMPACT: "compact",
  FULL: "full",
} as const;

/** One of the {@link TOOL_GROUP_DISPLAY} values. */
export type ToolGroupDisplayMode = (typeof TOOL_GROUP_DISPLAY)[keyof typeof TOOL_GROUP_DISPLAY];

/**
 * `activityType` of the `ACTIVITY_SNAPSHOT` event a server (django-ag-ui does) emits when a
 * compaction capability trimmed the history. `content` carries
 * `{ removed, before, after }`.
 */
export const COMPACTION_ACTIVITY_TYPE = "compaction";

/**
 * Pydantic-AI's built-in tool for loading a deferred capability, with `{ id }`
 * naming it. Agent skills are deferred capabilities keyed by skill name, so a
 * call to this tool is the only signal that the agent picked a skill.
 *
 * Distinct from the host-provided {@link Skill} catalog, which is a human
 * affordance launched from the slash palette.
 */
export const LOAD_CAPABILITY_TOOL = "load_capability";

/** The server tool whose arguments are an A2UI surface, which a model takes a while to write. */
export const A2UI_RENDER_TOOL = "render_a2ui";

/**
 * The chrome's glyphs, as inline SVG markup.
 *
 * Static author-written markup assigned as a `<slot>`'s fallback content, so it
 * never passes through the sanitiser — nothing here is user or server data, and
 * nothing user-supplied may be interpolated into it. Each icon is a 24x24
 * viewBox carrying the shared `glyph` class, which `STYLES` sizes and paints
 * from `currentColor`; `glyph--solid` fills instead of stroking. A host wanting
 * its own mark projects a matching `slot="icon-…"` child instead of editing
 * these.
 */
export const ICON_SEND = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19.5V5m-6.5 6.5L12 5l6.5 6.5"/></svg>`;

/** The Stop glyph the composer button wears while a run is in flight. */
export const ICON_STOP = `<svg class="glyph glyph--solid" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2.5"/></svg>`;

/** The file-picker glyph (a paperclip). */
export const ICON_ATTACH = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 8.5V15a5 5 0 0 1-10 0V7a3 3 0 0 1 6 0v7.5a1 1 0 0 1-2 0V8.5"/></svg>`;

/** The voice-input glyph (a microphone on its stand). */
export const ICON_VOICE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3z"/><path d="M5 11v1a7 7 0 0 0 14 0v-1"/><path d="M12 19v3"/></svg>`;

/** A pushpin on a widget's Pin toggle: an outline, which the stylesheet fills and stands up while it is pinned. */
export const ICON_PIN = `<svg viewBox="5 0 14 24" aria-hidden="true"><path d="M8 3h8M9.5 3v7L6 14.5h12L14.5 10V3M12 14.5V21"/></svg>`;

/** The mark of the chip naming the saved widget a conversation is about. */
export const ICON_WIDGET = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8.5 16v-3M12 16V8M15.5 16v-5.5"/></svg>`;

/** The place chip's mark when the place brings no icon of its own (a map pin). */
export const ICON_PLACE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>`;

/** The place toggle while the place is sent (an open eye). */
export const ICON_PLACE_SHARED = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>`;

/** The place toggle while the place is withheld (the eye struck through). */
export const ICON_PLACE_WITHHELD = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5c2 0 3.7.7 5.1 1.7M21.5 12s-3.5 6.5-9.5 6.5c-2 0-3.7-.7-5.1-1.7"/><path d="M4 20 20 4"/></svg>`;

/**
 * The theme toggle's two marks, drawn rather than typed.
 *
 * They were the emoji `\u{1F319}` and `\u2600\uFE0F`, which is why this one
 * control never sat right beside the others: an emoji is painted by the
 * platform's own font, at its own weight and colour, and its ink routinely
 * exceeds the text metrics it is laid out with -- so it drew outside the box
 * measured for it and clipped, while every neighbour is a stroked path that
 * fits its viewBox exactly.
 *
 * The moon is drawn as one closed crescent rather than a disc with a second
 * disc cut out of it, because these are stroked (`fill: none`) and a cut-out
 * needs a fill to hide anything.
 */
export const ICON_MOON = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>`;

/** The other half of the pair; see {@link ICON_MOON}. */
export const ICON_SUN = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;

/**
 * The header controls' marks, drawn for the reason the theme pair is: typed
 * glyphs (U+2630, U+21BA, U+271A, U+2014, U+25A1, U+2750) were painted by the
 * platform font at its own weight and size, so they never matched the moon
 * beside them. Maximize points outward, restore inward.
 */
export const ICON_MAXIMIZE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 10l6-6M15 4h5v5M10 14l-6 6M4 15v5h5"/></svg>`;

/** The maximize control's mark while the panel is maximized; see {@link ICON_MAXIMIZE}. */
export const ICON_RESTORE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4l-6 6M14 5v5h5M4 20l6-6M5 14h5v5"/></svg>`;

/**
 * The collapse control's marks, chosen by `data-collapse-icon`. The panel mark
 * is a window with its docked pane and an arrow into the edge it hides into;
 * its left twin, and the up and left chevrons, are the right and down ones
 * turned in the path data, so each mark is told apart by its paths alone.
 */
export const ICON_PANEL_CLOSE_RIGHT = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M15 4v16"/><path d="M8 9.5l2.5 2.5L8 14.5"/></svg>`;

/** The panel mark for a panel docked to the left edge; see {@link ICON_PANEL_CLOSE_RIGHT}. */
export const ICON_PANEL_CLOSE_LEFT = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/><path d="M16 9.5L13.5 12l2.5 2.5"/></svg>`;

/** A chevron down, the corner placements' collapse mark; see {@link ICON_PANEL_CLOSE_RIGHT}. */
export const ICON_CHEVRON_DOWN = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>`;

/** A chevron up; see {@link ICON_PANEL_CLOSE_RIGHT}. */
export const ICON_CHEVRON_UP = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14.5l6-6 6 6"/></svg>`;

/** A chevron right; see {@link ICON_PANEL_CLOSE_RIGHT}. */
export const ICON_CHEVRON_RIGHT = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6l6 6-6 6"/></svg>`;

/** A chevron left; see {@link ICON_PANEL_CLOSE_RIGHT}. */
export const ICON_CHEVRON_LEFT = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6l-6 6 6 6"/></svg>`;

/** The new-chat control's mark (a pencil on a square). */
export const ICON_NEW_CHAT = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V13"/><path d="M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-3.5 1 1-3.5z"/></svg>`;

/** The history control's mark (a clock with a back arrow). */
export const ICON_HISTORY = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12A8.5 8.5 0 1 0 6 6L3.5 8.5"/><path d="M3.5 4v4.5H8"/><path d="M12 7.5V12l3 2"/></svg>`;

/** The skill editor's header control (a page with lines). */
export const ICON_SKILLS = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h10l4 4v12H5z"/><path d="M9 12h6M9 16h4"/></svg>`;

/** The named agents panel's More row (a small robot's head). */
export const ICON_NAMED_AGENTS = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v4M9.5 13.5v1M14.5 13.5v1M2.5 13v3M21.5 13v3"/><rect x="5" y="8" width="14" height="12" rx="3"/></svg>`;
/** The connectors panel's header control and More row (a plug). */
export const ICON_CONNECTORS = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/></svg>`;

/** The mark of How this works (a question mark), in the More menu. */
export const ICON_HOW_IT_WORKS = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1 1-1.1 1.8"/><path d="M12 16.8v.1"/></svg>`;

/** The routines view's header control (a clock). */
export const ICON_ROUTINES = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 2.5M9 3h6"/></svg>`;

/** The back arrow out of a full-panel view. */
export const ICON_BACK = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;

/** The add control in a full-panel view's bar. */
export const ICON_PLUS = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;

/** Closes the conversation list. */
export const ICON_CLOSE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;

/** Renames a conversation (a pencil). */
export const ICON_RENAME = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M16 4.5l3.5 3.5L8.5 19l-4.5 1 1-4.5z"/></svg>`;

/** Deletes a conversation (a bin). */
export const ICON_DELETE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4h5v3M6.5 7l1 13h9l1-13"/></svg>`;

/** The checkpoints control's mark: a stop bar and play, for carrying on a run that stopped. */
export const ICON_CHECKPOINTS = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14"/><path d="M10.5 5.5 19 12l-8.5 6.5z"/></svg>`;

/** The default launcher mark (a speech bubble), shown when the host slots none. */
export const ICON_LAUNCHER = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-5 4z"/></svg>`;

/**
 * The generic attachment-chip mark, for a file family with nothing more
 * specific to say. The chip marks share the contract of the chrome glyphs
 * above; `iconFor` selects one by MIME family, never interpolating the MIME
 * string into the markup.
 */
/** Copy: two overlapping sheets, the shape every toolbar uses for it. */
export const ICON_COPY: string = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>`;

/** Retry: a circular arrow. */
export const ICON_RETRY: string = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8"/><path d="M20 4v4h-4"/></svg>`;

/** Rate up. */
export const ICON_THUMB_UP: string = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v10H4V10z"/><path d="M7 10l4.5-7a2 2 0 0 1 3.4 2L13.5 9H19a2 2 0 0 1 2 2.3l-1.1 6.4A2 2 0 0 1 17.9 20H7"/></svg>`;

/** Rate down: the up mark turned over, so the pair reads as one control. */
export const ICON_THUMB_DOWN: string = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 14V4h3v10z"/><path d="M17 14l-4.5 7a2 2 0 0 1-3.4-2l1.4-4H5a2 2 0 0 1-2-2.3l1.1-6.4A2 2 0 0 1 6.1 4H17"/></svg>`;

export const ICON_FILE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>`;

/** An image attachment: a framed picture with a horizon and a sun. */
export const ICON_FILE_IMAGE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="M4.5 17.5 9 13.5l3.5 3 3-2.5 4.5 4"/></svg>`;

/** A PDF: the generic page, banded to read as a labelled document. */
export const ICON_FILE_PDF = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><rect class="glyph--solid" x="7.5" y="13.5" width="9" height="4.5" rx="1"/></svg>`;

/** A text document: the generic page, ruled. */
export const ICON_FILE_TEXT = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 13.5h7M8.5 17h4.5"/></svg>`;

/**
 * ``activityType`` of the ``ACTIVITY_SNAPSHOT`` / ``ACTIVITY_DELTA`` events a
 * server sends to draw a chart.
 *
 * A convention inside an extension point the protocol already provides, not a
 * protocol extension: AG-UI defines the envelope and leaves ``activityType`` an
 * open string. Another vendor's client does not know this name and ignores the
 * event, which is the graceful outcome.
 */
export const CHART_ACTIVITY_TYPE = "chart";

/**
 * The `activityType`s pydantic-ai's own AG-UI adapter sends, which this element
 * registers built-in renderers for (a host's registration still wins).
 *
 * Its names, not the server's: {@link COMPACTION_ACTIVITY_TYPE} is the
 * server package's notice and stays the drawn one, while the adapter's
 * `pydantic_ai_compaction` carries the summary the model now reads instead of
 * the turns, which says nothing a user needs and is registered as drawing
 * nothing. So are the three deltas, which record what the model was shown or
 * set to, for the model.
 */
export const PYDANTIC_AI_ACTIVITY_TYPE = {
  /** Messages a run took in through `RunContext.enqueue`: `{ messages }`, AG-UI messages. */
  ENQUEUED_MESSAGES: "pydantic_ai_enqueued_messages",
  /** History condensed by the adapter's own compaction. Drawn as nothing. */
  COMPACTION: "pydantic_ai_compaction",
  /** Tools revealed to the model mid-run. Drawn as nothing. */
  TOOL_AVAILABILITY_DELTA: "pydantic_ai_tool_availability_delta",
  /** Model settings (the thinking effort) changed mid-run. Drawn as nothing. */
  MODEL_SETTINGS_DELTA: "pydantic_ai_model_settings_delta",
  /** Capabilities loaded mid-run. Drawn as nothing. */
  CAPABILITY_LOAD_DELTA: "pydantic_ai_capability_load_delta",
  /**
   * An MCP App's view for one tool call (`{ resourceUri, toolInput, result,
   * serverId?, serverHash? }`), the name the AG-UI MCP Apps middleware fixes.
   * Drawn as a notice that the view cannot be shown here.
   */
  MCP_APPS: "mcp-apps",
  /**
   * A file the model made (`{ url, media_type?, ... }`, `url` a base64 `data:`
   * URL), sent when django-ag-ui's `PRESERVE_FILE_DATA` is on. A raster image is
   * drawn, and every file has a download.
   */
  FILE: "pydantic_ai_file",
  /** A file the model's provider holds (`{ file_id, provider_name }`), without its bytes. A notice. */
  UPLOADED_FILE: "pydantic_ai_uploaded_file",
  /** What django-spec-agents' cleanup command leaves of a {@link FILE}: no `url`. A notice. */
  STRIPPED_FILE: "django_spec_agents_stripped_file",
} as const;

/**
 * The gutter a floating panel *rests* at, before anyone has touched it.
 *
 * It matches the default `--ag-ui-inset` and the stylesheet's
 * `--ag-ui-edge-gutter`, so an undragged widget resolves to exactly the
 * placement it already had, and it is what the size cap subtracts so a resting
 * panel grown to its limit stops at the far edge rather than one gutter past
 * it.
 *
 * Not a limit on where a *person* may put the widget -- that is
 * {@link SCREEN_EDGE_MARGIN}, and the two being one number is what made a
 * dragged panel feel stuck short of every edge on all four sides at once.
 */
export const EDGE_MARGIN = 24;

/**
 * How long a screen-reader status stays in the announcer before it is emptied.
 *
 * Long enough for a reader to pick the change up, short enough that the region
 * is empty again before the next status lands. Emptying is what makes an
 * identical consecutive message announce at all -- a live region is read on
 * *change*, and setting the same string twice is not one.
 */
export const ANNOUNCE_CLEAR_MS = 150;

/**
 * Stacking order for the host-page highlight overlay.
 *
 * One above the widget's own default, because the overlay's whole job is to
 * point at something on the page the widget is sitting over -- a ring drawn
 * underneath the panel would be hidden by the thing that asked for it. It takes
 * no pointer events at any point, so being on top costs the page nothing.
 */
export const HIGHLIGHT_OVERLAY_Z_INDEX = 2147483001;

/**
 * How many characters a pasted string has to reach before it becomes an
 * attachment rather than composer text.
 *
 * The composer is capped at 40vh, so anything near this is already taller than
 * the box that holds it: the user cannot read what they pasted or edit around
 * it. Roughly where the field stops being usable rather than a number with a
 * meaning of its own -- `data-paste-attach` moves it.
 */
export const PASTE_ATTACH_CHARS = 5000;

/**
 * How close the launcher may be pushed to the edge of the screen.
 *
 * Not the panel's 24px gutter, which was rejected here on purpose: a launcher
 * held that far in refuses the corners people actually drag it to. But zero is
 * wrong too. The bubble is a circle with a drop shadow, and one sitting flush
 * against the edge has its shadow cut and its curve running into the boundary,
 * which reads as clipped whether or not a single pixel is missing -- and on a
 * screen with rounded corners, or under a scrollbar, it is genuinely clipped.
 *
 * Small enough that every corner is still reachable, large enough that the
 * circle always closes.
 *
 * The panel obeys the same bound, for the same reason: it is a rounded box
 * with the same drop shadow, and there is no account of why a bubble held off
 * the boundary should sit beside a panel welded to it. Before this was shared
 * there were four answers to one question -- a drag stopped at 0, a resize at
 * 0, a restore at 24 and the launcher at 8 -- so a panel dragged flush leapt
 * 24px inward the next time anything re-placed it.
 */
export const SCREEN_EDGE_MARGIN = 8;

/** The Custom Element tag name registered by {@link defineThreads}. */
export const THREADS_TAG = "ag-ui-threads";

/**
 * A row of `<ag-ui-threads>` was picked. `detail` is {@link ThreadsSelectDetail}.
 *
 * Fires before the chat switches, and is cancelable: a host that routes to the
 * conversation itself calls `preventDefault()` and the element leaves the chat
 * alone. Otherwise it is the moment to close a popover the list sits in.
 */
export const THREADS_SELECT_EVENT = "ag-ui-threads-select";

/**
 * A chat's watch of its thread list (`data-thread-status`) received the list,
 * changed. `detail` is {@link ThreadsChangeDetail}. `<ag-ui-threads>` draws it;
 * a host drawing its own list reads the same rows.
 */
export const THREADS_CHANGE_EVENT = "ag-ui-threads-change";

/**
 * The tallest an MCP App view's frame grows inline, in CSS pixels: a view that
 * asks for more through `ui/notifications/size-changed` gets this and scrolls.
 */
export const MCP_APP_MAX_HEIGHT = 640;

/**
 * The `name` of the error the mcp-apps route rejects with when it answers a
 * coded `{ error }`: the bridge forwards that error's `code` to the view only
 * under this name, since a `DOMException` carries a numeric `code` of its own.
 */
export const MCP_APPS_ROUTE_ERROR = "McpAppsRouteError";

/**
 * A child-session link or a parent breadcrumb asks to open another thread.
 * `detail` is {@link OpenThreadDetail}. Bubbles out of the shadow root, and is
 * cancelable: the chat cannot tell which agent it serves, so it opens the thread
 * in place after the event unless a host routing threads across agents calls
 * `preventDefault()`.
 */
export const OPEN_THREAD_EVENT = "ag-ui-open-thread";

/** The Custom Element tag name registered by {@link defineAgents}. */
export const AGENTS_TAG = "ag-ui-agents";

/**
 * The directory `<ag-ui-agents>` reads (`data-agents-url`) was listed, changed.
 * `detail` is {@link AgentsChangeDetail}.
 */
export const AGENTS_CHANGE_EVENT = "ag-ui-agents-change";

/**
 * `<ag-ui-agents>` could not read its directory or its inbox. For the inbox it
 * fires once for an outage, and again when the status changes, not at each
 * poll. `detail` is {@link AgentsErrorDetail}.
 */
export const AGENTS_ERROR_EVENT = "ag-ui-agents-error";

/**
 * The inbox `<ag-ui-agents>` watches (`data-inbox-url`) received the merged
 * thread rows of every agent, changed, or can be read again. `detail` is {@link InboxChangeDetail}.
 */
export const INBOX_CHANGE_EVENT = "ag-ui-inbox-change";

/**
 * `<ag-ui-agents>` mounted its chat on another directory entry. `detail` is
 * {@link AgentChangeDetail}. Elements bound to the provider list again on it.
 */
export const AGENT_CHANGE_EVENT = "ag-ui-agent-change";

/**
 * The open threads (`tabs`) of a chat changed: one opened, closed, deleted or
 * retitled, or the set restored on connect or replaced on a `user-key`
 * handover. `detail` is {@link TabsDetail}.
 */
export const TABS_EVENT = "ag-ui-tabs";

/**
 * A chat could not read the capabilities document at `data-capabilities-url`, so it hides every
 * optional surface. With `data-threads-url` it also sends nothing into a conversation that already
 * exists, unless the server answered `404`, which says that there is no document. Fires once for each
 * read that failed, a `404` and one that `retryCapabilities()` made included. `detail` is
 * {@link CapabilitiesErrorDetail}.
 */
export const CAPABILITIES_ERROR_EVENT = "ag-ui-capabilities-error";

/** The per-tab `sessionStorage` key base of a chat's open threads. */
export const TABS_KEY: `${typeof STORAGE_ROOT}.open-threads` = `${STORAGE_ROOT}.open-threads`;

/** The per-tab `sessionStorage` key base of the calls a chat told its page of. */
export const TOLD_CALLS_KEY: `${typeof STORAGE_ROOT}.told-calls` = `${STORAGE_ROOT}.told-calls`;

/** The Custom Element tag name registered by {@link defineInbox}. */
export const INBOX_TAG = "ag-ui-inbox";

/**
 * A row of `<ag-ui-inbox>` was picked. `detail` is {@link InboxSelectDetail}.
 *
 * Fires before the provider opens the conversation, and is cancelable: a host
 * that routes to it itself (another page, its own chat) calls
 * `preventDefault()` and the element leaves the provider alone.
 */
export const INBOX_SELECT_EVENT = "ag-ui-inbox-select";

/**
 * Fired by `<ag-ui-inbox>` (bubbling, composed) after it answered an approval
 * in place, with what came of it: `answered`, `elsewhere` (another answer or
 * the run's end got there first) or `failed`.
 */
export const INBOX_ANSWER_EVENT = "ag-ui-inbox-answer";

/** The header's More button, which opens the menu of controls the row has no room for. */
export const ICON_MORE = `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>`;

/** The Custom Element tag name registered by {@link defineRoutines}. */
export const ROUTINES_TAG = "ag-ui-routines";

/** The Custom Element tag name registered by {@link defineSkills}. */
export const SKILLS_TAG = "ag-ui-skills";

/**
 * Draft one with the agent was pressed in `<ag-ui-skills>`. No `detail`: the
 * element's `chat` is the chat it is bound to.
 *
 * Bubbles, is composed and is cancelable: unless a host calls
 * `preventDefault()` the element starts a new conversation in that chat and
 * sends `/create-skill` there. A host that drafts in the open conversation, or
 * on another page, prevents it and does the step itself.
 */
export const SKILL_DRAFT_EVENT = "ag-ui-skill-draft";

/**
 * A person's write in the stored-skill editor was kept by the server. Fired by
 * `<ag-ui-skills>`, and by a chat for its own panel. `detail` is {@link SkillsChangeDetail}.
 */
export const SKILLS_CHANGE_EVENT = "ag-ui-skills-change";

/**
 * Copy as my own was pressed on a skill the person may only read. Fired by `<ag-ui-skills>`, and
 * by a chat for its own panel. `detail` is {@link SkillCopyDetail}.
 *
 * Cancelable: unless a host calls `preventDefault()` the new-skill form opens with the
 * event's `draft`, which a listener may change first. Nothing is saved before the person saves.
 */
export const SKILL_COPY_EVENT = "ag-ui-skill-copy";

/**
 * A routine's last result was picked in `<ag-ui-routines>`, to open the thread
 * it ran in. `detail` is {@link EditorOpenThreadDetail}.
 *
 * Cancelable, as an inbox row is: unless a host calls `preventDefault()` the
 * element opens the thread in the chat it is bound to (`for` or the `chat`
 * property), or through the `<ag-ui-agents>` provider it is bound to; bound to
 * neither, the event is all.
 */
export const ROUTINES_OPEN_THREAD_EVENT = "ag-ui-routines-open-thread";

/**
 * A person's write in the routines view was kept by the server. Fired by
 * `<ag-ui-routines>`, and by a chat for its own panel. `detail` is {@link RoutinesChangeDetail}.
 */
export const ROUTINES_CHANGE_EVENT = "ag-ui-routines-change";

/**
 * A chat with `data-editors="external"` was asked, from one of its own entry
 * points (a header button, a More menu item, the palette's Manage skills row),
 * for an editor it leaves to an element placed elsewhere. `detail` is
 * {@link OpenEditorDetail}. An `<ag-ui-routines>` or `<ag-ui-skills>` bound to
 * that chat answers it (focused, and on a new routine's form for Make this a
 * routine) and calls `preventDefault()`, so a listener above the chat reads
 * `defaultPrevented` as answered; one that is not answered is the host's to place.
 */
export const OPEN_EDITOR_EVENT = "ag-ui-open-editor";

/** The Custom Element tag name registered by {@link defineNamedAgents}. */
export const NAMED_AGENTS_TAG = "ag-ui-named-agents";

/**
 * A person's write in the named agents view was kept by the server. Fired by
 * `<ag-ui-named-agents>`, and by a chat for its own panel. `detail` is {@link NamedAgentsChangeDetail}.
 */
export const NAMED_AGENTS_CHANGE_EVENT = "ag-ui-named-agents-change";

/**
 * The named agents view read its list, each time it does. `detail` is {@link NamedAgentsListDetail},
 * the rows as the server sent them, so a page can read keys of its own and place a mark of its own
 * in each row's `named-agent-mark-<id>` slot.
 */
export const NAMED_AGENTS_LIST_EVENT = "ag-ui-named-agents-list";

/**
 * A person pressed Ask it on a named agent. Cancelable, and `detail` is {@link NamedAgentAskDetail}:
 * a page that opens a chat of its own calls `preventDefault()`, and nothing else happens.
 */
export const NAMED_AGENT_ASK_EVENT = "ag-ui-named-agent-ask";

/** The Custom Element tag name registered by {@link defineConnectors}. */
export const CONNECTORS_TAG = "ag-ui-connectors";

/**
 * The AG-UI `CUSTOM` event `name` a run sends when it saved or deleted a
 * connector. A WC contract name that django-ag-ui implements (`CONNECTORS_CHANGED_EVENT_NAME`); its value
 * is `{ id, name }`. An open connectors list (in the chat's panel or an
 * `<ag-ui-connectors>` bound to that chat) reloads on it, and the page still
 * receives it as {@link CUSTOM_AGENT_EVENT}.
 */
export const CONNECTORS_CHANGED_CUSTOM_NAME = "ag_ui.connectors_changed";

/**
 * The AG-UI `CUSTOM` event `name` a run sends, once, naming the connectors it
 * left out for want of the viewer's credential. A WC contract name that django-ag-ui
 * implements (`CONNECTORS_NEED_CONNECT_EVENT_NAME`); its value is
 * `{ connectors: [{ id, name, host, editable, sharedCredential }] }`. The chat
 * draws a row for each in the transcript, never stored with the thread, and
 * the page still receives it as {@link CUSTOM_AGENT_EVENT}.
 */
export const CONNECTORS_NEED_CONNECT_CUSTOM_NAME = "ag_ui.connectors_need_connect";

/**
 * The AG-UI `CUSTOM` event `name` a run sends, once and before its first text,
 * naming the guides it offered the agent. A WC contract name that django-ag-ui
 * implements; its value is `{ names: string[] }`. The chat keeps the union
 * of the names per thread and draws a `load_capability` call for one of them as
 * reading that guide rather than using a skill; the page still receives it as
 * {@link CUSTOM_AGENT_EVENT}.
 */
export const GUIDES_OFFERED_CUSTOM_NAME = "ag_ui.guides_offered";

/**
 * The `type` of the message a server's connector callback page (django-ag-ui's is one) posts to
 * the window that opened it (`CONNECTOR_AUTHORIZED_MESSAGE`), with `id` and
 * `ok`. The connectors panel completes a Connect on it only from the popup it
 * opened and only on the origin of its connectors URL. It is also the name of the
 * `BroadcastChannel` the page posts the same message on (django-ag-ui 0.136.0),
 * where the panel takes it as a reason to ask the server.
 */
export const CONNECTOR_AUTHORIZED_MESSAGE = "ag_ui.connector_authorized";

/** The Custom Element tag name registered by {@link defineAnswer}. */
export const ANSWER_TAG = "ag-ui-answer";

/** A stored answer drawn from a JSON body, or an open from code that found none (status `empty`). */
export const ANSWER_LOADED_EVENT = "ag-ui-answer-loaded";

/** A run's stream opened: a new answer, a regenerated one, or a running one followed. */
export const ANSWER_STREAMING_EVENT = "ag-ui-answer-streaming";

/** A streamed answer finished and is drawn. */
export const ANSWER_DONE_EVENT = "ag-ui-answer-done";

/** The answer could not be read or written. */
export const ANSWER_ERROR_EVENT = "ag-ui-answer-error";

/** A regenerated answer finished and is drawn, in place of done. */
export const ANSWER_REGENERATED_EVENT = "ag-ui-answer-regenerated";

/** A written answer was stopped by `stop()` or its Stop control; its partial text stays drawn. */
export const ANSWER_STOPPED_EVENT = "ag-ui-answer-stopped";

/** After done or regenerated, the streamed answer's date, degraded mark and `can_regenerate` were read back. */
export const ANSWER_STORED_EVENT = "ag-ui-answer-stored";

/** The Custom Element tag name registered by {@link defineWidget}. */
export const WIDGET_TAG = "ag-ui-widget";

/** A saved widget was fetched and drawn. `detail` is {@link WidgetLoadedDetail}. */
export const WIDGET_LOADED_EVENT = "ag-ui-widget-loaded";

/** A refresh ended, its browser calls answered too. `detail` is {@link WidgetRefreshedDetail}. */
export const WIDGET_REFRESHED_EVENT = "ag-ui-widget-refreshed";

/**
 * The server said what became of an action; being asked for consent first, or
 * declining it, fires nothing. `detail` is {@link WidgetActedDetail}.
 */
export const WIDGET_ACTED_EVENT = "ag-ui-widget-acted";

/** The viewer pinned or unpinned the widget, and the server kept it. `detail` is {@link WidgetPinnedDetail}. */
export const WIDGET_PINNED_EVENT = "ag-ui-widget-pinned";

/** The viewer deleted the widget from a list, and the server has it no more. `detail` is {@link WidgetDeletedDetail}. */
export const WIDGET_DELETED_EVENT = "ag-ui-widget-deleted";

/**
 * The viewer shared the widget from a list, or took it back, and the server kept it.
 * `detail` is {@link WidgetSharedDetail}.
 */
export const WIDGET_SHARED_EVENT = "ag-ui-widget-shared";

/** A request of the widget failed, or was refused. `detail` is {@link WidgetErrorDetail}. */
export const WIDGET_ERROR_EVENT = "ag-ui-widget-error";

/**
 * A person pressed a widget's Chat about this. `detail` is {@link WidgetReference},
 * which a host hands to a chat's `chatAbout`.
 */
export const CHAT_ABOUT_EVENT = "ag-ui-chat-about";

/** The Custom Element tag name registered by {@link defineWidgets}. */
export const WIDGETS_TAG = "ag-ui-widgets";

/** A list of saved widgets was read and its cards are drawn. `detail` is {@link WidgetsLoadedDetail}. */
export const WIDGETS_LOADED_EVENT = "ag-ui-widgets-loaded";

/** A surface in the chat was saved as a widget; fired on the chat. `detail` is {@link WidgetSavedDetail}. */
export const WIDGET_SAVED_EVENT = "ag-ui-widget-saved";

/** The `reason` of a widget that cannot be shared because some of its data was fixed at the save. */
export const FROZEN_PATH = "frozen_path";
