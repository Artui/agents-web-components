import { DEFAULT_CONNECTORS_STRINGS } from "../connectors/connectors_strings.js";
import type { ConnectorsStrings } from "../connectors/types.js";
import { DEFAULT_NAMED_AGENTS_STRINGS } from "../named_agents/named_agents_strings.js";
import type { NamedAgentsStrings } from "../named_agents/types.js";

/**
 * The flat table of every user-facing string the chat shell renders — labels,
 * placeholders, `aria-label`s, and `title` tooltips. A localizable seam, not a
 * framework: a host overrides any subset (via the element's `strings` property
 * or its `data-strings` JSON attribute) and the rest fall back to the English
 * defaults.
 *
 * Some values are templates carrying `{token}` placeholders the call site fills
 * in; the token names are noted on each key, and a translation must keep them
 * verbatim.
 */
export interface UiStrings extends ConnectorsStrings, NamedAgentsStrings {
  // ── Header ────────────────────────────────────────────────────────────────
  /** Default header title (the `title-text` attribute overrides per element). */
  title: string;
  /** History button + drawer dialog label. */
  chatHistory: string;
  /** Dismiss the chat-history list and return to the conversation. */
  closeHistory: string;
  /** Placeholder in the conversation-list filter. */
  searchConversations: string;
  /** Names the row of messages waiting for the run to finish, and is announced when one starts to wait. */
  queued: string;
  /** Drops one waiting message. `{text}` is the message. */
  removeQueued: string;
  /** Shown when a filter matches nothing, unlike having no conversations. */
  noMatches: string;
  /** Heading over the conversations last active today. */
  threadsToday: string;
  /** Heading over the conversations last active in the seven days before today. */
  threadsPreviousWeek: string;
  /** Heading over every older conversation, and any with no readable date. */
  threadsOlder: string;
  /** Notice text when the agent moved its own panel out of the way. */
  chatMoved: string;
  /** Notice text when the agent collapsed its own panel. */
  chatMinimised: string;
  /** The one control a run notice may carry. */
  undo: string;
  /** New-chat button (header + drawer). */
  newChat: string;
  /** Collapse button. */
  collapse: string;
  /** Expand affordance (the launcher, and the sidebar rail). */
  expand: string;
  /** Header control that grows the open panel; apart from {@link expand}, which opens it. */
  maximize: string;
  /** The same control while the panel is maximized. */
  restore: string;
  /**
   * The launcher's label while unread answers wait behind it. Token: `{count}`.
   * Replaces {@link expand} rather than appending to it, so a translation can
   * order the two parts as its language needs.
   */
  expandUnread: string;
  /**
   * The words beside the still mark on the collapsed chat while it waits for the person: seen on
   * the bottom bar and the sheet's strip, and read by a screen reader there and on the launcher.
   */
  chatWaiting: string;
  /** Built-in header theme toggle (light ⇄ dark). */
  toggleTheme: string;

  // ── Messages region ─────────────────────────────────────────────────────────
  /**
   * The greeting over an empty conversation under `placement="page"` (or an
   * `embedded` panel that opted in). Token: `{name}`, the `user-name` attribute.
   */
  greeting: string;
  /** The same greeting when the host named nobody: no `user-name`, or a blank one. */
  greetingNoName: string;
  /** In the welcome (`data-welcome`), for a new person, where the place chip names the page. */
  welcomePlace: string;
  /** In the welcome, for a new person, where the chat asks for an OK in cards of its own. */
  welcomeApproval: string;
  /** In the welcome, for a new person: what Stop does and does not do. */
  welcomeStop: string;
  /** On the ready-made message (`data-welcome="message"`), over its words: that the agent did not write it. */
  welcomeMark: string;
  /** How this works (`data-welcome`): the item in the header's More menu, the link in the welcome and the panel's title. */
  howItWorks: string;
  /** In place of the panel while it loads, once that takes a moment. */
  howItWorksLoading: string;
  /** Shown when the panel will not load. */
  howItWorksUnavailable: string;
  /** In How this works, the line about skills, which its button opens. */
  howItWorksSkills: string;
  /** In How this works, the line about routines, which its button opens. */
  howItWorksRoutines: string;
  /** In How this works, the name of the line about saved widgets (`data-widgets-url`). */
  widgets: string;
  /** In How this works, the line about saved widgets. It names the button that `registerA2ui` draws. */
  howItWorksWidgets: string;
  /** In How this works, the line about connectors, which its button opens. */
  howItWorksConnectors: string;
  /** In How this works, the button beside a feature. A screen reader hears the feature's name after it. */
  howItWorksOpen: string;
  /** `aria-label` of the scrolling message log. */
  conversation: string;
  /** The button offering to return to the foot of the transcript. */
  jumpToLatest: string;
  /** Announced when a turn starts. Screen-reader only; never rendered. */
  announceResponding: string;
  /** Announced when the answer has finished arriving. Screen-reader only. */
  announceAnswerReady: string;
  /** Announced when a card is waiting for the user's decision. Token: `{count}`. */
  announceAwaitingDecision: string;
  /** Announced when an `ask_user` question is waiting for the user's answer. Screen-reader only. */
  announceAwaitingAnswer: string;
  /** Announced when the user stopped the run. Screen-reader only. */
  announceStopped: string;
  /** Announced when the run failed. Screen-reader only. */
  announceFailed: string;
  /** `aria-label` of the "thinking" pending indicator, and the thoughts region's
   * header while the model is still reasoning. */
  thinking: string;
  /** Beside the pending indicator once the run has sent nothing for 30 seconds. */
  stillWorking: string;
  /** The thoughts region's header once reasoning has ended, and its fallback
   * when the reasoning took under a second, too short to time. */
  thoughts: string;
  /** The thoughts region's header once reasoning has ended, naming how long it
   * took in whole seconds. Token: `{seconds}`. */
  thoughtFor: string;
  /** The notice under a run that used all the tool rounds it may. Token: `{n}` (the limit). */
  roundLimitReached: string;
  /** The button in that notice, which starts the next run from the results already there,
   * and the one under that run if it fails. */
  continueRun: string;
  /** The muted note after a cancelled run. */
  stopped: string;
  /** Error shown when the server closes the stream without a terminal AG-UI event: the code `disconnected`. */
  connectionLost: string;
  /** A failed run's bubble for the server's `error` code, or a code not below. */
  runErrorFailed: string;
  /** A failed run's bubble for the server's `timed_out` code. */
  runErrorTimedOut: string;
  /** A failed run's bubble for the server's `interrupted` code. */
  runErrorInterrupted: string;
  /** A failed run's bubble when its stream sent no event for `data-stall-seconds`: the code `stalled`. */
  runErrorStalled: string;
  /** A failed run's bubble when the run `POST` got a 500 that says nothing of what failed. */
  runErrorServer: string;
  /** A failed run's bubble when a request got no answer from the server: the code `unreachable`. */
  runErrorUnreachable: string;
  /**
   * A failed run's bubble when its connection was lost before the answer was finished: the code
   * `disconnected`.
   */
  runErrorDisconnected: string;
  /** The offer on an `identifier_too_long` failure, which starts a new conversation. */
  runErrorNewChat: string;
  /** The usage line under a finished turn. Tokens: `{input}`, `{output}`. */
  usageBoth: string;
  /** The usage line when the server sent only input tokens. Token: `{input}`. */
  usageInput: string;
  /** The usage line when the server sent only output tokens. Token: `{output}`. */
  usageOutput: string;
  /**
   * Tool-result content (and card text) for a call that never produced a result
   * and that nobody refused: the run was stopped or failed first, the page
   * reloaded, or no tool here answered it. Sent to the agent, so it must not say
   * a person declined.
   */
  callNotFinished: string;
  /** Tool-result content when the user declines a confirmed action. */
  declinedAction: string;
  /** Tool-result content (and card text) when `confirmPredicate` threw, so the call was refused. */
  confirmCheckFailed: string;
  /** A navigating tool's card text while the page reloads. */
  navigating: string;
  /** Notice shown when the server replaced the conversation wholesale. */
  historyReplaced: string;
  /** Notice shown when a pushed chart could not be drawn and was removed. */
  chartUndrawable: string;
  /** Missing-placeholder skill hint. Tokens: `{title}`, `{fields}`. */
  skillNeeds: string;
  /** Said in the mentions menu when a search for what to mention failed. */
  mentionsFailed: string;
  /** Said in the mentions menu when a search found nothing. */
  mentionsNone: string;
  /** Said in the mentions menu while a search is out and there are no rows to keep. */
  mentionsSearching: string;
  /** Notice shown when the agent condensed earlier turns. Token: `{count}`. */
  historyCompacted: string;
  /** Notice shown when the agent loads an agent skill. Token: `{name}`. */
  usingSkill: string;
  /** Notice shown when the agent reads a guide the run offered it. Token: `{name}`. */
  readingGuide: string;
  /** Caption under user messages delivered into a run while it was working. */
  enqueuedMessages: string;
  /** Summary of the sources list under an answer that cites them. Token: `{count}`. */
  citations: string;
  /** Names a cited document that has neither a title nor an id. */
  citationDocument: string;
  /** Notice in place of an MCP App's view, which this element cannot show. Token: `{uri}`. */
  mcpAppUnsupported: string;
  /** Line in place of an MCP App's view, while it is read and until the app runs. */
  mcpAppLoading: string;
  /** Alternative text of an image the model made. */
  modelFileImage: string;
  /** Button that saves a file the model made. */
  modelFileDownload: string;
  /** Accessible name of that button. Token: `{name}`. */
  modelFileDownloadLabel: string;
  /** Notice for a file only the model's provider holds. */
  modelFileUploaded: string;
  /** Notice where a file the model made was cleaned out of the thread. */
  modelFileRemoved: string;
  /** Notice for a file the model made whose data cannot be read. */
  modelFileUnreadable: string;
  /** Label of the control that returns a fullscreen MCP App view inline. */
  mcpAppExitFullscreen: string;
  /** Prompt of the card that asks whether an MCP App view may send the message shown under it. */
  mcpAppConfirmMessage: string;
  /** Prompt of the card that asks whether an MCP App view may run a tool. Token: `{tool}`. */
  mcpAppConfirmTool: string;
  /** Notice shown on mount when the previous run never produced a response. */
  runInterrupted: string;
  /** Tool-result content (and card text) when the page moved mid-run. */
  pageMoved: string;
  /** Notice under a message sent while a file was still uploading. Token: `{n}`. */
  attachmentsStillUploading: string;
  /** Notice shown when a message was typed at an element with no `endpoint`. */
  notConnected: string;
  /** Composer hint when a run continuation was picked with an empty composer. */
  continueNeedsTurn: string;
  /** Composer hint when a run continuation was picked while a run is in flight. */
  continueWhileRunning: string;
  /**
   * Composer hint when a run continuation was picked while the stored
   * conversation is still loading.
   */
  continueWhileLoading: string;
  /** Composer hint when the run picked to resume is not its conversation's newest any more. */
  resumeUnavailable: string;
  /**
   * Said when a turn was not taken because the conversation it continues could not be read from
   * the server: a composer hint for a resume and for a message, and the run's error in a fork.
   */
  conversationNotLoaded: string;
  /** Said in the chat while the conversation loads, once that has taken a moment. */
  conversationLoading: string;
  /** Said in the chat when the conversation could not be loaded and none of it is on screen. */
  conversationUnavailable: string;
  /** The same, under the older copy of the conversation that this tab kept. */
  conversationOutdated: string;
  /** Button beside either that loads the conversation again. */
  conversationTryAgain: string;

