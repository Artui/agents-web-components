import {
  AbstractAgent,
  type AgentSubscriber,
  buildResumeArray,
  type RunAgentParameters,
  randomUUID,
} from "@ag-ui/client";
import {
  type Context,
  contentToText,
  type Interrupt,
  type Message,
  type ResumeEntry,
  type TokenUsage,
  type Tool,
} from "@ag-ui/core";
import { MAX_TOOL_ROUNDS, TOOL_OUTCOME } from "../constants.js";
import { type AttachmentRef, messageAttachments } from "./attachment.js";
import { ConnectionLostError } from "./connection_lost_error.js";
import { DetachedHttpAgent } from "./detached_http_agent.js";
import { DisconnectedStreamError } from "./disconnected_stream_error.js";
import { type MentionRef, messageMentions } from "./mention.js";
import type { SendMessageOptions } from "./send_message_options.js";
import { StalledStreamError } from "./stalled_stream_error.js";
import type { ToolOutcome } from "./tool_outcome.js";
import { UnreachableServerError } from "./unreachable_server_error.js";
import { type UserTurn, userTurn } from "./user_turn.js";
import { answerUnansweredCalls, toolCallIds } from "./utils.js";

/**
 * How long a round refused by a run this client followed to its end waits before
 * it is sent once more: the server releases the claim right after it logs the
 * run's end, so this covers that gap and a replay's poll, not a run still going.
 */
const RELEASE_RETRY_MS = 250;

/**
 * How long a round waits for a run the person stopped. django-ag-ui acts on a cancel at its next
 * lease renewal, ten seconds on, and a run whose worker died lets go once its lease lapses, at thirty.
 */
const STOPPED_WAIT_MS = 30_000;

/** The longest pause between two asks in that wait, which start {@link RELEASE_RETRY_MS} apart and double. */
const STOPPED_RETRY_MAX_MS = 2_000;

/** The type of an event that writes to the conversation, a snapshot of it aside. */
const MESSAGE_EVENT = /^(TEXT_MESSAGE|TOOL_CALL|REASONING|ACTIVITY)_/;

/** A tool call surfaced to the host by {@link AgUiClient}. */
export interface AgUiToolCall {
  readonly id: string;
  readonly name: string;
  readonly args: Record<string, unknown>;
  /**
   * The `metadata` its `TOOL_CALL_START` carried, unread: a conforming server names a
   * connector's call there (`connector`, a WC contract key). Absent when the start carried none.
   */
  readonly metadata?: unknown;
}

/** A tool call the agent has named and is still writing the arguments of. */
export type AgUiToolCallStart = Omit<AgUiToolCall, "args">;

/**
 * Which message an answer surfaced by {@link AgUiClient} is, as the stream
 * named it.
 */
export interface AgUiMessageIds {
  /** The id the message streamed under, on its `TEXT_MESSAGE_START`/`END`. */
  readonly messageId: string;
  /**
   * The run that streamed it, as that run's `RUN_STARTED` declared it.
   *
   * Absent when no `RUN_STARTED` was seen. `@ag-ui/client` 1.0 rejects a
   * stream whose first event is anything else, so over a real agent this is
   * always present; nothing else names the run the server recorded, so
   * nothing is substituted when it is not.
   *
   * Text a sub-agent streams through the parent run carries the parent's run
   * id: that is the stream it arrived on, and the delegation's
   * `subagentRunId` names the child's work rather than a run the answer is
   * recorded under.
   */
  readonly runId?: string;
}

/** The result of executing a frontend tool, destined for a tool-result message. */
export interface ToolExecution {
  /** String content for the AG-UI tool-result message. */
  content: string;
  /** Present when the handler failed; surfaced for logging. */
  error?: string;
  /**
   * How the call ended, in the same vocabulary a server states on
   * `TOOL_CALL_RESULT`. Omit for a success -- absent *is* success, here for the
   * same reason it is on the wire.
   *
   * Distinct from {@link error}, which is a *message* and only exists for the
   * one failure shape that produces one. A refusal has no error and is still
   * not a success, and that is the case this field exists for.
   */
  outcome?: ToolOutcome;
  /**
   * When `true`, a navigating tool triggered a page reload. The loop stops
   * without appending a result — the result is supplied after the next mount
   * (see the resume path). Mutually exclusive with a usable `content`.
   */
  halt?: boolean;
}

/**
 * Executes a frontend tool call.
 *
 * Returns the {@link ToolExecution} to post back to the agent, or `null` when
 * there is nothing to post: the call is not a frontend tool the host owns (a
 * server-side tool the server already executed, which the client must not
 * re-run), or its run was stopped or handed over while the call waited. A
 * stopped call is left unanswered here, like the calls after it in the round,
 * and the next request answers it as not finished.
 */
export type ExecuteTool = (call: AgUiToolCall) => Promise<ToolExecution | null>;

/**
 * One user decision for a server-side-tool approval interrupt. Structurally
 * matches `@ag-ui/client`'s (non-exported) `ResumeResponse`, the payload
 * {@link buildResumeArray} turns into a `ResumeEntry`: `resolved` approves (with
 * an optional `payload`, e.g. `{ approved: true }`), `cancelled` denies.
 */
export type InterruptResponse = { status: "resolved"; payload?: unknown } | { status: "cancelled" };

/**
 * Resolves the approval interrupts a run finished on, keyed by interrupt id.
 *
 * A gated server-side tool defers instead of executing, so the run finishes on
 * an interrupt outcome; the host collects one decision per interrupt and the
 * loop resumes with the answers. Omit for agents that never gate server-side
 * tools — an unresolved interrupt then ends the loop.
 */
export type ResolveInterrupts = (
  interrupts: readonly Interrupt[],
) => Promise<Record<string, InterruptResponse>>;

/**
 * Callbacks the {@link AgUiClient} invokes as a run progresses. The host
 * (the `<ag-ui-chat>` element) implements these to render streaming text and
 * tool activity into the chat.
 */