  // ── Composer ────────────────────────────────────────────────────────────────
  /** `aria-label` of the message textarea. */
  message: string;
  /** Placeholder of the message textarea. */
  inputPlaceholder: string;
  /** Send button (idle composer). */
  send: string;
  /**
   * The composer's Stop while a run is in flight, the word on a delegation
   * panel's Stop, and the name of the folded row's for an unnamed sub-agent.
   */
  stop: string;
  /** The composer's Stop, and what is announced, from a press that has to wait for a page tool's handler. */
  stopping: string;
  /** Length counter shown near the composer's `maxlength`. Tokens: `{count}`, `{max}`. */
  composerCount: string;
  /** Composer hint when a message over `maxlength` was sent. Token: `{max}`. */
  composerTooLong: string;
  /** Attach-files button. */
  attachFiles: string;
  /** Mic button while idle (start recording). */
  recordVoice: string;
  /** Mic button while recording (stop + transcribe). */
  stopRecording: string;
  /** Mic button while the clip is being transcribed. */
  transcribing: string;
  /** Composer hint when a transcription fails and its error says nothing better. */
  transcriptionFailed: string;
  /** Composer hint when the microphone was refused, is missing or cannot record. */
  microphoneUnavailable: string;
  /**
   * Mic button message after a recording hit its length cap and stopped itself.
   * The clip is kept and transcribed, so this explains the silence rather than
   * reporting a loss. Token: `{n}` (the cap, in minutes).
   */
  recordingLimit: string;
  /** The place chip's tooltip while the place is sent. Token: `{label}`. */
  placeShared: string;
  /** The place chip's tooltip while the user withholds it. Token: `{label}`. */
  placeWithheld: string;
  /** The place toggle while the place is sent: pressing it withholds it. */
  placeStopSharing: string;
  /** The place toggle while the place is withheld: pressing it sends it again. */
  placeShareAgain: string;
  /** The tooltip and name of the chip for the widget the conversation is about. Token: `{title}`. */
  referenceShared: string;
  /** The name of the chip's list of what the agent is to look at. */
  referenceInclude: string;
  /** A choice of that list: the widget as it is built, and its data. */
  referenceBoth: string;
  /** A choice of that list: the widget as it is built, without its data. */
  referenceWidget: string;
  /** A choice of that list: the data, without how it is drawn. */
  referenceData: string;
  /** The chip's button that takes it away. Token: `{title}`. */
  referenceRemove: string;

  // ── Tool-call card ──────────────────────────────────────────────────────────
  /** Status pill, and the note of a row of one step, while the agent writes the call's arguments. */
  toolPreparing: string;
  /** What a `render_a2ui` call is called while the agent writes it, unless the host names the tool. */
  toolPreparingForm: string;
  /** Status pill while the call runs. */
  toolRunning: string;
  /** Status pill on a call waiting on a person: a gated one, or one with a question or a confirmation open. */
  toolDeferred: string;
  /** Status pill on an approved call, and its row's note, while other approvals of the same run are open. */
  toolHeld: string;
  /** Status pill on success. */
  toolDone: string;
  /** Status pill on error. */
  toolError: string;
  /** Status pill on a declined call. */
  toolDeclined: string;
  /** Status pill on a call that ended without a result nobody refused. */
  toolInterrupted: string;
  /** On a tool card, and on its folded row, while a stopped run waits for the call's handler. */
  toolStopping: string;
  /** Accessible label on the panel resize handle. */
  resizePanel: string;
  /** Accessible label on the bottom sheet's handle, which steps between its heights. */
  sheetHandle: string;
  /** Note on a tool card whose call a human approved. */
  decisionApproved: string;
  /** Note on a tool card whose call a human declined. */
  decisionDeclined: string;
  /** Note on a tool card whose call a reviewer model approved, with no person asked. */
  answeredByReviewer: string;
  /** Note on a tool card whose call a routine's standing grant approved. */
  answeredByRoutine: string;
  /** Heading over a tool card's arguments region. */
  argumentsLabel: string;
  /** Heading over a tool card's result region when the call succeeded. */
  resultLabel: string;
  /** Heading over a tool card's result region when the call failed. */
  errorLabel: string;
  /** Heading over a tool card's result region when the call was declined. */
  declinedLabel: string;
  /** Heading over a tool card's result region when the call did not finish. */
  interruptedLabel: string;
  /** Label on the toggle that expands a tool card's body. */
  details: string;