export interface AgUiClientHandlers {
  /** A request is about to go out. `joined` when it is for a run that had started before it. */
  onRunStart(joined: boolean): void;
  /**
   * The interaction takes up a run that had started before it: one it joins, or one parked on
   * approvals before this page loaded. Called before anything can end it, as a Stop does while
   * the person decides, when no {@link onRunStart} follows. `holder` is the run a refused start
   * named, where that one is joined in place of what was asked for. Optional, as a host's own
   * table predates it.
   */
  onTakesUp?(holder?: string): void;
  /**
   * The server said the round's run started, and under which id. {@link onTakesUp} says before it
   * when that is a run that had started before. Optional, as {@link onStreamEvent} is.
   */
  onRunStarted?(runId: string): void;
  /**
   * Fired for every event of the run's stream, before the callback for that
   * event, with its `type`. Some have no callback of their own, a tool call's
   * streaming arguments among them, so this is what says the stream is alive.
   * Optional, so a host table written before it still type-checks.
   */
  onStreamEvent?(type: string): void;
  /** Fired on every streamed token; `buffer` is the full text so far. */
  onTextDelta(buffer: string): void;
  /**
   * Fired when the assistant message completes; `buffer` is the final text,
   * and `message` names it as the stream did. `citations` is the end event's
   * `metadata.citations` as it arrived (django-ag-ui 0.90.0 and later), unread:
   * the transcript narrows it against `buffer`, which its offsets index.
   * `metadata` is the end event's whole `metadata`, unread, for the model that answered.
   */
  onTextEnd(buffer: string, message: AgUiMessageIds, citations?: unknown, metadata?: unknown): void;
  /**
   * Fired when the agent starts a tool call, before its arguments arrive. {@link onToolCall}
   * follows with the same id once they are complete, and never does when the run ends first: a
   * call that only started has not run. Not fired for a sub-agent's call. Optional, as a host's
   * own table predates it.
   */
  onToolCallStart?(call: AgUiToolCallStart): void;
  /** Fired when the agent finishes calling a tool (server- or frontend-side). */
  onToolCall(call: AgUiToolCall): void;
  /**
   * Fired when a server-side tool's result streams back (AG-UI's
   * `TOOL_CALL_RESULT`). Frontend tools don't emit this — the client supplies
   * their result itself — so this is the channel for server-executed output.
   *
   * `outcome` is the `outcome` key of the event's `metadata`, forwarded raw.
   * It is `unknown` rather than {@link ToolOutcome} because metadata is open by
   * key: the protocol declares the object and validates nothing inside it, so
   * neither can this signature honestly claim to. Read it with
   * `toolStatusFromOutcome`, which treats `undefined` and anything unrecognised
   * as a success.
   *
   * Only the metadata is read. A server written against `@ag-ui/client` 0.x
   * states the outcome at the top level of the event, and 1.0 strips that key
   * before any subscriber runs, so from such a server this is `undefined` and
   * the card settles as done.
   *
   * `answeredBy` is the metadata's `answered_by` key, forwarded raw the same
   * way: who approved the call when no person was asked (`reviewer:<model>`,
   * `routine:<id>`), which the card reads and shows. Display only.
   */
  onToolResult(toolCallId: string, content: string, outcome?: unknown, answeredBy?: unknown): void;
  /**
   * Fired for AG-UI activity events — ambient notices about what the *run* did,
   * as opposed to work the agent asked for. a conforming server emits one with
   * `activityType: "compaction"` when it condensed the history.
   */
  onActivity(activityType: string, content: unknown, messageId: string): void;
  /**
   * An activity's content changed in place — a snapshot re-sent under the same
   * `messageId` with `replace`, or an `ACTIVITY_DELTA` whose JSON patch
   * `@ag-ui/client` has already applied.
   *
   * Reported after the client has updated its own message, so `content` is the
   * result rather than the instruction. That is the whole reason this is a
   * separate callback: the raw delta event fires *before* the patch lands, and
   * a subscriber acting on it would redraw from stale content.
   */
  onActivityChanged(messageId: string, activityType: string, content: unknown): void;
  /** Fired when a reasoning model starts emitting its chain-of-thought. */
  onReasoningStart(): void;
  /**
   * Fired on every reasoning token, and once more when the block ends.
   *
   * ``buffer`` is the text accumulated so far, the token that triggered the
   * call included, so the final call repeats the last one. Render the buffer
   * wholesale rather than appending it.
   */
  onReasoningDelta(buffer: string): void;
  /** Fired when the reasoning block ends (before the answer text streams). */
  onReasoningEnd(): void;
  onRunEnd(): void;
  /**
   * The server replaced the whole conversation with `MESSAGES_SNAPSHOT`.
   *
   * `@ag-ui/client` applies the event before any subscriber sees it, so by the
   * time this fires `agent.messages` **is** the server's list -- and the run
   * loop persists `agent.messages`. The replacement therefore reaches the
   * conversation store whatever the host does; this hook exists so the host can
   * stop that being invisible.
   *
   * `authoritative` is true for the first snapshot of a reattach
   * ({@link AgUiClient.reattach}): the server's replay opens with the
   * conversation as it stands, which the host draws in place of its own, since
   * nothing of the run it joins is on screen yet.
   */
  onMessagesSnapshot(messages: readonly Message[], authoritative: boolean): void;
  /**
   * The server refused a {@link AgUiClient.send} because another run holds the
   * thread (a `409`), and the client is reattaching to that run instead.
   * `content`, `attachments` and `mentions` are the refused turn's, the turn
   * already taken back out of the history, for the host to send again once that
   * run has ended.
   *
   * Also for a question asked again through {@link AgUiClient.resume}, or refused
   * in a later round, once the joined run's snapshot shows that the server does
   * not hold it. When drawing that snapshot stops the run, the question goes back
   * to the end of the history instead, one already handed back included.
   */
  onTurnRefused?(
    content: string,
    attachments: readonly AttachmentRef[],
    mentions: readonly MentionRef[],
  ): void;
  /**
   * The agent sent a `CUSTOM` event.
   *
   * Forwarded whole and uninterpreted: `name` is an open string the protocol
   * does not enumerate, so a client that decided which names were legal would
   * be the thing the open field exists to avoid.
   */
  onCustomEvent(name: string, value: unknown): void;
  /**
   * A delegated sub-agent started, inside the run.
   *
   * The protocol's own event, unlike the steps that follow it on
   * {@link SUBAGENT_CUSTOM_NAME}. `parentToolCallId` links the delegation to the
   * `delegate_task` call that spawned it -- the field AG-UI provides for the
   * "agents as tools" shape -- and is `null` when the server did not send one,
   * which a host reads as a delegation it has nothing to attach to.
   *
   * `subagentRunId` names the child run and is the only id the two closing
   * events carry, so a host that wants to close what it opened has to remember
   * the pairing.
   */
  onSubAgentStarted(subagentRunId: string, name: string, parentToolCallId: string | null): void;
  /** The delegation named by `subagentRunId` completed. */
  onSubAgentFinished(subagentRunId: string): void;
  /**
   * The delegation named by `subagentRunId` closed on `SUBAGENT_ERROR`.
   *
   * `message` is server text and required by the protocol, but it is not an
   * exception's words: a conforming server (django-ag-ui does) sends only which sub-agent failed, on the
   * same reasoning that redacts a `RUN_ERROR`. Render it as text, never as
   * markup. `code` is the event's optional code, `null` when absent: under task
   * control `cancelled` (the parent stopped the task) and `unfinished` (the run
   * ended while it was open) close a delegation whose child did not fail.
   */
  onSubAgentError(subagentRunId: string, message: string, code: string | null): void;
  /**
   * The run failed. `runError` is present when the failure was a `RUN_ERROR`
   * event, carrying its `code` if the server sent one, and when a run POST was
   * refused (non-2xx), carrying its `status` and a JSON body's string `code`;
   * `message` is then the body's `error` when that is a string. A stream that
   * stalled has the code `stalled`, a request with no answer `unreachable`, and a
   * stream or connection lost before the run ended `disconnected`. Any other thrown
   * error passes only the message.
   */
  onError(message: string, runError?: RunErrorInfo): void;
  /**
   * A round finished carrying token `usage`, one entry per provider and model.
   * Optional, so a host table written before it still type-checks.
   */
  onUsage?(usage: readonly TokenUsage[]): void;
  /**
   * Fired when the run was stopped: the user cancelled it ({@link AgUiClient.cancel}),
   * or the server ended it with a `RUN_FINISHED` whose outcome is `cancelled` --
   * the deliberate-stop sibling of `onError`. Partial assistant text already
   * streamed stays valid, so the host keeps the bubble and shows a stopped
   * affordance rather than an error. `onSettled` still follows.
   */
  onCancelled(): void;
  /**
   * Fired when the run used its last allowed round and that round's page tools
   * have run, so their results are in the history and no request carries them.
   * `limit` is {@link AgUiClientConfig.maxToolRounds} as the client reads it.
   * {@link AgUiClient.resume} goes on from there. `onSettled` still follows.
   * Optional, so a host table written before it still type-checks.
   */
  onRoundLimit?(limit: number): void;
  /**
   * Fired exactly once when the interaction settles, however the run loop ended
   * — server-only round, rounds exhausted, cancellation, or error. The terminal
   * guarantee that the UI returns to rest.
   */
  onSettled(): void;
}

/**
 * What {@link AgUiClientHandlers.onError} is told about a `RUN_ERROR` event, or
 * about a non-2xx run POST.
 */
export interface RunErrorInfo {
  /** The event's or the body's machine-readable code; the protocol defines no vocabulary. */
  readonly code?: string;
  /** The HTTP status of a run POST the server refused, coded body or not. */
  readonly status?: number;
  /**
   * Set where the message is already the chat's own words for the failure, so the bubble shows
   * it in place of the code's string. It is not carried into {@link RunErrorDetail}.
   */
  readonly worded?: boolean;
}

/**
 * A run started for a host action rather than a typed turn: what
 * {@link AgUiClient.run} and `AgUiChat.run` take.
 */
export interface AgUiRunRequest {
  /**
   * Sent as the first request's `RunAgentInput.forwardedProps`, and on no later
   * round. A client built with {@link AgUiClientConfig.detach} adds its
   * `detach: true` here, and sends that alone on the later rounds.
   */
  readonly forwardedProps: Readonly<Record<string, unknown>>;
  /** Sent as the first request's `RunAgentInput.runId`; later rounds mint their own. */
  readonly runId?: string;
  /**
   * The user turn the server builds from `forwardedProps` and stores. Not sent
   * with the first request; kept in the history from its `RUN_STARTED` on.
   */
  readonly message?: { readonly id: string; readonly content: string };
}

/** A {@link AgUiClient.run} request, and who hears that its first round started. */
interface Action {
  readonly request?: AgUiRunRequest;
  readonly onStarted: (() => void) | undefined;
  /**
   * A run the server parked on these interrupts before this page loaded. Asked
   * once, however many times the loop is entered, so a retried request carries
   * the same answers rather than asking the person again.
   */
  readonly parked?: {
    readonly interrupts: readonly Interrupt[];
    /** The person's answers, or `null` with no resolver to ask. */
    readonly answers: () => Promise<Readonly<Record<string, InterruptResponse>> | null>;
  };
}

/**
 * Provider of the per-run frontend tool catalog and context. Both are read
 * fresh on every {@link AgUiClient.send} so the catalog reflects the current
 * page state.
 */
export interface AgUiRunInputs {
  getTools?: () => Tool[];
  getContext?: () => Context[];
}