  // ── Tool-step group ─────────────────────────────────────────────────────────
  // The row a run's consecutive calls fold into under the default
  // data-tool-display. A group of one shows that call's own label instead, so
  // the three labels are filled with 2 or more; the notes count from 1.
  /** The group's label while a step waits on the user. Token: `{count}` (steps). */
  toolGroupSteps: string;
  /** The group's label while a step runs. Token: `{count}` (steps). */
  toolGroupWorking: string;
  /** The group's label once every step has settled. Token: `{count}` (steps). */
  toolGroupWorked: string;
  /** Note on the group's row: steps waiting on the user. Token: `{count}`. */
  toolGroupWaiting: string;
  /** Note on the group's row: steps that failed. Token: `{count}`. */
  toolGroupFailed: string;
  /** Note on the group's row: steps that were declined. Token: `{count}`. */
  toolGroupDeclined: string;
  /** Note on the group's row: steps that ended without a result nobody refused. Token: `{count}`. */
  toolGroupInterrupted: string;
  /**
   * Set after a step's label when an earlier step in its group has the same
   * one, so two "Fill field" steps read "Fill field" and "Fill field (2)".
   * Grouped mode only. Token: `{n}` (which occurrence, from 2).
   */
  toolStepRepeat: string;

  // ── Delegated sub-agent ─────────────────────────────────────────────────────
  /**
   * The delegation row's text before the server's own status line lands.
   *
   * A fallback, not a state: every announcement carries a pre-rendered `status`,
   * and this only shows if one arrives unusable. The row is the expander, so it
   * must never be blank.
   */
  subAgentWorking: string;
  /**
   * The row's line while a delegation is running. Token: `{agent}`.
   *
   * Worded here rather than on the wire, unlike the two step phases. The
   * protocol's `SUBAGENT_STARTED` carries the sub-agent's `name` and no rendered
   * status -- which is the better shape for a localised UI, and the reason this
   * string exists at all.
   */
  subAgentDelegatedTo: string;
  /** The row's line once a delegation completed. Token: `{agent}`. */
  subAgentFinished: string;
  /** The row's line once the parent cancelled a delegated task. Token: `{agent}`. */
  subAgentCancelled: string;
  /** The row's line for a task still open when the run ended. Token: `{agent}`. */
  subAgentUnfinished: string;
  /**
   * The row's line for a delegation that failed and named no agent.
   *
   * A fallback only: `SUBAGENT_ERROR` carries a required `message`, which the
   * server fills with the sub-agent's name and nothing else, and that text is
   * what the row shows. This covers a server that sent an empty one.
   */
  subAgentFailed: string;
  /** `aria-label` of the region holding the sub-agent's own tool calls. */
  subAgentSteps: string;
  /** `aria-label` of the group holding a running task's controls. */
  subAgentControls: string;
  /** The control that opens a field to send a running task a message. */
  subAgentSteer: string;
  /** The control that opens a field to answer the task's open question. */
  subAgentAnswer: string;
  /** The control that asks a task to stop before its next model request. */
  subAgentCancelTask: string;
  /** The same control once that request is on the stream: stop the task at once. */
  subAgentForceCancel: string;
  /**
   * The accessible name and tooltip of a running delegation's Stop, on the
   * folded row and in its panel. The panel's button shows the word `stop`; the
   * row's draws a mark alone, and is named `stop` where the sub-agent has no
   * name. Token: `{agent}`.
   */
  subAgentStop: string;
  /** The submit button of the steer or answer field. */
  subAgentSend: string;
  /** Placeholder and label of the steer field. */
  subAgentSteerPlaceholder: string;
  /** Placeholder and label of the answer field. */
  subAgentAnswerPlaceholder: string;
  /** A control that failed for a reason the user cannot act on, or a fault. */
  subAgentControlFailed: string;
  /** A control refused because the task, or its run, has already finished. */
  subAgentControlFinished: string;
  /** An answer refused because the task is no longer waiting on that question. */
  subAgentControlNotWaiting: string;
  /** A stop refused because one was already asked for this delegation. */
  subAgentControlStopping: string;
  /** A control this server cannot deliver: another process, a remote worker, or no routes. */
  subAgentControlUnavailable: string;
  /** The link from a card to the child session it started. Token: `{agent}`. */
  childSessionOpen: string;
  /** The same link while the child waits on the user. Token: `{agent}`. */
  childSessionNeedsYou: string;
  /** The breadcrumb from a child session back to its parent. Token: `{title}`. */
  parentThread: string;
  /** The breadcrumb when the thread list does not hold the parent's title. */
  parentThreadUnlisted: string;

  // ── Confirmation card ───────────────────────────────────────────────────────
  /** `aria-label` of the editable arguments field on an approval card. */
  approvalEditArgs: string;
  /** Shown when the edited arguments are not valid JSON. */
  approvalArgsInvalid: string;
  /** Shown when the edited arguments parse but are not a JSON object. */
  approvalArgsNotAnObject: string;
  // ── Approval form ───────────────────────────────────────────────────────────
  /** Opens fields over a call's arguments on an approval card. */
  approvalEditFields: string;
  /** Opens the call's arguments as JSON on an approval card. */
  approvalEditJson: string;
  /** Shown when an approval card's field holds no valid value. Token: `{field}`, its label. */
  approvalFieldInvalid: string;
  /** `aria-label` of the follow-up suggestion chips row. */
  suggestions: string;
  /** `aria-label` of a message's action row. */
  messageActions: string;
  /** The offer that floats beside a selection in the transcript. */
  quoteSelection: string;
  /** Copy this message (button `title` / `aria-label`). Its confirmation and
   * failure text are the code block's `copied` / `copyFailed`, which say the
   * same thing about the same clipboard. */
  copyMessage: string;
  /** Ask for a different answer to the same question. */
  retryMessage: string;
  /** Rate this answer as good. */
  feedbackUp: string;
  /** Rate this answer as poor. */
  feedbackDown: string;
  /** `aria-label` of the inline confirmation card. */
  confirmAction: string;
  /** Waive confirmation for this tool for the rest of the session. Token: `{tool}`. */
  confirmAlways: string;
  /** Generic confirmation prompt when a tool has no `x-confirm`. Token: `{tool}`. */
  confirmRun: string;
  /** Confirm button. */
  confirm: string;
  /** Cancel button (confirmation + delete confirm). */
  cancel: string;

  // ── Approval card (server-side tool gate) ───────────────────────────────────
  /** `aria-label` of the inline server-side-tool approval card. */
  approveAction: string;
  /** Fallback approval prompt when the interrupt carries no message. */
  approvalPrompt: string;
  /** Approve button (runs the gated server-side tool). */
  approve: string;
  /** Deny button (declines the gated server-side tool). */
  deny: string;

  // ── Question card (the `ask_user` frontend tool) ────────────────────────────
  /** `aria-label` of the inline question card. */
  askUserAction: string;
  /** Radio label for the free-text "other" choice (when custom answers are allowed). */
  otherOption: string;
  /** Placeholder for the free-text answer field. */
  answerPlaceholder: string;
  /** Submit button for the question card. */
  submit: string;