export interface AgUiClientConfig extends AgUiRunInputs {
  /** The AG-UI agent to drive. Injected so it can be faked in tests. */
  agent: AbstractAgent;
  /**
   * Asked before every request but the first for the agent to send it, and
   * every one after it, through: for an `agent` whose endpoint answers a single
   * request, as django-ag-ui's `resume/<run>/` and `fork/<run>/` do. `messages`
   * is the history so far and `started` whether a run of it began. `null` sends
   * this request through `agent` again, and asks before the next. Not asked
   * again once it has answered with an agent, which carries the history itself. A
   * rejection sends nothing, and is the interaction's error.
   */
  followUp?: (messages: readonly Message[], started: boolean) => Promise<AbstractAgent | null>;
  /**
   * Whether the first request through `agent` is itself a repeat, for a fork an earlier
   * page asked for: its `409` is {@link notLoadedMessage}, and no run to rejoin.
   */
  repeats?: boolean;
  handlers: AgUiClientHandlers;
  /** Executes frontend tool calls. Omit for server-only tool sets. */
  executeTool?: ExecuteTool;
  /**
   * Resolves server-side-tool approval interrupts. Omit when no server-side
   * tool is gated for approval — an interrupt then ends the loop unanswered.
   */
  resolveInterrupts?: ResolveInterrupts;
  /**
   * Invoked with the latest history whenever it changes, so the host can
   * persist it for durability across page reloads. Omit to keep the
   * conversation in-memory only.
   */
  onPersist?: (messages: readonly Message[]) => void;
  /**
   * Called whenever AG-UI shared state changes — a streamed `STATE_SNAPSHOT` /
   * `STATE_DELTA`, or {@link AgUiClient.setState}. `@ag-ui/client` owns applying
   * those events; this only forwards the result.
   */
  onStateChanged?: (state: Readonly<Record<string, unknown>>) => void;
  /**
   * Error text for {@link AgUiClientHandlers.onError} when a run's stream closes
   * without a terminal AG-UI event. Defaults to `"Connection lost"`; the host
   * passes its localized string.
   */
  connectionLostMessage?: string;
  /**
   * Error text when a request {@link followUp} sent through `agent` again is
   * refused with a `409`: the server holds the conversation, whose earlier
   * messages could not be read. Defaults to an English sentence; the host
   * passes its localized string.
   */
  notLoadedMessage?: string;
  /**
   * Result content for a tool call the conversation moved past without one: a
   * Stop while the stream was arriving, a round that ended on `RUN_ERROR`, a
   * call no {@link executeTool} answered, or history restored with a call still
   * open. Sent to the agent, so it says only that the call did not finish --
   * nobody refused it. Defaults to an English sentence; the host passes its
   * localized string.
   */
  unfinishedMessage?: string;
  /**
   * Result content for a server-side approval that Stop closed while it was
   * open, which the host's {@link resolveInterrupts} answers as declined.
   * Defaults to `"User declined the action."`; the host passes its localized
   * string.
   */
  declinedMessage?: string;
  /**
   * Upper bound on frontend tool-call to re-run rounds within one
   * {@link AgUiClient.send}. Defaults to {@link MAX_TOOL_ROUNDS}.
   *
   * The default suits a chat whose tools answer questions. A page-driving
   * deployment reaches it legitimately -- filling a form field by field is one
   * round each -- and is told so through {@link AgUiClientHandlers.onRoundLimit}.
   * Raise it where a turn is expected to take many small steps.
   *
   * Answers from {@link resolveInterrupts} are sent whatever the bound: a host
   * that answers in code, without a person, is not held by it while each round
   * ends in an answered approval.
   *
   * Read once, when the client is built. The bound is a property of the
   * deployment rather than of a run, so re-reading it per round would only make
   * a mid-run change possible, and a mid-run change to how long the run may
   * last is not a thing a host has any way to reason about.
   */
  maxToolRounds?: number;
  /**
   * Whether this conversation's runs ask to outlive their connection: read per
   * request, and `true` adds `detach: true` to every request's
   * `RunAgentInput.forwardedProps`, every round of a turn included, since a
   * switch away during a frontend tool's round has to leave that round running
   * too. Also what lets a `409` from a thread held by another run reattach to
   * it rather than fail. Omitted, nothing is added and a `409` is an error.
   */
  detach?: () => boolean;
  /**
   * Whether the host asked the server to stop the run a `409` names. A request that run refuses is
   * then made again until the server lets go of the thread, for up to 30 seconds, rather than
   * joining the run; after that the `409` is treated as any other. Read per refusal, and only
   * under {@link detach}. Omitted, no run is: {@link AgUiClient.cancel} alone stops nothing there.
   */
  stopping?: (runId: string) => boolean;
}

/**
 * Thin orchestration layer over an AG-UI {@link AbstractAgent}.
 *
 * Translates AG-UI's subscriber callbacks into the host's
 * {@link AgUiClientHandlers}, and appends the user message + current frontend
 * tool catalog + context to each run.
 */
export class AgUiClient {
  #agent: AbstractAgent;
  /** {@link AgUiClientConfig.followUp} until it has given its agent, then `null`. */
  #followUp: NonNullable<AgUiClientConfig["followUp"]> | null;
  /** Whether a request was made through {@link #agent}, and whether a run of one began. */
  #asked = false;
  /** Whether {@link #agent} is being asked again, for a fork the server may hold by now. */
  #repeats: boolean;
  /** Ends a wait that no request is made in, which a Stop cannot abort. */
  #stopWaiting: () => void = () => {};
  #started = false;
  readonly #onStateChanged: AgUiClientConfig["onStateChanged"];
  readonly #handlers: AgUiClientHandlers;
  readonly #getTools: () => Tool[];
  readonly #getContext: () => Context[];
  readonly #executeTool: ExecuteTool | null;
  readonly #resolveInterrupts: ResolveInterrupts | null;
  readonly #onPersist: (messages: readonly Message[]) => void;
  /**
   * Message ids the server has already closed, so a reuse can be reported. Per
   * client rather than per run — the merge happens across runs, which a per-run
   * set would miss entirely.
   */
  readonly #closedMessageIds = new Set<string>();
  readonly #connectionLostMessage: string;
  readonly #notLoadedMessage: string;
  readonly #unfinishedMessage: string;
  readonly #declinedMessage: string;
  readonly #maxToolRounds: number;
  readonly #detach: () => boolean;
  readonly #stopping: (runId: string) => boolean;
  /**
   * The run a `409` last sent this client to, so a second `409` naming the
   * same run fails instead: the replay of a run that has ended can reach its
   * end before the server lets go of the thread, and reattaching again would
   * replay it in a loop.
   */
  #rejoined: string | null = null;
  /** The last run this client read to its end, finished or failed, streamed or replayed. */
  #finished: string | null = null;
  // Set by cancel() or a server-cancelled `RUN_FINISHED`; reset as send() or
  // resume() begins, before either runs any host code. Checked by the loop so
  // a cancel between frontend-tool rounds doesn't start another round, and
  // again just before each request, so a cancel from host code the round
  // itself runs is not sent anyway.
  #cancelled = false;
  // Interrupts a Stop closed that name no tool call, so no message in the history can answer them:
  // the next request's `resume` does, until a run starts.
  #stoppedUnnamed: readonly string[] = [];
  /** The last turn {@link send} was given, until a run starts: before that the server holds no copy. */
  #untaken: UserTurn | null = null;
  /** Whether a request a stopping run refused is still being made again. */
  #waiting = false;
  // The results of calls this page ran, by call, that no run the server started was sent yet.
  readonly #unsent = new Map<string, Extract<Message, { role: "tool" }>>();

  constructor(config: AgUiClientConfig) {
    this.#agent = config.agent;
    this.#followUp = config.followUp ?? null;
    this.#repeats = config.repeats ?? false;
    this.#onStateChanged = config.onStateChanged;
    this.#handlers = config.handlers;
    this.#getTools = config.getTools ?? (() => []);
    this.#getContext = config.getContext ?? (() => []);
    this.#executeTool = config.executeTool ?? null;
    this.#resolveInterrupts = config.resolveInterrupts ?? null;
    this.#onPersist = config.onPersist ?? (() => {});
    this.#connectionLostMessage = config.connectionLostMessage ?? "Connection lost";
    this.#notLoadedMessage =
      config.notLoadedMessage ?? "The conversation couldn't be loaded, so nothing was sent.";
    this.#unfinishedMessage =
      config.unfinishedMessage ??
      "Not finished: the run ended or moved on before this tool call returned a result.";
    this.#declinedMessage = config.declinedMessage ?? "User declined the action.";
    this.#detach = config.detach ?? (() => false);
    this.#stopping = config.stopping ?? (() => false);
    // Validated here rather than at each caller, so the element's attribute and
    // a direct consumer get the same answer. A bound below one -- or a NaN from
    // an unparseable attribute -- is not a smaller budget but a send that runs
    // the agent zero times, which would look exactly like a broken endpoint.
    const rounds = config.maxToolRounds ?? MAX_TOOL_ROUNDS;
    this.#maxToolRounds = rounds >= 1 ? Math.floor(rounds) : MAX_TOOL_ROUNDS;
    this.#moveSeededKeysIntoMetadata();
    this.#followState();
  }