  // ── Chat-history drawer ─────────────────────────────────────────────────────
  /** Drawer heading. */
  chats: string;
  /** Empty-state line when there are no threads. */
  noConversations: string;
  /** Line in the drawer while its list is on its way, once that takes a moment. */
  threadsLoading: string;
  /** Said in the drawer when the list could not be read and no row is known. Over `tryAgain`. */
  threadsUnavailable: string;
  /** The same over the rows that are still known. */
  threadsOutdated: string;
  /** Said at a row whose rename was not made, when the server gave no reason. */
  threadRenameFailed: string;
  /** The same with the server's reason. Token: `{reason}`. */
  threadRenameRefused: string;
  /** Said at a row whose delete was not made, when the server gave no reason. */
  threadDeleteFailed: string;
  /** The same with the server's reason. Token: `{reason}`. */
  threadDeleteRefused: string;
  /** Rename row button (`title`). */
  rename: string;
  /** Rename row button `aria-label`. */
  renameConversation: string;
  /** Delete row button (`title`) + the inline-confirm action. */
  delete: string;
  /** Delete row button `aria-label`. */
  deleteConversation: string;
  /** Inline delete-confirm prompt. */
  deletePrompt: string;

  // ── Skill editor ────────────────────────────────────────────────────────────
  /** The header button and the list view's title. */
  skills: string;
  /** The row at the foot of the / palette that opens the editor. */
  manageSkills: string;
  /** The back arrow out of a full-panel view. */
  backToConversation: string;
  /** The button under the line that says such a view, or a list of conversations or runs, could not be loaded. */
  tryAgain: string;
  /** The list view's add button. */
  newSkill: string;
  /** The editor's title for a new skill. */
  newSkillTitle: string;
  /** The editor's title for an existing skill. */
  editSkillTitle: string;
  /** The title of a skill the person may only read. */
  viewSkillTitle: string;
  /** Under it: that they may not change it. */
  skillReadOnly: string;
  /** After that, where they may copy it. */
  skillCopyHint: string;
  /** Opens the new-skill form filled in from such a skill. */
  copySkill: string;
  /** On a skill that someone made for others to use. Token: `{name}`, who manages it. */
  managedBy: string;
  /** Empty-state heading. */
  noSkills: string;
  /** Empty-state explanation. Token: `{example}`. */
  noSkillsBody: string;
  /** Sends `/create-skill`: the agent drafts one onto an approval card. */
  draftSkill: string;
  /** Opens a blank editor. */
  writeSkill: string;
  /** Field label. */
  skillName: string;
  /** Under the name field. */
  skillNameHint: string;
  /** Field label. */
  skillDescription: string;
  /** Under the description field. */
  skillDescriptionHint: string;
  /** Field label. */
  skillBody: string;
  /** Under the instructions field. */
  skillBodyHint: string;
  /** The group of whose a skill is, or is to be, and of the two reach flags. */
  skillReach: string;
  /** The user-invocable flag. */
  skillInMenu: string;
  /** Under the user-invocable flag. */
  skillInMenuHint: string;
  /** The model-invocable flag. */
  skillAgentMayLoad: string;
  /** Under the model-invocable flag. */
  skillAgentMayLoadHint: string;
  /** Shown when both flags are off. */
  skillUnreachable: string;
  /** Tag on a skill that is off. */
  skillOff: string;
  /** Turns an off skill back on, in its list row. */
  turnOn: string;
  /** Turns a skill off, in the editor. */
  turnOff: string;
  /** Saves a new skill. */
  create: string;
  /** Saves an edited skill. */
  save: string;
  /** Status line after a save. Token: `{name}`. */
  skillSaved: string;
  /** Status line after turning a skill on. Token: `{name}`. */
  skillTurnedOn: string;
  /** Status line after turning a skill off. Token: `{name}`. */
  skillTurnedOff: string;
  /** Shares a personal skill, in the editor, and agrees to it in the question. */
  skillShare: string;
  /** The question before a skill is shared. Token: `{name}`. */
  skillSharePrompt: string;
  /** Under that question: who gets the skill. */
  skillShareWho: string;
  /** Under that question: what to look for. */
  skillShareCheck: string;
  /** Under that question, for a skill the agent may load on its own. */
  skillShareAgent: string;
  /** While a skill is being shared. */
  skillSharing: string;
  /** Status line after sharing a skill. Token: `{name}`. */
  skillShared: string;
  /** Shown for a refused share whose answer carried no message. */
  skillShareFailed: string;
  /** Takes a shared skill back, in the editor, and agrees to it in the question. */
  skillUnshare: string;
  /** The question before a skill is taken back. Token: `{name}`. */
  skillUnsharePrompt: string;
  /** Under that question: what happens to the skill. */
  skillUnshareWho: string;
  /** While a skill is being taken back. */
  skillUnsharing: string;
  /** Status line after taking a skill back. Token: `{name}`. */
  skillUnshared: string;
  /** Shown for a refused take back whose answer carried no message. */
  skillUnshareFailed: string;
  /** Said by Share or Stop sharing and by Turn off, which are off while the form holds changes. */
  skillMoveUnsaved: string;
  /** Said while the list loads, once that takes a moment. */
  skillsLoading: string;
  /** Shown when the list, or the panel itself, will not load. */
  skillsUnavailable: string;
  /** Shown for a refused write whose answer carried no message. */
  skillSaveFailed: string;
  /** A refused write whose form or row is no longer on screen. Tokens: `{name}`, `{reason}`. */
  skillRefusedElsewhere: string;
  /** The same for a new skill that was sent without a name. Token: `{reason}`. */
  newSkillRefusedElsewhere: string;

  // ── Routines ────────────────────────────────────────────────────────────────
  /** The routines view's title and its header control. */
  routines: string;
  /** The list's add control. */
  newRoutine: string;
  /** The form's title for a new routine. */
  newRoutineTitle: string;
  /** The form's title for an existing routine. */
  editRoutineTitle: string;
  /** Empty-state heading. */
  noRoutines: string;
  /** Empty-state text. */
  noRoutinesBody: string;
  /** Said while the list loads, once that takes a moment. */
  routinesLoading: string;
  /** Shown when the list, or the panel itself, will not load. */
  routinesUnavailable: string;
  /** Shown for a refused write whose answer carried no message. */
  routineSaveFailed: string;
  /** A refused write whose form or row is no longer on screen. Tokens: `{name}`, `{reason}`. */
  routineRefusedElsewhere: string;
  /**
   * What a refused write says for the server's `code`, such as `routineRefused:name_too_long`, in
   * place of the server's own message. Tokens: the values the server sends with it, such as `{limit}`.
   */
  [code: `routineRefused:${string}`]: string | undefined;
  /** Opens the form with the prompt taken from the conversation on screen. */
  makeRoutine: string;
  /** Name field label. */
  routineName: string;
  /** Prompt field label. */
  routinePrompt: string;
  /** Prompt field hint. */
  routinePromptHint: string;
  /** Schedule fieldset legend. */
  routineSchedule: string;
  /** The weekly schedule choice. */
  routineWeekly: string;
  /** The interval schedule choice. */
  routineInterval: string;
  /** Wall-time field label. */
  routineAt: string;
  /** Interval field label. */
  routineEvery: string;
  /** Timezone field label. */
  routineTimezone: string;
  /** Pre-approved tools fieldset legend. */
  routineTools: string;
  /** Pre-approved tools hint. */
  routineToolsHint: string;
  /** In place of the hint when the mount's tools could not be read, which is not having none. */
  routineToolsUnread: string;
  /** Tag on a destructive tool. */
  routineDestructive: string;
  /** Confirmation before granting a destructive tool. Token: `{name}`. */
  routineGrantDestructive: string;
  /** Confirms granting a destructive tool. */
  routineGrant: string;
  /** A schedule on all seven days. Token: `{time}`. */
  routineDaily: string;
  /** A schedule Monday to Friday. Token: `{time}`. */
  routineWeekdays: string;
  /** A schedule on some days. Tokens: `{days}`, `{time}`. */
  routineOnDays: string;
  /** An interval of one hour. */
  routineHourly: string;
  /** An interval of several hours. Token: `{n}`. */
  routineEveryHours: string;
  /** A schedule in a timezone not the viewer's. Tokens: `{schedule}`, `{zone}`. */
  routineInZone: string;
  /** The next firing. Token: `{time}`. */
  routineNext: string;
  /** The next firing, in the viewer's time when the routine keeps another zone. Token: `{time}`. */
  routineNextYours: string;
  /** In place of the next firing while paused. */
  routinePaused: string;
  /** Paused by the server, with its reason. Token: `{reason}`. */
  routinePausedBecause: string;
  /** Last result: never fired. */
  routineLastNever: string;
  /** Last result: the firing is still running. */
  routineLastPending: string;
  /** Last result: the firing lapsed before it ran. */
  routineLastLapsed: string;
  /** Last result: the firing finished, or the server does not say how it ended. */
  routineLastFinished: string;
  /** Last result: the firing failed. */
  routineLastFailed: string;
  /** Last result: the firing was cancelled. */
  routineLastCancelled: string;
  /** Last result: the firing ran out of time. */
  routineLastTimedOut: string;
  /** Last result: the firing stopped to ask a person, and its thread still waits. */
  routineLastWaiting: string;
  /** Last result: it fired, and the queue no longer says how it went. */
  routineLastUnknown: string;
  /** A last result with the time its firing started. Tokens: `{state}`, `{time}`. */
  routineLastAt: string;
  /** Pauses a routine. */
  pause: string;
  /** Resumes a paused routine. */
  resume: string;
  /** Fires a routine now. */
  runNow: string;
  /** Status line after a save. Token: `{name}`. */
  routineSaved: string;
  /** Status line after pausing. Token: `{name}`. */
  routinePausedStatus: string;
  /** Status line after resuming. Token: `{name}`. */
  routineResumedStatus: string;
  /** Status line after Run now. Token: `{name}`. */
  routineStarted: string;
  /** Status line when a Run now firing settles, naming its last result. Tokens: `{name}`, `{state}`. */
  routineSettled: string;
  /** Deletes a routine, after asking; shown only when the server says it can delete. */
  routineDelete: string;
  /** The question Delete asks. Token: `{name}`. */
  routineDeletePrompt: string;
  /** Under the question: what deleting leaves alone. */
  routineDeleteKept: string;
  /** While the delete is on its way. */
  routineDeleting: string;
  /** A refused delete, when the server gave no message. */
  routineDeleteFailed: string;
  /** Status line after a delete. Token: `{name}`. */
  routineDeleted: string;
  /** Title of a thread row's routine badge. Token: `{name}`. */
  routineBadge: string;

  // ── Attachments ─────────────────────────────────────────────────────────────
  /** Oversize rejection. Token: `{size}`. */
  tooLarge: string;
  /** Disallowed-type rejection. */
  fileTypeNotAllowed: string;
  /** Generic upload failure (when the error carries no message). */
  uploadFailed: string;
  /** Retry-upload button (`title`). */
  retry: string;
  /** Retry-upload button `aria-label`. */
  retryUpload: string;
  /** Remove-attachment button (`title`). */
  remove: string;
  /** Remove-attachment button `aria-label`. */
  removeAttachment: string;
  /** Line under the tray while the chat is busy, when no file can be sent. */
  filesWaitForRun: string;
  /** Line under the tray after Send with no text, while no file has finished uploading. */
  filesStillUploading: string;
  /** Line under the tray after Send with no text, when no file in it uploaded. */
  filesNotUploaded: string;

  // ── Code blocks ─────────────────────────────────────────────────────────────
  /** Label on a code block's copy button. */
  copyCode: string;
  /** Shown on the copy button after the code reached the clipboard. */
  copied: string;
  /** Shown when the clipboard was unavailable or refused the write. */
  copyFailed: string;

  // ── Checkpoint panel (continue a run) ───────────────────────────────────────
  /** Title of the checkpoint panel. */
  checkpoints: string;
  /** Empty state when no run can be continued. */
  noCheckpoints: string;
  /** Line in the panel while its runs are on their way, once that takes a moment. */
  checkpointsLoading: string;
  /** Said in the panel when the runs could not be read and none is known. Over `tryAgain`. */
  checkpointsUnavailable: string;
  /** The same over the runs that are still known. */
  checkpointsOutdated: string;
  /** Action: continue a run from its last checkpoint. */
  resumeRun: string;
  /** Action: branch a run without touching the original. */
  forkRun: string;
  /** Badge on a run that branched from another. */
  forkedRun: string;

  // ── Relative time (drawer rows) ─────────────────────────────────────────────
  /** Under a minute ago. */
  justNow: string;
  /** Minutes ago. Token: `{n}`. */
  minutesAgo: string;
  /** Hours ago. Token: `{n}`. */
  hoursAgo: string;
  /** Days ago. Token: `{n}`. */
  daysAgo: string;
  /** Weeks ago. Token: `{n}`. */
  weeksAgo: string;

  // ── Header ──────────────────────────────────────────────────────────────────
  /** The header button, and its menu, holding the controls the row has no room for. */
  moreControls: string;

  // ── Routine form fields ─────────────────────────────────────────────────────
  /** The accessible name of the routine time's hour select. */
  routineHour: string;
  /** The accessible name of the routine time's minute select. */
  routineMinute: string;

  /**
   * Note on the folded group's row: steps a reviewer model or a routine
   * approved with no one asked. Token: `{count}`.
   */
  toolGroupPreApproved: string;
  /** Line under an answer a fallback model gave, naming it. Token: `{model}`. */
  answeredByModel: string;
  /**
   * The note under every finished answer, replacing `data-answer-note`'s text
   * when not empty. Empty by default: the attribute's own text is the note.
   */
  answerNote: string;
  /** Title of a child session's report in its parent's transcript. Token: `{agent}`. */
  childReport: string;
  /** Title of a question a child session asks its parent. Token: `{agent}`. */
  childQuestion: string;
  /** The button under a long report that shows the rest of it. */
  childReportMore: string;
  /** The same button while the report is open, which cuts it again. */
  childReportLess: string;
  // ── Readable tool payloads ──────────────────────────────────────────────────
  /** The control on a tool card region that swaps its readable list for the raw JSON. */
  toolPayloadViewRaw: string;
  /** The same control while the raw JSON shows, which swaps the list back. */
  toolPayloadHideRaw: string;
  /** A true value in a tool card's readable list. */
  toolPayloadYes: string;
  /** A false value in a tool card's readable list. */
  toolPayloadNo: string;
  /** A null value in a readable list; in a tool card's, an empty string, list or object too. */
  toolPayloadEmpty: string;
  /** An empty string among the arguments a card asks about before a call runs. */
  toolPayloadEmptyText: string;
  /** An empty list among the arguments a card asks about. */
  toolPayloadEmptyList: string;
  /** An empty object among the arguments a card asks about. */
  toolPayloadEmptyObject: string;
  /** A nested array in a tool card's readable list, drawn as its length. Token: `{count}`. */
  toolPayloadItems: string;
  /** A nested object in a tool card's readable list, drawn as its key count. Token: `{count}`. */
  toolPayloadFields: string;
  /** Heads one element of an opened list of objects or lists. Tokens: `{index}`, `{count}`. */
  toolPayloadItemOf: string;
  /** On a card that asks, before View raw: the list leaves out one argument marked `x-hidden`. */
  argumentNotShown: string;
  /** The same for more than one. Token: `{count}`. */
  argumentsNotShown: string;
  // ── Connectors on the transcript ────────────────────────────────────────────
  /** The line on a connector's tool-call card naming whose tool it is. Tokens: `{name}`, `{host}`. */
  connectorProvenance: string;
  /** The same line for a connector the caller may not edit. Tokens: `{name}`, `{host}`. */
  connectorProvenanceShared: string;
  /** In a read-only connector's approval card, where the Always allow box would be. */
  approvalSharedAsks: string;
  /** In a connector's approval card, where the box would be: the tool may not always be allowed. */
  approvalToolAsks: string;
  /** The box on a connector call's approval card that stops its tool asking. Token: `{tool}`. */
  approvalAlwaysAllow: string;
  /** Shown in the box's place when its write failed; the call itself is still approved. Token: `{tool}`. */
  approvalAlwaysAllowFailed: string;
  /**
   * Drawn in place of an MCP App view a connector's tool returned, when this
   * chat does not show connector views (no sandbox proxy, or an older server).
   */
  connectorViewWithheld: string;
  /** The line above a connector's MCP App view naming whose it is. Tokens: `{name}`, `{host}`. */
  connectorViewProvenance: string;
  /** The same line for a connector the caller may not edit. Tokens: `{name}`, `{host}`. */
  connectorViewProvenanceShared: string;
  /** Under that line, the domains the view asked to connect to that the host did not allow. Token: `{domains}`. */
  connectorViewRefusedDomains: string;
  /** Drawn in place of a connector's view the caller has not connected, or must sign in to again. Token: `{name}`. */
  connectorViewSignIn: string;
  /** Prompt of the card that asks whether a connector's view may open a link. Tokens: `{name}`, `{host}`, `{linkHost}`. */
  connectorViewConfirmLink: string;
  /** Prompt of the card that asks whether a connector's view may run one of its tools; the arguments follow. Tokens: `{name}`, `{host}`, `{tool}`. */
  connectorViewConfirmTool: string;
  /** The row for a connector a run left out because the viewer has not connected it. Tokens: `{name}`, `{host}`. */
  connectorNeedsConnect: string;
  /** That row for a shared connector the viewer cannot edit, with no Connect. Token: `{name}`. */
  connectorNeedsEditor: string;
  // ── Skill scope ─────────────────────────────────────────────────────────────
  /** The skill editor row's badge for a skill whose `scope` is `"personal"`. */
  "skillScope:personal": string;
  /** The badge for `scope: "shared"`. */
  "skillScope:shared": string;
  /** The badge for any other scope value a host labels; an unlabelled one draws no badge. */
  [scope: `skillScope:${string}`]: string | undefined;
}