  /** Forward the shared state the agent applies, for the lifetime of that agent. */
  #followState(): void {
    const onStateChanged = this.#onStateChanged;
    if (onStateChanged !== undefined) {
      // The agent applies STATE_SNAPSHOT / STATE_DELTA itself; subscribing is
      // how the result is learned rather than re-derived from the event stream.
      this.#agent.subscribe({
        onStateChanged: ({ state }) => {
          onStateChanged(state as Record<string, unknown>);
        },
      });
    }
  }

  /** The current AG-UI shared state, as the agent last applied it. */
  get state(): Readonly<Record<string, unknown>> {
    return this.#agent.state as Record<string, unknown>;
  }

  /** Replace the shared state; the next run sends it as `RunAgentInput.state`. */
  setState(state: Readonly<Record<string, unknown>>): void {
    this.#agent.setState({ ...state });
  }

  /** Whether a run is currently in flight. */
  get running(): boolean {
    return this.#agent.isRunning;
  }

  /**
   * Whether the agent can join a run already in flight ({@link reattach}):
   * whether it overrides `connect`, which the base agent leaves throwing. A
   * host's {@link AbstractAgent} that does not is never asked to, and the
   * conversation is restored from its store alone. Every agent is one, so
   * `connect` is always a function and only which one is asked.
   */
  get canReattach(): boolean {
    return Reflect.get(this.#agent, "connect") !== Reflect.get(AbstractAgent.prototype, "connect");
  }

  /**
   * The turn waiting for a run the host stopped ({@link AgUiClientConfig.stopping}) to let go of
   * the thread, or `null`. The server has never taken it, so a host about to drop this client reads
   * it first, to keep the words: only this client's history has them.
   */
  get waiting(): UserTurn | null {
    return this.#waiting ? this.#untaken : null;
  }

  /** The current conversation history (for persistence / rehydration). */
  get messages(): readonly Message[] {
    return this.#agent.messages;
  }

  /**
   * Append a user message and run the agent to completion.
   *
   * When the agent calls frontend tools, this executes them and re-runs the
   * agent with the results, looping until the agent stops calling frontend
   * tools (bounded by {@link AgUiClientConfig.maxToolRounds}, which defaults to
   * {@link MAX_TOOL_ROUNDS}).
   *
   * `attachments` ride in the user message's `metadata`, under
   * `attachments`, which is how the server learns which files the agent can
   * read and how the default store round-trips them for history replay; see
   * {@link messageAttachments}. Given options in their place, the message's
   * mentions ride there too, under `mentions`, those whose text is in `content`.
   */
  async send(
    content: string,
    carried: readonly AttachmentRef[] | SendMessageOptions = [],
  ): Promise<void> {
    const { attachments, mentions } = userTurn(content, carried);
    // A new interaction, so the Stop of the one before it is forgotten here,
    // ahead of the save below: that save is the host's store, and a Stop it
    // makes (a new chat started from the save) has to stop this turn.
    this.#cancelled = false;
    // In `metadata` because it is the one field on a message `@ag-ui/client`
    // declares open by key. 1.0 strips every undeclared key from the input it
    // sends, so refs at the top level of the message are removed with a
    // console warning and the server is never told a file was attached. No metadata at all
    // without refs: an empty object would put a field on every plain message that says nothing.
    const metadata = {
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(mentions.length > 0 ? { mentions } : {}),
    };
    const message: Message = {
      id: randomUUID(),
      role: "user",
      content,
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    };
    this.#untaken = { content, attachments, mentions };
    this.#agent.addMessage(message);
    this.#persist();
    const turn = { message, content, attachments, mentions, taken: false };
    const onStarted = (): void => {
      turn.taken = true;
    };
    await this.#run({ onStarted }, turn);
  }

  /**
   * Join the run in flight on this client's thread and follow it to its end,
   * through the same handlers as a run of its own, and then go on as a run
   * does: a frontend tool it called runs, and the next round is an ordinary
   * request.
   *
   * The agent's `connectAgent()` replays the run from its first event, so the
   * replay's opening `MESSAGES_SNAPSHOT` is handed on as authoritative, and the
   * history starts over from it. Until it arrives the history is kept, so a
   * replay that fails or is stopped first, or has none, loses nothing. Call it
   * only when {@link canReattach}; {@link cancel} stops it, locally.
   */
  async reattach(): Promise<void> {
    // A new interaction, as in send(); no host code runs between here and the loop.
    this.#cancelled = false;
    this.#handlers.onTakesUp?.();
    await this.#run(undefined, null, true);
  }

  /**
   * Run the agent on the conversation as it stands, for an action the server
   * reads from `request.forwardedProps` rather than from a new user message.
   *
   * The first request carries `forwardedProps`, and `runId` when given; the
   * frontend-tool and interrupt rounds that follow carry neither, since the
   * server would otherwise build the action's turn again for each of them.
   *
   * `request.message` is that turn as the server stores it. It is not in the
   * first request's messages, which would put it in the conversation twice,
   * but it joins the history, as a user message under its id, when the first
   * round's `RUN_STARTED` arrives: after the history that request posted and
   * before the reply, where the server put it, and so in every request and save
   * from then on. A run refused before `RUN_STARTED` keeps nothing, as the
   * server stored nothing.
   *
   * `onStarted` is called when that first round's `RUN_STARTED` arrives, before
   * any of its reply is handed on: from then on the server holds the action, and
   * asking for it again would be a second action rather than a retry of this one.
   */
  async run(request: AgUiRunRequest, onStarted?: () => void): Promise<void> {
    // A new interaction, as in send(); no host code runs between here and the loop.
    this.#cancelled = false;
    await this.#run({ request, onStarted }, null);
  }

  /**
   * Drop everything after the most recent user message, so the same question
   * can be asked again.
   *
   * Returns the retained history, or `null` when there is nothing to retry (no
   * user message has been sent yet). The shortened history is saved before it
   * replaces the current one, so a save that throws changes nothing and the
   * throw propagates.
   *
   * **Truncates only** -- the caller re-renders from the returned list and then
   * calls {@link resume}, because the transcript belongs to the element and a
   * client that reached into it would own two things. Running here instead
   * would stream the new answer in underneath the old one.
   *
   * Re-running answers the question the agent was last asked, rather than
   * telling it its answer was wrong, which is what makes the result a
   * *different* answer instead of a conversation about the previous one.
   *
   * **A retried turn re-runs its tools.** For a page-driving agent that is not
   * neutral: the previous attempt already clicked what it clicked, and this
   * does not undo it.
   */
  truncateToLastUser(): readonly Message[] | null {
    const messages = [...this.#agent.messages];
    // Forward, keeping the last match, rather than a reverse scan with an
    // index lookup: `noUncheckedIndexedAccess` makes the latter reach for an
    // optional chain whose null arm cannot happen and cannot be covered.
    let lastUser = -1;
    for (const [index, message] of messages.entries()) {
      if (message.role === "user") {
        lastUser = index;
      }
    }
    if (lastUser === -1) {
      return null;
    }
    const kept = messages.slice(0, lastUser + 1);
    // Saved before the history is shortened, so a store that throws leaves it
    // as it was and the throw reaches the caller, as a refused save does from
    // send(), rather than leaving this client without an answer the caller's
    // transcript still shows.
    // Handed over directly rather than through #persist, which saves the list
    // the agent holds, because the agent does not hold this one yet.
    this.#onPersist(kept);
    this.#agent.setMessages(kept);
    // The stopped reply is dropped with its question, so the retry asks afresh.
    this.#stoppedUnnamed = [];
    return kept;
  }

  /**
   * Drop the reply a failed run left after the last question, tool call or
   * result, so that {@link resume} goes on from there rather than from half an
   * answer. Returns the history that is left.
   *
   * No result is dropped, so no call that has one runs again, and a surface the
   * run drew stays. A call the run did not get to is answered as not finished,
   * as ahead of any request, which saves the history.
   */
  truncateToLastResult(): readonly Message[] {
    const messages = this.#agent.messages;
    // Forward, keeping the last match, as in truncateToLastUser.
    let last = -1;
    for (const [index, message] of messages.entries()) {
      const called = message.role === "assistant" && toolCallIds(message.toolCalls).length > 0;
      if (called || message.role === "user" || message.role === "tool") {
        last = index;
      }
    }
    this.#agent.setMessages(
      messages.filter(
        ({ role }, at) => at <= last || (role !== "assistant" && role !== "reasoning"),
      ),
    );
    this.#answerUnansweredCalls(new Set());
    return this.#agent.messages;
  }

  /**
   * Resume the run loop after a navigating tool's result was supplied
   * post-reload (via {@link addToolResult}). Unlike {@link send}, adds no user
   * message; it continues the conversation already in history.
   *
   * A history that ends on a user message, as {@link truncateToLastUser} leaves
   * it, asks that question again. If another run holds the thread and the server
   * does not have the question, it is handed back through
   * {@link AgUiClientHandlers.onTurnRefused}.
   */
  async resume(): Promise<void> {
    // A new interaction, as in send(); no host code runs between here and the loop.
    this.#cancelled = false;
    await this.#run(undefined, retriedTurn(this.#agent.messages.at(-1)));
  }

  /**
   * Answer the interrupts a run parked on before this page loaded (a thread
   * restored while waiting on an approval), then carry on as the run would
   * have: the host's resolver is asked, and its answers resume the run.
   *
   * A Stop while the person decides sends nothing and adds nothing, so the
   * run stays parked on the server for the next visit to offer again.
   */
  async answerParked(interrupts: readonly Interrupt[]): Promise<void> {
    this.#cancelled = false;
    const resolve = this.#resolveInterrupts;
    let answers: Promise<Readonly<Record<string, InterruptResponse>> | null> | undefined;
    await this.#run(
      {
        onStarted: undefined,
        parked: {
          interrupts,
          answers: () => {
            answers ??= resolve === null ? Promise.resolve(null) : resolve(interrupts);
            return answers;
          },
        },
      },
      null,
    );
  }

  /** Append a frontend tool result to history (used by the resume path). */
  addToolResult(toolCallId: string, content: string): void {
    this.#answerCall({ id: randomUUID(), role: "tool", content, toolCallId });
  }

  #answerCall(result: Extract<Message, { role: "tool" }>): void {
    // A result no run has taken yet gives way where it stands: one for each call.
    const own = this.#unsent.get(result.toolCallId)?.id;
    const at = this.#agent.messages.findIndex(({ id }) => id === own);
    if (at < 0) {
      this.#agent.addMessage(result);
    } else {
      this.#agent.messages[at] = result;
    }
    this.#unsent.set(result.toolCallId, result);
    this.#persist();
  }

  /**
   * Cancel the in-flight run (AG-UI has no server cancel route — aborting the
   * streaming request is the protocol's cancel; the server observes the
   * disconnect). Safe to call with no run in flight. Partial text already
   * streamed stays in history; {@link AgUiClientHandlers.onCancelled} fires
   * instead of `onError`, and `onSettled` still follows.
   *
   * Also stops a {@link send} or {@link resume} whose request has not been made
   * yet, when host code it runs on the way calls this: the save of the turn,
   * the tool and context providers, the save answering a call left open. No
   * request is made then, and `onCancelled` and `onSettled` fire as for any
   * other Stop. A cancel with nothing in flight is forgotten when the next
   * send or resume begins.
   */
  cancel(): void {
    this.#cancelled = true;
    this.#stopWaiting();
    this.#agent.abortRun();
  }

  async #run(action: Action | undefined, turn: Turn | null, connect = false): Promise<void> {
    try {
      // Nested rather than a method of its own, so an ordinary run takes no
      // more turns of the microtask queue to settle than it always has.
      try {
        await this.#runLoop(action, connect);
      } catch (error) {
        if (connect || !this.#rejoin(error, turn)) {
          throw error;
        }
        await this.#runLoop(undefined, true, turn);
      }
      // `@ag-ui/client` filters abort errors inside `runAgent` (it resolves
      // rather than rejects on a cancelled fetch), so a cancelled run usually
      // ends here, not in the catch.
      if (this.#cancelled) {
        this.#onCancelled();
      }
    } catch (error) {
      if (this.#cancelled || isAbortError(error)) {
        this.#onCancelled();
      } else {
        const refusal = codedRefusal(error);
        const status = refusedStatus(error);
        const reason = error instanceof Error ? error.message : String(error);
        const message = this.#repeats && status === 409 ? this.#notLoadedMessage : reason;
        const info = {
          ...(refusal === null ? {} : { code: refusal.code }),
          ...(status === null ? {} : { status }),
        };
        if (error instanceof StalledStreamError) {
          this.#handlers.onError(message, { code: "stalled" });
        } else if (error instanceof UnreachableServerError) {
          this.#handlers.onError(message, { code: "unreachable" });
        } else if (error instanceof DisconnectedStreamError) {
          this.#handlers.onError(message, { code: "disconnected" });
        } else if (error instanceof ConnectionLostError) {
          this.#handlers.onError(message, { code: "disconnected", worded: true });
        } else if (refusal === null && status === null) {
          this.#handlers.onError(message);
        } else {
          this.#handlers.onError(refusal?.message ?? message, info);
        }
      }
    } finally {
      this.#waiting = false;
      this.#handlers.onSettled();
    }
  }

  /**
   * Whether to join the run that a refused start names instead of failing,
   * having taken the refused turn back if so.
   *
   * Only for a client that asks to detach, since only then is the run that
   * holds the thread one this conversation can come back to, and only for the
   * thread this client was built for. A `turn` refused on its first request is
   * taken back out of the history and handed to the host, which sends it again
   * once the run it joins has ended; a host action refused this way is not kept,
   * since it is not a turn there is anywhere to put back.
   *
   * A turn the server may have taken, in an earlier round or a send that failed,
   * is left where it is: the joined run's snapshot settles whether it goes back.
   */
  #rejoin(error: unknown, turn: Turn | null): boolean {
    const holder = this.#holder(error);
    if (holder === null || this.#stillHeld(error) || !this.#detach()) {
      return false;
    }
    this.#rejoined = holder;
    this.#handlers.onTakesUp?.(holder);
    if (turn !== null && !turn.taken) {
      this.#agent.setMessages(this.#agent.messages.filter(({ id }) => id !== turn.message.id));
      // Ahead of the save, which is the host's store: a Stop it makes takes the turn off the queue.
      this.#handlers.onTurnRefused?.(turn.content, turn.attachments, turn.mentions);
      this.#persist();
    }
    return true;
  }

  /**
   * Whether a refused round names a run this client is done with: the one it last
   * joined, or the one it last read the end of. django-ag-ui logs a run's last
   * event before it releases the thread's claim, so a round sent the moment the
   * stream ends can still find it held. Joining that run would replay it, and
   * run its page tools or report its error a second time.
   */
  #stillHeld(error: unknown): boolean {
    const holder = this.#holder(error);
    return (
      holder !== null &&
      (holder === this.#rejoined || (holder === this.#finished && this.#detach()))
    );
  }

  /** Whether a refused round names a run the server was asked to stop, and has not let go of yet. */
  #stillStopping(error: unknown): boolean {
    const holder = this.#holder(error);
    return holder !== null && this.#detach() && this.#stopping(holder);
  }

  /** Wait `ms`, or until a Stop, one already made included. */
  #pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, this.#cancelled ? 0 : ms);
      this.#stopWaiting = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  /**
   * The run named by a `409` refusing this thread's start, or `null`.
   *
   * `@ag-ui/client` rejects a non-2xx answer with an `Error` carrying `status`
   * and the parsed body as `payload`; django-ag-ui's refusal names the thread
   * and the run that holds it. Its refusal to write a fork over a thread it
   * holds names the run forked from instead, which is not one to join.
   */
  #holder(error: unknown): string | null {
    if (this.#repeats || !(error instanceof Error) || Reflect.get(error, "status") !== 409) {
      return null;
    }
    const payload: unknown = Reflect.get(error, "payload");
    if (typeof payload !== "object" || payload === null || !this.canReattach) {
      return null;
    }
    const runId: unknown = Reflect.get(payload, "run_id");
    const threadId: unknown = Reflect.get(payload, "thread_id");
    return typeof runId === "string" && threadId === this.#agent.threadId ? runId : null;
  }

  #onCancelled(): void {
    // Persist so the truncated exchange, partial assistant text included,
    // survives a reload.
    this.#persist();
    this.#handlers.onCancelled();
  }

  /**
   * Move the keys a history stored by an earlier release carries at the top
   * level of its messages into their `metadata`, where this release writes them.
   *
   * Earlier releases wrote a tool message's `outcome` and a user message's
   * `attachments` beside the protocol's own fields. `@ag-ui/client` 1.0 strips
   * every undeclared key from the input it sends, so a restored conversation
   * sent as it was stored would lose both on its first request: the server
   * would no longer be told about any file attached before the upgrade, and
   * each strip would print a warning. Moved rather than dropped, so the next
   * save writes the conversation in the shape this release reads first and a
   * reload after it still replays a declined card as declined.
   *
   * Merged into the metadata a message already has, with a key already there
   * winning: a message carrying both was last written by the newer writer.
   * `ag_ui_chat_restored_outcome_wire.test.ts` reads the result off the body of
   * a real request. The check before `setMessages` only spares a copy when
   * nothing moves, which is every restore of a store this release wrote;
   * nothing observable depends on it.
   */
  #moveSeededKeysIntoMetadata(): void {
    const seeded = this.#agent.messages;
    const moved = seeded.map(withTopLevelKeysInMetadata);
    if (moved.some((message, index) => message !== seeded[index])) {
      this.#agent.setMessages(moved);
    }
  }

  /**
   * Give every tool call in history a result, before a request carries it.
   *
   * Called ahead of every `runAgent`, which makes it the one place the rule is
   * kept for every way a call can be left open -- a live run's Stop or
   * `RUN_ERROR`, a name no tool here owns, a server that sent no result -- and
   * for a client seeded with a restored history just the same. The answer says
   * the call did not finish rather than that anyone declined it: a person
   * declined only where they were asked, and those answers are already here by
   * the time this runs (see {@link #answerStoppedApprovals}).
   *
   * `resuming` names the calls the request is itself answering: a resumed
   * approval runs or denies them server-side, and a result here would answer
   * them twice.
   *
   * The outcome rides in the result's `metadata`, where the client folds a
   * server's own, so the next request carries it and a reload replays it. A
   * server that does not read it ignores it: `metadata` is a declared field.
   */
  #answerUnansweredCalls(resuming: ReadonlySet<string>): void {
    const messages = this.#agent.messages;
    const answered = answerUnansweredCalls(
      messages,
      (toolCallId) => ({
        id: randomUUID(),
        role: "tool",
        content: this.#unfinishedMessage,
        toolCallId,
        metadata: { outcome: TOOL_OUTCOME.INTERRUPTED },
      }),
      resuming,
    );
    if (answered !== messages) {
      this.#agent.setMessages([...answered]);
      this.#persist();
    }
  }

  /** Have the next request answer, as cancelled, each interrupt a Stop closed that names no tool call. */
  #cancelUnnamed(interrupts: readonly Interrupt[]): void {
    const ids = interrupts.flatMap(({ id, toolCallId }) => (toolCallId === undefined ? [id] : []));
    // None leaves the ones still owed: a run stopped before it started has not carried them.
    if (ids.length > 0) {
      this.#stoppedUnnamed = ids;
    }
  }

  /**
   * Answer, as declined, every approval that Stop closed as declined.
   *
   * Stop cancels the resume that would have told the server, so the decline the
   * approval recorded reaches no one unless history carries it. Only calls the
   * host's resolver answered `cancelled` are declined: a person who approved a
   * call and then pressed Stop did not decline it, and
   * {@link #answerUnansweredCalls} answers that one on the next request as not
   * finished.
   *
   * The status check is held by "does not call an approved call declined, since
   * nobody declined it" in `ag_ui_chat_unanswered_tool_calls.test.ts`; the
   * `toolCallId` check is held by the type checker, since a result needs an id
   * to answer.
   */
  #answerStoppedApprovals(
    interrupts: readonly Interrupt[],
    responses: Readonly<Record<string, InterruptResponse>>,
  ): void {
    for (const interrupt of interrupts) {
      const toolCallId = interrupt.toolCallId;
      if (toolCallId !== undefined && responses[interrupt.id]?.status === "cancelled") {
        this.#agent.addMessage({
          id: randomUUID(),
          role: "tool",
          content: this.#declinedMessage,
          toolCallId,
          metadata: { outcome: TOOL_OUTCOME.DENIED },
        });
      }
    }
    this.#persist();
  }

  /**
   * Hand the transcript to the host's store.
   *
   * The list as the agent holds it, with nothing added: how each tool call
   * ended rides in its result's `metadata`, which the client folds in from a
   * server's `TOOL_CALL_RESULT` and this class writes for the results it makes
   * itself, so the store sees exactly what the next request sends.
   */
  #persist(): void {
    this.#onPersist(this.#agent.messages);
  }

  async #runLoop(
    action: Action | undefined,
    connect = false,
    refused: Turn | null = null,
  ): Promise<void> {
    // Carries resolved approval answers into the next run when a round finished
    // on a server-side-tool interrupt. Distinct from the public resume(), which
    // continues an unfinished frontend-tool round after a page load; this stays
    // inside one #run().
    let resume: ResumeEntry[] | undefined;
    let resuming: ReadonlySet<string> = new Set();
    const parked = action?.parked;
    if (parked !== undefined) {
      this.#handlers.onTakesUp?.();
      const responses = await parked.answers();
      if (responses === null || this.#cancelled) {
        return;
      }
      resume = buildResumeArray([...parked.interrupts], responses);
      resuming = new Set(parked.interrupts.flatMap(({ toolCallId }) => toolCallId ?? []));
    }
    // Interrupt answers, a person's or code's (approvalRenderer), pass the limit: nothing else holds them.
    for (let round = 0; round < this.#maxToolRounds || resume !== undefined; round += 1) {
      const replay = connect && round === 0;
      // A cancel during the previous round's tool execution lands here: the
      // running handler completed, but no further round starts. The check
      // before the request below would stop the round as well; this one keeps
      // a stopped loop from running the providers and the store for a round
      // it will not send.
      if (this.#cancelled) {
        return;
      }
      const followUp = this.#followUp;
      if (followUp !== null && this.#asked && !replay) {
        const stopped = new Promise<null>((resolve) => {
          this.#stopWaiting = () => resolve(null);
        });
        const next = await Promise.race([followUp(this.#agent.messages, this.#started), stopped]);
        if (this.#cancelled) {
          return;
        }
        this.#repeats = next === null;
        if (next !== null) {
          this.#agent = next;
          this.#followUp = null;
          this.#moveSeededKeysIntoMetadata();
          this.#followState();
        }
      }
      const pending: AgUiToolCall[] = [];
      const runState: RunState = {
        terminal: false,
        ended: false,
        errored: false,
        cancelled: false,
        interrupts: [],
      };
      const params: RunAgentParameters = {
        tools: this.#getTools(),
        context: this.#getContext(),
      };
      if (resume !== undefined) {
        params.resume = resume;
      } else if (!replay && this.#stoppedUnnamed.length > 0) {
        const status = "cancelled";
        params.resume = this.#stoppedUnnamed.map((interruptId) => ({ interruptId, status }));
      }
      // Only the first round answers the action; the rest are this client's.
      const first = round === 0 ? action?.request : undefined;
      // Every round, so a switch during a frontend tool's round leaves it running too.
      const detach = this.#detach() ? { detach: true } : null;
      if (first !== undefined || detach !== null) {
        params.forwardedProps = { ...first?.forwardedProps, ...detach };
      }
      if (first?.runId !== undefined) {
        params.runId = first.runId;
      }
      this.#answerUnansweredCalls(resuming);
      // Everything above since the check at the top is host code -- the tool
      // and context providers, and the store saving the answers just made -- and
      // any of it can be what stopped the run, by starting a new chat or
      // changing the principal. `@ag-ui/client` makes a fresh abort controller
      // for each run, so the abort `cancel()` made in that time reached
      // nothing, and only this check keeps the request from going out.
      if (this.#cancelled) {
        return;
      }
      const kept = first?.message;
      const turn: Message | undefined =
        kept === undefined ? undefined : { id: kept.id, role: "user", content: kept.content };
      const onStarted = round === 0 ? action?.onStarted : undefined;
      const started = (runId: string): void => {
        this.#started = true;
        if (!replay) {
          this.#untaken = null;
          this.#stoppedUnnamed = [];
          this.#unsent.clear();
        }
        onStarted?.();
        this.#handlers.onRunStarted?.(runId);
      };
      this.#asked = true;
      const ask = (): Promise<unknown> => {
        const subscriber = this.#buildSubscriber(pending, runState, turn, started, replay, refused);
        return replay
          ? this.#agent.connectAgent(params, subscriber)
          : this.#agent.runAgent(params, subscriber);
      };
      let released = false;
      let pause = RELEASE_RETRY_MS;
      let giveUpAt: number | undefined;
      for (;;) {
        try {
          await ask();
          break;
        } catch (error) {
          // The server ended the run before its connection failed, so nothing of it was lost.
          if (
            runState.ended &&
            (error instanceof DisconnectedStreamError || error instanceof StalledStreamError)
          ) {
            break;
          }
          if (!replay && this.#stillStopping(error)) {
            giveUpAt ??= performance.now() + STOPPED_WAIT_MS;
            if (performance.now() < giveUpAt) {
              this.#waiting = true;
              await this.#pause(pause);
              pause = Math.min(pause * 2, STOPPED_RETRY_MAX_MS);
              if (this.#cancelled) {
                return;
              }
              continue;
            }
          }
          this.#waiting = false;
          if (released || !this.#stillHeld(error)) {
            throw error;
          }
          // The run has ended and the server is about to let go of the thread: the same round
          // is asked once more, a moment later, and a second refusal goes to the caller.
          released = true;
          await this.#pause(RELEASE_RETRY_MS);
          if (this.#cancelled) {
            return;
          }
        }
      }
      resume = undefined;
      resuming = new Set();
      this.#persist();
      // Cancelled mid-stream: don't execute the tool calls collected before the
      // abort.
      if (this.#cancelled) {
        this.#cancelUnnamed(runState.interrupts);
        return;
      }
      // The stream resolved without RUN_FINISHED / RUN_ERROR, so the transport
      // dropped mid-run. Surface it as an error (via #run) rather than resting
      // silently with a stuck pending indicator.
      if (!runState.terminal) {
        throw new ConnectionLostError(this.#connectionLostMessage);
      }
      // RUN_ERROR is terminal and the agent already reported it via onError.
      // Executing the calls collected before it, or starting another round,
      // would run into a broken context and raise a confusing second error.
      // Pending tool cards are swept at onSettled.
      if (runState.errored) {
        return;
      }
      // The server stopped the run (`RUN_FINISHED` with outcome `cancelled`):
      // it ends as Stop does, so the calls it streamed do not run and `#run`
      // reports it through `onCancelled`.
      if (runState.cancelled) {
        this.#cancelled = true;
        return;
      }
      // A gated server-side tool deferred, so the run finished on an interrupt
      // outcome: resolve each interrupt, then re-enter carrying the answers so
      // the follow-up run executes or denies the tool. Must precede the
      // frontend-tool sweep below — a server-side tool isn't ours to run.
      if (runState.interrupts.length > 0) {
        if (this.#resolveInterrupts === null) {
          return;
        }
        const responses = await this.#resolveInterrupts(runState.interrupts);
        if (this.#cancelled) {
          this.#answerStoppedApprovals(runState.interrupts, responses);
          this.#cancelUnnamed(runState.interrupts);
          return;
        }
        resume = buildResumeArray(runState.interrupts, responses);
        resuming = new Set(runState.interrupts.flatMap(({ toolCallId }) => toolCallId ?? []));
        continue;
      }
      if (this.#executeTool === null || pending.length === 0) {
        return;
      }
      let executed = false;
      for (const call of pending) {
        // A cancel while an earlier call in this round ran lands here. That
        // handler could not be aborted and its result is kept, but the calls
        // after it have not started, and a person who pressed Stop during the
        // first page action did not ask for the second. They are answered as not
        // finished before the next request.
        if (this.#cancelled) {
          return;
        }
        const result = await this.#executeTool(call);
        if (result === null) {
          continue;
        }
        if (result.halt === true) {
          // A navigating tool reloaded the page; the result arrives on the
          // next mount. Stop here rather than re-running into a dead context.
          return;
        }
        // A frontend tool's refusal or failure is stated by no server, because
        // no server ran the call, so the client writes it where the client
        // folds a server's: the result's `metadata`. Written with the message,
        // so the very first save of it already carries how it ended, and a
        // reload reads the card off it. A success writes no metadata at all,
        // as a server's success states none.
        this.#answerCall({
          id: randomUUID(),
          role: "tool",
          content: result.content,
          toolCallId: call.id,
          ...(result.outcome === undefined ? {} : { metadata: { outcome: result.outcome } }),
        });
        executed = true;
      }
      if (!executed) {
        return;
      }
    }
    if (!this.#cancelled) {
      this.#handlers.onRoundLimit?.(this.#maxToolRounds);
    }
  }

  #buildSubscriber(
    pending: AgUiToolCall[],
    runState: RunState,
    turn: Message | undefined,
    started: (runId: string) => void,
    replay: boolean,
    refused: Turn | null,
  ): AgentSubscriber {
    const h = this.#handlers;
    const closed = this.#closedMessageIds;
    // Read at event time, not captured now: the flag flips mid-run, and the
    // subscriber is built before the run that a later `cancel()` stops.
    const cancelled = (): boolean => this.#cancelled;
    const finished = (id: string): void => {
      this.#finished = id;
    };
    // Charts whose patch has been dispatched but not yet applied. Scoped to the
    // subscriber, so it cannot outlive the run that created it.
    const pendingDeltas = new Set<string>();
    // Each call's start `metadata`, kept for its end, which is where the whole call is surfaced.
    const startMetadata = new Map<string, unknown>();
    // The run this round's stream declared. Per subscriber, so per round: a
    // turn that calls a tool is two runs, and its answer belongs to the second.
    //
    // Taken from `RUN_STARTED` rather than the `runId` the request carried.
    // The client mints that one, and a server is free to record the run under
    // the id it streams back; the event is the server's own statement of
    // which run this is, so it is the id a host can find again.
    let runId: string | undefined;
    // The replay's opening snapshot is the conversation it joins; any later one is a run's own.
    let opened = !replay;
    let wrote = false;
    let queuedOpened = replay;
    const agent = this.#agent;
    const unsent = this.#unsent;
    return {
      onEvent({ event }) {
        wrote ||= MESSAGE_EVENT.test(event.type);
        h.onStreamEvent?.(event.type);
      },
      onRunInitialized() {
        h.onRunStart(replay);
      },
      onRunStartedEvent({ event, messages }) {
        runId = event.runId;
        // A replay may hold several runs: the one before this one ending says nothing of it.
        runState.ended = false;
        runState.terminal = false;
        started(runId);
        // The action's turn, kept where the server stored it: after the history
        // this request posted, before the reply that follows.
        return turn === undefined ? undefined : { messages: [...messages, turn] };
      },
      onTextMessageStartEvent({ event }) {
        // A reused message id merges two answers into one persisted transcript
        // entry. The protocol has no rule to enforce and refusing the event
        // would be worse than the merge, so warn and continue — but do not stay
        // silent, since the corruption outlives the session.
        // A replay re-sends the run's messages, which this client may have
        // streamed itself before a Stop: the id is the same message, not a reuse.
        if (!replay && closed.has(event.messageId)) {
          console.warn(
            `<ag-ui-chat>: the server reused message id "${event.messageId}", which was ` +
              "already closed. Its content will be appended to that earlier message rather " +
              "than starting a new one, and the merged result is what gets persisted. " +
              "Issue a fresh id per message.",
          );
        }
      },
      // The buffer is the message before this delta, which the client appends after its subscribers.
      onTextMessageContentEvent({ event, textMessageBuffer }) {
        h.onTextDelta(textMessageBuffer + event.delta);
      },
      onTextMessageEndEvent({ event, textMessageBuffer }) {
        closed.add(event.messageId);
        h.onTextEnd(
          textMessageBuffer,
          { messageId: event.messageId, ...(runId === undefined ? {} : { runId }) },
          event.metadata?.["citations"],
          event.metadata,
        );
      },
      onToolCallStartEvent({ event }) {
        if (event.metadata !== undefined) {
          startMetadata.set(event.toolCallId, event.metadata);
        }
        if (event.subagentRunId === undefined) {
          h.onToolCallStart?.({
            id: event.toolCallId,
            name: event.toolCallName,
            ...(event.metadata === undefined ? {} : { metadata: event.metadata }),
          });
        }
      },
      onToolCallEndEvent({ event, toolCallName, toolCallArgs }) {
        // A sub-agent's call, tagged by the delegation it ran in: the panel follows it from
        // the CUSTOM step, and the parent never draws or dispatches it.
        if (event.subagentRunId !== undefined) {
          return;
        }
        const metadata = startMetadata.get(event.toolCallId);
        const call: AgUiToolCall = {
          id: event.toolCallId,
          name: toolCallName,
          args: toolCallArgs,
          ...(metadata === undefined ? {} : { metadata }),
        };
        pending.push(call);
        h.onToolCall(call);
      },
      onToolCallResultEvent({ event, messages }) {
        // This page's result stands against a not-finished one, as in a snapshot, and gives way
        // to any other: in the history, since a drawn card keeps the first result it is given.
        const own = unsent.get(event.toolCallId);
        if (own && unfinished(event)) {
          return { stopPropagation: true };
        }
        const others = own && messages.filter(({ id }) => id !== own.id);
        // In the event's `metadata`, the one place on it `@ag-ui/client` 1.0
        // declares open by key. Its enforcement stage strips every undeclared
        // key before a subscriber runs, so an `outcome` stated at the top level
        // of the event never gets here.
        //
        // Nothing is recorded for the transcript: after this returns, the
        // client builds the tool message and folds the event's metadata onto
        // it, so the outcome is already on the message a save writes, word for
        // word as the server said it. A reload reads it back through the same
        // mapping as the live path, which is what keeps the two agreeing.
        const outcome: unknown = event.metadata?.["outcome"];
        // Content may arrive as parts since the protocol's 1.0, so a tool can
        // return an image beside its text. A card shows text, so the text parts
        // are joined and the rest left to the host store, which keeps the
        // message whole; a plain string passes through unchanged.
        h.onToolResult(
          event.toolCallId,
          contentToText(event.content),
          outcome,
          event.metadata?.["answered_by"],
        );
        return others && { messages: others };
      },
      onActivitySnapshotEvent({ event, messages }) {
        // A snapshot for an id already in the list is a replacement, not a new
        // activity: the client has swapped its content in place, and a second
        // append would leave the superseded one on screen.
        const known = messages.some(
          (message) => message.id === event.messageId && message.role === "activity",
        );
        if (known) {
          h.onActivityChanged(event.messageId, event.activityType, event.content);
          return;
        }
        h.onActivity(event.activityType, event.content, event.messageId);
      },
      // Deliberately does *not* read the message here. `@ag-ui/client`
      // dispatches this subscriber **before** applying the patch, so the
      // message still holds its previous content: redrawing from it would leave
      // the chart one revision behind for the life of the run, and disagreeing
      // with what a reload shows. Note which chart moved and read the result on
      // the change that follows.
      onActivityDeltaEvent({ event }) {
        pendingDeltas.add(event.messageId);
      },
      onCustomEvent({ event }) {
        h.onCustomEvent(event.name, event.value);
      },
      // The delegation lifecycle. Forwarded rather than interpreted here, for
      // the reason every other subscriber in this block is thin: this file
      // adapts the protocol to the handler surface, and what a delegation looks
      // like on screen is the element's business.
      //
      // `parentToolCallId` is optional on the wire and normalised to `null` so
      // the handler has one absent-value to check rather than two.
      onSubagentStartedEvent({ event }) {
        h.onSubAgentStarted(event.subagentRunId, event.name, event.parentToolCallId ?? null);
      },
      onSubagentFinishedEvent({ event }) {
        h.onSubAgentFinished(event.subagentRunId);
      },
      onSubagentErrorEvent({ event }) {
        h.onSubAgentError(event.subagentRunId, event.message, event.code ?? null);
      },
      onMessagesSnapshotEvent({ event }) {
        // A queued start's stream is its run log's replay, which opens on the
        // stored conversation. A server may leave out the turn this round just
        // posted, and the client's own history has it, so that snapshot is not applied.
        const queuedOpening = !queuedOpened && agent instanceof DetachedHttpAgent && agent.followed;
        queuedOpened = true;
        if (queuedOpening) {
          return { stopPropagation: true };
        }
        // The client merges a snapshot into what it holds, which leaves this page's own order and
        // the messages the snapshot lacks. A replay sends its run whole after its opening one, so
        // the history starts over with the screen: here and no sooner, since a replay may fail
        // first or have none. A snapshot the run sent later lacks what was replayed before it.
        const startsOver = !opened && !wrote;
        const turn = opened ? null : refused;
        // On the event, which the client applies once this returns.
        event.messages = withOwnResults(event.messages as Message[], unsent);
        h.onMessagesSnapshot(event.messages as readonly Message[], !opened);
        opened = true;
        // A question the server holds is in the snapshot, and would go out twice.
        if (turn !== null && !event.messages.some(({ id }) => id === turn.message.id)) {
          if (cancelled()) {
            // Drawing it stopped the run, so nothing sends the question again, one handed back
            // before the join included: the thread keeps it.
            event.messages.push(turn.message);
            h.onMessagesSnapshot(event.messages as readonly Message[], true);
          } else if (turn.taken) {
            h.onTurnRefused?.(turn.content, turn.attachments, turn.mentions);
          }
        }
        return startsOver ? { messages: [] } : undefined;
      },
      // Emitted after the client has written the patched messages, which is the
      // first moment the result exists. Only the ids marked above are looked at,
      // so an ordinary text delta does not walk the transcript.
      onMessagesChanged({ messages }) {
        for (const id of pendingDeltas) {
          const message = messages.find((entry) => entry.id === id);
          if (message !== undefined && message.role === "activity") {
            h.onActivityChanged(id, message.activityType, message.content);
          }
        }
        pendingDeltas.clear();
      },
      // THINKING_* left the protocol in its 1.0, but `@ag-ui/client` still
      // converts a server's THINKING_* events onto these REASONING_* callbacks,
      // with a console warning, for a deprecation window it sets. Nothing in the
      // family emits THINKING_*: pydantic-ai has sent REASONING_* at every
      // protocol version a server admits.
      onReasoningStartEvent() {
        h.onReasoningStart();
      },
      onReasoningMessageContentEvent({ event, reasoningMessageBuffer }) {
        h.onReasoningDelta(reasoningMessageBuffer + event.delta);
      },
      // REASONING_MESSAGE_END rather than REASONING_END, because only the former
      // carries a buffer.
      onReasoningMessageEndEvent({ reasoningMessageBuffer }) {
        h.onReasoningDelta(reasoningMessageBuffer);
      },
      onReasoningEndEvent() {
        h.onReasoningEnd();
      },
      onRunFinishedEvent(params) {
        // RUN_FINISHED is terminal for both a normal finish and an interrupt.
        // Capture the interrupts here rather than reading the agent's
        // `pendingInterrupts` afterwards, to stay independent of that field's
        // cross-run clearing semantics.
        runState.terminal = true;
        runState.ended = true;
        finished(params.event.runId);
        const usage = params.event.usage;
        if (usage !== undefined) {
          h.onUsage?.(usage);
        }
        if (params.outcome === "interrupt") {
          runState.interrupts = params.interrupts;
        }
        if (params.outcome === "cancelled") {
          runState.cancelled = true;
        }
      },
      onRunErrorEvent({ event }) {
        runState.terminal = true;
        runState.ended = true;
        runState.errored = true;
        // Cancelling aborts the response mid-read, and the browser's own words
        // for that can arrive here as a RUN_ERROR — Chrome's is
        // "BodyStreamBuffer was aborted". The run is over either way, but a
        // deliberate stop is not a failure, and reporting it would raise a
        // warning bubble above the stopped note saying the same thing twice.
        // The promise route in `#run` reports the cancellation.
        if (cancelled()) {
          return;
        }
        // `abort` is the client library's own code, for a request aborted under it, which
        // says nothing of whether the server's run has ended.
        if (event.code !== "abort" && runId !== undefined) {
          finished(runId);
        }
        h.onError(event.message, event.code === undefined ? {} : { code: event.code });
      },
      onRunFinalized() {
        runState.terminal = true;
        h.onRunEnd();
      },
    };
  }
}