/** The built-in English strings — the fallback every override merges over. */
export const DEFAULT_UI_STRINGS: UiStrings = {
  // The connectors panel's text, which <ag-ui-connectors> carries alone too.
  ...DEFAULT_CONNECTORS_STRINGS,
  // The named agents panel's text, which <ag-ui-named-agents> carries alone too.
  ...DEFAULT_NAMED_AGENTS_STRINGS,
  connectorProvenance: "From {name} ({host}), your connector",
  connectorProvenanceShared: "From {name} ({host}), a shared connector",
  approvalSharedAsks: "Every call to a shared connector asks you first.",
  approvalToolAsks: "Every call to this tool asks you first.",
  approvalAlwaysAllow: "Always allow {tool}",
  approvalAlwaysAllowFailed: "Always allow {tool} was not saved, so it will ask again next time.",
  connectorViewWithheld: "This connector's app view is not shown here.",
  connectorViewProvenance: "View from {name} ({host}), your connector",
  connectorViewProvenanceShared: "View from {name} ({host}), a shared connector",
  connectorViewRefusedDomains: "This view asked to connect to {domains}; not allowed here.",
  connectorViewSignIn: "Connect {name} to see this view.",
  connectorViewConfirmLink: "{name} ({host}) wants to open a page on {linkHost}:",
  connectorViewConfirmTool: "{name} ({host}) wants to run {tool} with:",
  connectorNeedsConnect:
    "{name} ({host}) is not connected, so its tools were left out of this answer.",
  connectorNeedsEditor: "Ask an editor to connect {name}.",
  title: "Assistant",
  chatHistory: "Chat history",
  closeHistory: "Close history",
  searchConversations: "Search conversations",
  queued: "Waiting to send",
  removeQueued: 'Do not send "{text}"',
  noMatches: "No conversations match that.",
  threadsToday: "Today",
  threadsPreviousWeek: "Previous 7 days",
  threadsOlder: "Older",
  chatMoved: "Moved this panel out of the way",
  chatMinimised: "Minimised this panel",
  undo: "Undo",
  newChat: "New chat",
  collapse: "Collapse",
  expand: "Expand",
  maximize: "Maximize",
  restore: "Restore",
  expandUnread: "Expand — {count} unread",
  chatWaiting: "Waiting for you",
  toggleTheme: "Toggle theme",
  copyCode: "Copy",
  copied: "Copied",
  copyFailed: "Copy failed",
  checkpoints: "Continue a run",
  noCheckpoints: "Nothing to continue yet.",
  checkpointsLoading: "Loading runs...",
  checkpointsUnavailable: "The runs to continue could not be loaded.",
  checkpointsOutdated: "May be out of date. The list could not be refreshed.",
  resumeRun: "Resume",
  forkRun: "Fork",
  forkedRun: "branched",

  greeting: "Hello, {name}",
  greetingNoName: "Hello there",
  welcomePlace:
    "The agent is told which page you are on. You can turn that off next to the message box.",
  welcomeApproval: "When a step needs your OK, a card in the chat asks you for it.",
  welcomeStop: "Stop ends an answer. It does not undo what is already done.",
  welcomeMark: "Ready-made",
  howItWorks: "How this works",
  howItWorksLoading: "Loading...",
  howItWorksUnavailable: "How this works could not be loaded.",
  howItWorksSkills: "Ready-made instructions for tasks you do often.",
  howItWorksRoutines: "Questions the agent answers by itself, at the times you choose.",
  widgets: "Widgets",
  howItWorksWidgets:
    'Charts and tables you keep outside the chat. Where an answer has a "Save as a widget" button, use it to make one.',
  howItWorksConnectors:
    "Other tools the agent may use, such as your issue tracker or wiki. You choose what it may do there.",
  howItWorksOpen: "Open",
  conversation: "Conversation",
  jumpToLatest: "Jump to latest",
  announceResponding: "Assistant is responding",
  announceAnswerReady: "Assistant answered",
  announceAwaitingDecision: "Waiting for your approval: {count}",
  announceAwaitingAnswer: "A question is waiting for your answer",
  announceStopped: "Response stopped",
  announceFailed: "The response failed",
  thinking: "Assistant is thinking...",
  stillWorking: "Still working",
  thoughts: "Thoughts",
  thoughtFor: "Thought for {seconds}s",
  roundLimitReached: "The agent stopped at its limit of {n} steps.",
  continueRun: "Continue",
  stopped: "⏹ Stopped",
  connectionLost: "Connection lost",
  runErrorFailed: "The response failed. Try again in a moment.",
  runErrorTimedOut: "The response took too long and was stopped.",
  runErrorInterrupted: "The response was interrupted before it finished.",
  runErrorStalled: "The response stopped arriving.",
  runErrorServer: "The server ran into a problem. Try again in a moment.",
  runErrorUnreachable: "Could not reach the server. Check your connection and try again.",
  runErrorDisconnected:
    "The connection was lost before the answer was finished. Check your connection and try again.",
  runErrorNewChat: "Start a new conversation",
  usageBoth: "{input} in · {output} out tokens",
  usageInput: "{input} in tokens",
  usageOutput: "{output} out tokens",
  callNotFinished:
    "Not finished: the run ended or moved on before this tool call returned a result.",
  declinedAction: "User declined the action.",
  confirmCheckFailed:
    "Not run: the check that decides whether this action needs the user's confirmation failed.",
  navigating: "Navigating...",
  historyReplaced:
    "The server replaced this conversation's history. Reload to see the updated transcript.",
  chartUndrawable: "A chart could not be drawn from the data sent, so it was removed.",
  historyCompacted: "Earlier turns condensed to fit the context window ({count} removed)",
  usingSkill: "Using skill {name}",
  readingGuide: "Reading the guide {name}",
  enqueuedMessages: "Added during the run",
  citations: "Sources ({count})",
  citationDocument: "Document",
  mcpAppUnsupported: "An app view can't be shown here: {uri}",
  mcpAppLoading: "Loading the app view...",
  modelFileImage: "Image made by the assistant",
  modelFileDownload: "Download",
  modelFileDownloadLabel: "Download {name}",
  modelFileUploaded: "A file kept by the model's provider, which can't be shown here",
  modelFileRemoved: "A file was here and has been removed",
  modelFileUnreadable: "A file from the assistant couldn't be read",
  mcpAppExitFullscreen: "Exit full screen",
  mcpAppConfirmMessage: "This app wants to send this message for you:",
  mcpAppConfirmTool: "This app wants to run “{tool}”",
  runInterrupted: "The previous response didn’t finish — the page changed before it arrived.",
  pageMoved:
    "The page changed since you last looked at it. Call read_page to see the current page, then retry.",
  attachmentsStillUploading: "Not in this message: files that were still uploading ({n}).",
  notConnected: "This chat isn’t connected to an agent, so the message wasn’t sent.",
  continueNeedsTurn: "Type the next turn in the composer first, then pick a run to continue.",
  continueWhileRunning: "Wait for the current answer or stop it, then pick a run to continue.",
  continueWhileLoading: "Wait for the conversation to finish loading, then pick a run to continue.",
  resumeUnavailable:
    "That run can't be resumed any more. Fork it to continue from there in a new conversation.",
  conversationNotLoaded:
    "The conversation couldn't be loaded from the server, so nothing was sent. Try again.",
  conversationLoading: "Loading conversation...",
  conversationUnavailable:
    "This conversation couldn't be loaded. You can send a message once it has loaded.",
  conversationOutdated:
    "This conversation couldn't be loaded, so newer messages may be missing here. You can send a message once it has loaded.",
  conversationTryAgain: "Try again",
  skillNeeds: "“{title}” needs {fields} — fill it in below, then send.",
  mentionsFailed: "The search failed. Keep typing to try again.",
  mentionsNone: "No matches",
  mentionsSearching: "Searching...",

  message: "Message",
  inputPlaceholder: "Ask anything...",
  send: "Send",
  stop: "Stop",
  stopping: "Stopping",
  composerCount: "{count} / {max}",
  composerTooLong: "Shorten the message to {max} characters to send it.",
  attachFiles: "Attach files",
  recordVoice: "Record voice",
  stopRecording: "Stop recording",
  transcribing: "Transcribing...",
  transcriptionFailed: "Transcription failed",
  microphoneUnavailable:
    "The microphone could not be used. Allow it for this page, then try again.",
  recordingLimit: "Stopped at the {n}-minute limit — transcribing what was recorded.",
  placeShared: "The agent is told you are on {label}",
  placeWithheld: "{label} is not sent with your next message",
  placeStopSharing: "Stop sharing this page",
  placeShareAgain: "Share this page again",
  referenceShared: "The agent is told you are asking about {title}",
  referenceInclude: "What the agent looks at",
  referenceBoth: "Widget and data",
  referenceWidget: "Widget only",
  referenceData: "Data only",
  referenceRemove: "Stop asking about {title}",

  toolPreparing: "preparing...",
  toolPreparingForm: "Preparing a form",
  toolRunning: "running...",
  toolDeferred: "waiting for you",
  toolHeld: "waiting for the others",
  toolDone: "✓ done",
  toolError: "⚠ error",
  toolDeclined: "⊘ declined",
  toolInterrupted: "◌ not finished",
  toolStopping: "Finishing its last step",
  resizePanel: "Resize the chat panel",
  sheetHandle: "Resize panel",
  decisionApproved: "approved by you",
  decisionDeclined: "declined by you",
  answeredByReviewer: "Approved by a reviewer model",
  answeredByRoutine: "Approved by a routine",
  argumentsLabel: "Arguments",
  resultLabel: "Result",
  errorLabel: "Error",
  declinedLabel: "Declined",
  interruptedLabel: "Not finished",
  details: "Details",

  toolGroupSteps: "{count} steps",
  toolGroupWorking: "Working through {count} steps",
  toolGroupWorked: "Worked through {count} steps",
  toolGroupWaiting: "{count} waiting for you",
  toolGroupFailed: "{count} failed",
  toolGroupDeclined: "{count} declined",
  toolGroupInterrupted: "{count} not finished",
  toolStepRepeat: "({n})",

  subAgentWorking: "Working...",
  subAgentDelegatedTo: "Delegated to {agent}",
  subAgentFinished: "{agent} finished",
  subAgentCancelled: "{agent} was cancelled",
  subAgentUnfinished: "{agent} was still running when the run ended",
  subAgentFailed: "The sub-agent failed",
  subAgentSteps: "Steps the sub-agent took",
  subAgentControls: "Task controls",
  subAgentSteer: "Steer",
  subAgentAnswer: "Answer",
  subAgentCancelTask: "Cancel",
  subAgentForceCancel: "Stop now",
  subAgentStop: "Stop {agent}",
  subAgentSend: "Send",
  subAgentSteerPlaceholder: "Tell the task what to change",
  subAgentAnswerPlaceholder: "Your answer",
  subAgentControlFailed: "Couldn't reach the task. Try again.",
  subAgentControlFinished: "The task has already finished.",
  subAgentControlNotWaiting: "The task is no longer waiting on that question.",
  subAgentControlStopping: "The task is already stopping.",
  subAgentControlUnavailable: "This task can't be controlled from here.",
  childSessionOpen: "Open the {agent} task",
  childSessionNeedsYou: "The {agent} task needs you",
  parentThread: "From {title}",
  parentThreadUnlisted: "From the conversation that started this one",

  approvalEditArgs: "Edit the arguments before approving",
  approvalArgsInvalid: "That is not valid JSON, so nothing was sent.",
  approvalArgsNotAnObject: "Arguments have to be a JSON object.",
  approvalEditFields: "Edit",
  approvalEditJson: "Edit as JSON",
  approvalFieldInvalid: "{field} needs a valid value, so nothing was sent.",
  suggestions: "Suggested follow-ups",
  messageActions: "Message actions",
  quoteSelection: "Quote",
  copyMessage: "Copy message",
  retryMessage: "Try again",
  feedbackUp: "Good answer",
  feedbackDown: "Poor answer",
  confirmAction: "Confirm action",
  confirmAlways: "Always allow",
  confirmRun: "Run “{tool}”?",
  confirm: "Confirm",
  cancel: "Cancel",

  approveAction: "Approve action",
  approvalPrompt: "Approve this action?",
  approve: "Approve",
  deny: "Deny",

  askUserAction: "Question",
  otherOption: "Other...",
  answerPlaceholder: "Type your answer...",
  submit: "Submit",

  chats: "Chats",
  noConversations: "No conversations yet.",
  threadsLoading: "Loading conversations...",
  threadsUnavailable: "Conversations could not be loaded.",
  threadsOutdated: "May be out of date. The list could not be refreshed.",
  threadRenameFailed: "This conversation could not be renamed.",
  threadRenameRefused: "This conversation could not be renamed: {reason}",
  threadDeleteFailed: "This conversation could not be deleted.",
  threadDeleteRefused: "This conversation could not be deleted: {reason}",
  rename: "Rename",
  renameConversation: "Rename conversation",
  delete: "Delete",
  deleteConversation: "Delete conversation",
  deletePrompt: "Delete?",

  skills: "Skills",
  manageSkills: "Manage skills",
  backToConversation: "Back to the conversation",
  tryAgain: "Try again",
  newSkill: "New skill",
  newSkillTitle: "New skill",
  editSkillTitle: "Edit skill",
  viewSkillTitle: "View skill",
  skillReadOnly: "You can use this skill, but not change it.",
  skillCopyHint: "Copy it to make one of your own that you can change.",
  copySkill: "Copy as my own",
  managedBy: "Managed by {name}",
  noSkills: "No skills yet",
  noSkillsBody:
    "A skill is a set of instructions you or the agent can call up by name, like {example}.",
  draftSkill: "Draft one with the agent",
  writeSkill: "Write it yourself",
  skillName: "Name",
  skillNameHint: "Lowercase words joined by hyphens. It is what you type after /.",
  skillDescription: "Description",
  skillDescriptionHint:
    "The agent reads only this until it loads the skill, so say when to use it.",
  skillBody: "Instructions",
  skillBodyHint: "Markdown. A skill grants no tools: approvals still apply.",
  skillReach: "Who can use it",
  skillInMenu: "In the / menu",
  skillInMenuHint: "You pick it from the palette.",
  skillAgentMayLoad: "Agent may load it on its own",
  skillAgentMayLoadHint: "When the description matches the request.",
  skillUnreachable:
    "With both off nobody can reach this skill. Turn it off instead if that is the intent.",
  skillOff: "Off",
  turnOn: "Turn on",
  turnOff: "Turn off",
  create: "Create",
  save: "Save",
  skillSaved: "Saved /{name}",
  skillTurnedOn: "/{name} is on again",
  skillTurnedOff: "/{name} is off",
  skillShare: "Share",
  skillSharePrompt: "Share /{name}?",
  skillShareWho:
    "Everyone who sees the shared skills here can use it, and can have the agent repeat its instructions.",
  skillShareCheck: "Check the instructions for private details first.",
  skillShareAgent: "The agent may also load it on its own for any of them.",
  skillSharing: "Sharing...",
  skillShared: "/{name} is shared",
  skillShareFailed: "The skill could not be shared.",
  skillUnshare: "Stop sharing",
  skillUnsharePrompt: "Stop sharing /{name}?",
  skillUnshareWho:
    "Everyone else loses it, and it returns to the person who made it. If that is not you, it leaves your list.",
  skillUnsharing: "Taking it back...",
  skillUnshared: "/{name} is no longer shared",
  skillUnshareFailed: "The skill could not be taken back.",
  skillMoveUnsaved: "Save your changes first. This applies to the skill as it is saved.",
  skillsLoading: "Loading skills...",
  skillsUnavailable: "Skills could not be loaded.",
  skillSaveFailed: "The skill could not be saved.",
  skillRefusedElsewhere: "/{name}: {reason}",
  newSkillRefusedElsewhere: "New skill: {reason}",

  routines: "Routines",
  newRoutine: "New routine",
  newRoutineTitle: "New routine",
  editRoutineTitle: "Edit routine",
  noRoutines: "No routines yet",
  noRoutinesBody:
    "A routine asks the agent the same thing on a schedule. Each run is a conversation of its own.",
  routinesLoading: "Loading routines...",
  routinesUnavailable: "Routines could not be loaded.",
  routineSaveFailed: "The routine could not be saved.",
  routineRefusedElsewhere: "{name}: {reason}",
  makeRoutine: "Make this a routine",
  routineName: "Name",
  routinePrompt: "Prompt",
  routinePromptHint: "What the agent is asked each time the routine runs.",
  routineSchedule: "When it runs",
  routineWeekly: "On days of the week",
  routineInterval: "Every few hours",
  routineAt: "At",
  routineEvery: "Every (hours)",
  routineTimezone: "Timezone",
  routineTools: "Pre-approved tools",
  routineToolsHint: "A run uses these without asking. Every other tool still waits for you.",
  routineToolsUnread: "This agent's tools could not be read, so none can be added here.",
  routineDestructive: "Destructive",
  routineGrantDestructive:
    "{name} is destructive: every run may use it without asking you. Grant it anyway?",
  routineGrant: "Grant",
  routineDaily: "Every day at {time}",
  routineWeekdays: "Weekdays at {time}",
  routineOnDays: "{days} at {time}",
  routineHourly: "Every hour",
  routineEveryHours: "Every {n} hours",
  routineInZone: "{schedule} ({zone})",
  routineNext: "Next {time}",
  routineNextYours: "Next {time}, your time",
  routinePaused: "Paused",
  routinePausedBecause: "Paused: {reason}",
  routineLastNever: "Not run yet",
  routineLastPending: "Running",
  routineLastLapsed: "Lapsed",
  routineLastFinished: "Finished",
  routineLastFailed: "Failed",
  routineLastCancelled: "Cancelled",
  routineLastTimedOut: "Timed out",
  routineLastWaiting: "Waiting for an answer",
  routineLastUnknown: "Ran",
  routineLastAt: "{state}, {time}",
  pause: "Pause",
  resume: "Resume",
  runNow: "Run now",
  routineSaved: "Saved {name}",
  routinePausedStatus: "{name} is paused",
  routineResumedStatus: "{name} is on again",
  routineStarted: "{name} is running",
  routineSettled: "{name}: {state}",
  routineDelete: "Delete",
  routineDeletePrompt: "Delete {name}?",
  routineDeleteKept: "The conversations it started are kept.",
  routineDeleting: "Deleting...",
  routineDeleteFailed: "The routine could not be deleted.",
  routineDeleted: "Deleted {name}",
  routineBadge: "Run by the routine {name}",

  tooLarge: "Too large (max {size})",
  fileTypeNotAllowed: "File type not allowed",
  uploadFailed: "upload failed",
  retry: "Retry",
  retryUpload: "Retry upload",
  remove: "Remove",
  removeAttachment: "Remove attachment",
  filesWaitForRun: "Files stay here for now. Send them when the chat has finished.",
  filesStillUploading: "Wait for the upload to finish, then send.",
  filesNotUploaded: "Files that did not upload can't be sent.",

  justNow: "just now",
  minutesAgo: "{n}m ago",
  hoursAgo: "{n}h ago",
  daysAgo: "{n}d ago",
  weeksAgo: "{n}w ago",

  moreControls: "More",

  routineHour: "Hour",
  routineMinute: "Minute",

  toolGroupPreApproved: "{count} pre-approved",
  answeredByModel: "Answered by {model}",
  answerNote: "",
  childReport: "Report from {agent}",
  childQuestion: "Question from {agent}",
  childReportMore: "Show more",
  childReportLess: "Show less",
  toolPayloadViewRaw: "View raw",
  toolPayloadHideRaw: "Hide raw",
  toolPayloadYes: "Yes",
  toolPayloadNo: "No",
  toolPayloadEmpty: "None",
  toolPayloadEmptyText: "Empty text",
  toolPayloadEmptyList: "Empty list",
  toolPayloadEmptyObject: "Empty object",
  toolPayloadItems: "Items ({count})",
  toolPayloadFields: "Fields ({count})",
  toolPayloadItemOf: "{index} of {count}",
  argumentNotShown: "1 argument is not shown",
  argumentsNotShown: "{count} arguments are not shown",
  "skillScope:personal": "Personal",
  "skillScope:shared": "Company",
};

/**
 * Merge a partial set of overrides over {@link DEFAULT_UI_STRINGS}, yielding a
 * complete {@link UiStrings}. Keys whose override is `undefined` keep the
 * default (so a `data-strings` JSON with only a few keys — or a property carrying
 * explicit `undefined` — leaves the rest English).
 */
export function mergeUiStrings(overrides: Partial<UiStrings>): UiStrings {
  const merged: UiStrings = { ...DEFAULT_UI_STRINGS };
  for (const key of Object.keys(overrides) as (keyof UiStrings)[]) {
    const value = overrides[key];
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged;
}