/** The user's turn a run asks, which a refused start hands back to the host. */
interface Turn extends UserTurn {
  readonly message: Message;
  /** Whether the server may hold it already: a round of it was taken, or it was asked before. */
  readonly taken: boolean;
}

/**
 * `sent`, a snapshot, with the `unsent` results of the calls it leaves open or has as not finished,
 * which is how another tab answers a call it did not run.
 */
function withOwnResults(sent: readonly Message[], unsent: ReadonlyMap<string, Message>): Message[] {
  const settled = sent.map(
    (message) =>
      (message.role === "tool" && unfinished(message) && unsent.get(message.toolCallId)) || message,
  );
  const others = sent
    .flatMap((message) => (message.role === "assistant" ? toolCallIds(message.toolCalls) : []))
    .filter((id) => !unsent.has(id));
  return [...answerUnansweredCalls(settled, (id) => unsent.get(id) as Message, new Set(others))];
}

/**
 * Whether a result, streamed or in a snapshot, says its call did not finish. The client strips an
 * `outcome` stated outside `metadata` from both.
 */
function unfinished(result: object): boolean {
  const { metadata } = result as { metadata?: { outcome?: unknown } };
  return metadata?.outcome === TOOL_OUTCOME.INTERRUPTED;
}

/** The question a history ending on `last` asks again, or `null` when it ends on anything else. */
function retriedTurn(last: Message | undefined): Turn | null {
  if (last?.role !== "user") {
    return null;
  }
  return {
    message: last,
    content: contentToText(last.content),
    attachments: messageAttachments(last),
    mentions: messageMentions(last),
    taken: true,
  };
}

/** Per-run mutable flags the subscriber writes and {@link AgUiClient} reads. */
interface RunState {
  terminal: boolean;
  /** Whether a `RUN_FINISHED` or `RUN_ERROR` arrived for the run the stream is in. */
  ended: boolean;
  errored: boolean;
  /** The server stopped the run: `RUN_FINISHED` carried the `cancelled` outcome. */
  cancelled: boolean;
  /** Approval interrupts a run finished on (empty for a normal finish). */
  interrupts: Interrupt[];
}

/**
 * The `code` (and `error` message) of a run POST the server refused with a JSON
 * body, or `null` when the body carries no string `code`.
 *
 * `@ag-ui/client` rejects a non-2xx response with an `Error` whose `payload` is
 * the body, parsed when it was sent as JSON. django-ag-ui refuses an over-long
 * id that way, before any stream opens, with `{"error": ..., "code": ...}`; a
 * coded refusal then reads exactly as a `RUN_ERROR` with that code would.
 */
function codedRefusal(error: unknown): { code: string; message?: string } | null {
  const payload: unknown = error instanceof Error ? Reflect.get(error, "payload") : undefined;
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const code: unknown = Reflect.get(payload, "code");
  if (typeof code !== "string") {
    return null;
  }
  const message: unknown = Reflect.get(payload, "error");
  return typeof message === "string" ? { code, message } : { code };
}

/** The HTTP status `@ag-ui/client` puts on the error of a non-2xx run POST, or `null`. */
function refusedStatus(error: unknown): number | null {
  const status: unknown = error instanceof Error ? Reflect.get(error, "status") : undefined;
  return typeof status === "number" ? status : null;
}

/**
 * Whether a rejection came from aborting the run's fetch. Belt-and-suspenders
 * with the `#cancelled` flag: some `@ag-ui/client` versions re-throw the
 * `AbortError` instead of filtering it.
 *
 * Aborting a fetch whose body is mid-read does not always surface as an
 * `AbortError`. Chrome raises `TypeError: BodyStreamBuffer was aborted`, which
 * is the same event wearing a different name, so a message naming the abort is
 * read as one too. Narrow on purpose: only a `TypeError`, and only when it says
 * so — a genuine type error carries no such word, and misreading one as a
 * cancellation would hide a real failure behind a stopped note.
 */
function isAbortError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return (
    error.name === "AbortError" || (error instanceof TypeError && /abort/i.test(error.message))
  );
}

/**
 * `message` with the keys an earlier release wrote at its top level -- a tool
 * message's `outcome`, a user message's `attachments` -- moved into its
 * `metadata`, or `message` itself when it carries neither.
 *
 * Both keys move whatever the role: no message the protocol defines declares
 * either, so a top-level one can only be this component's own. A key already in
 * the metadata wins over the one being moved, and a `metadata` that is not an
 * object is replaced rather than spread -- a store is not trusted to hold the
 * shape anything here wrote, and a spread string would scatter into numbered
 * keys.
 *
 * Held by "carries history stored by an earlier release into metadata" in
 * `agui_client.test.ts`, which seeds a message with only `attachments`, one
 * with only `outcome`, one whose metadata already has the key, and one whose
 * metadata is a string: deleting either half of the early return, or the
 * object check, fails it.
 */
function withTopLevelKeysInMetadata(message: Message): Message {
  const { outcome, attachments, ...wire } = message as Message & {
    outcome?: unknown;
    attachments?: unknown;
  };
  if (outcome === undefined && attachments === undefined) {
    return message;
  }
  const existing = (wire as { metadata?: unknown }).metadata;
  return {
    ...wire,
    metadata: {
      ...(outcome === undefined ? {} : { outcome }),
      ...(attachments === undefined ? {} : { attachments }),
      // `null` passes the check and spreads as nothing, which is what it means.
      ...(typeof existing === "object" ? existing : {}),
    },
  } as Message;
}
