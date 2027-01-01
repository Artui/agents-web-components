import type { Message, TokenUsage } from "@ag-ui/core";
import {
  CONNECTORS_NEED_CONNECT_CUSTOM_NAME,
  CUSTOM_AGENT_EVENT,
  GUIDES_OFFERED_CUSTOM_NAME,
  INVALIDATE_CUSTOM_NAME,
  INVALIDATE_EVENT,
  LOAD_CAPABILITY_TOOL,
  MESSAGE_ROLE,
  RUN_FINISHED_EVENT,
  RUN_STARTED_EVENT,
  SKILLS_CHANGED_CUSTOM_NAME,
  SUBAGENT_CUSTOM_NAME,
  TOOL_CALL_STATUS,
} from "../constants.js";
import { attachCopyButtons } from "../ui/excerpts/attach_copy_buttons.js";
import { fillUiString } from "../ui/fill_ui_string.js";
import type { ChildSessions } from "../ui/progress/child_sessions.js";
import type { DeferredSubAgents } from "../ui/progress/deferred_subagents.js";
import type { RunAnnouncer } from "../ui/progress/run_announcer.js";
import { renderRunNotice } from "../ui/progress/run_notice.js";
import type { AnswerActions } from "../ui/transcript/answer_actions.js";
import type { AnswerStream } from "../ui/transcript/answer_stream.js";
import { renderAnsweredByModel } from "../ui/transcript/answered_by_model.js";
import { renderCitations } from "../ui/transcript/render_citations.js";
import type { Transcript } from "../ui/transcript/transcript.js";
import { type UsageTotals, usageLineText } from "../ui/transcript/usage_line_text.js";
import { existingBar } from "../ui/transcript/utils.js";
import type { UiStrings } from "../ui/ui_strings.js";
import type { ActivityRegistry } from "./activity_registry.js";
import type { AgUiClientHandlers, RunErrorInfo } from "./agui_client.js";
import type { ContinueOffers } from "./continue_offers.js";
import type { ContinueRecord } from "./conversation_store.js";
import type { CustomAgentDetail } from "./events/custom_agent_detail.js";
import type { InvalidateDetail } from "./events/invalidate_detail.js";
import type { RunErrorDetail } from "./events/run_error_detail.js";
import type { RunFinishedDetail } from "./events/run_finished_detail.js";
import type { RunStartedDetail } from "./events/run_started_detail.js";
import type { ToolRun } from "./events/tool_run.js";
import type { MessageRole } from "./message_role.js";
import type { RunErrorFormatter } from "./run_error_formatter.js";
import { toolStatusFromOutcome } from "./tool_outcome.js";
import type { UserTurn } from "./user_turn.js";

/** What the run's event handlers need from the element that owns them. */
export interface RunHandlersHost {
  /** The custom element, which the run's events are dispatched on. */
  readonly element: HTMLElement;
  /** The transcript the run draws into. */
  readonly transcript: Transcript;
  /** The answer streaming into its bubble. */
  readonly stream: AnswerStream;
  /** The action row under each finished answer. */
  readonly actions: AnswerActions;
  /** The activity renderers, and the blocks they drew. */
  readonly activities: ActivityRegistry;
  /** A delegated sub-agent's progress, on the card that delegated. */
  readonly subagents: DeferredSubAgents;
  /** Links a settled `start_session` or `delegate_to` card to its child session. */
  readonly childSessions: ChildSessions;
  /** The screen-reader status region. */
  readonly announcer: RunAnnouncer;
  /** The resolved string table. */
  readonly strings: () => UiStrings;
  /** Whether an interaction is already in flight, which the composer owns. */
  readonly running: () => boolean;
  /** Swap the composer between Send and Stop; settling sends a queued turn. */
  readonly setRunning: (running: boolean) => void;
  /** The element's `appendMessage`, which a failed run's bubble opens through. */
  readonly appendMessage: (role: MessageRole, content: string) => HTMLDivElement;
  /** The element's `formatRunError`, read per failure; `null` keeps the default words. */
  readonly formatRunError: () => RunErrorFormatter | null;
  /** Note an assistant answer finished on `threadId`, which may be unseen. */
  readonly noteUnread: (threadId: string) => void;
  /** An interaction on `threadId` settled, and how it ended. */
  readonly runSettled: (threadId: string, outcome: RunFinishedDetail["outcome"]) => void;
  /**
   * Start a run on the conversation as it stands, unless one is going. `afterFailure`
   * draws the conversation again first, without what the failed run left of an answer.
   */
  readonly continueRun: (afterFailure: boolean) => Promise<unknown>;
  /** Start a new conversation, as the element's public `newChat` does. */
  readonly newChat: () => void;
  /** Whether `show-usage` is set, read when a turn settles. */
  readonly showUsage: () => boolean;
  /** A run saved a stored skill: the skill catalog (and an open editor) refetch. */
  readonly skillsChanged: () => void;
  /** A run named connectors it left out for want of a credential: a row for each. */
  readonly needsConnect: (value: unknown) => void;
  /** Draw `messages` in place of the transcript, keeping the run in flight: a reattach's opening. */
  readonly redraw: (messages: readonly Message[]) => void;
  /** Hold a refused turn in the composer's queue, to go out when the run settles. */
  readonly park: (turn: UserTurn) => void;
}

/** The `RUN_ERROR` code whose message names the field and limit, and is shown as sent. */
const IDENTIFIER_TOO_LONG = "identifier_too_long";

/**
 * What one conversation's runs accumulate for the host between an
 * interaction's first round and its settle.
 *
 * A record per conversation rather than fields on the controller, because a
 * run can outlive the conversation it belongs to. Cancelling is a request, not
 * an ending: a stopped run reports how it ended once its request has closed --
 * or once a host tool's handler, which cancelling cannot interrupt, has
 * returned -- and by then New chat may have cleared the transcript and the next
 * message may already be running. Each handler table keeps the record it was
 * built with, so that report describes the run that made it and nothing the
 * next conversation did.
 */
interface RunLedger {
  /** The run {@link RUN_STARTED_EVENT} named for this interaction, `null` until it fires. */
  runId: string | null;
  /** The interaction takes up the run a start may be owed an end for: see `onTakesUp`. */
  takesUp: boolean;
  /**
   * Tool calls made during the current interaction, in the order they started,
   * so {@link RUN_FINISHED_EVENT} can report them once the whole thing settles.
   * Spans tool rounds and an approval interrupt; emptied when the event fires.
   */
  readonly tools: { readonly id: string; readonly name: string }[];
  /**
   * Which of those calls had a result streamed back, and so ran on the server.
   *
   * Kept here rather than read from the transcript's cards, because New chat
   * clears the transcript and a run it cut off reports afterwards: a booking
   * the server made would come out as the host's own tool, which is the one
   * side the documented listener skips a refetch for.
   */
  readonly serverSettled: Set<string>;
  /**
   * Keys announced during this interaction, de-duplicated in first-seen order.
   *
   * Per element, never module-level: a second mounted chat is a second run, and
   * sharing this would tell one page to refetch on the other's writes. Emptied
   * by {@link RunHandlers.#dispatchRunFinished}, which is the one place that has
   * read it.
   */
  readonly invalidated: Set<string>;
  /**
   * Whether this turn already announced how it ended.
   *
   * `onSettled` is the terminal guarantee and fires however the run ended, so
   * it is the only place that can promise the user hears *something*. But a
   * stopped or failed run has already said the truer thing from `onCancelled`
   * or `onError`, and "assistant answered" after "response stopped" is worse
   * than silence.
   */
  announcedOutcome: boolean;
  /** How the interaction ended so far; read and reset when the run-finished event fires. */
  outcome: RunFinishedDetail["outcome"];
  /** Why it failed, `null` unless it did; read and reset with {@link outcome}. */
  error: RunErrorDetail | null;
  /**
   * Token totals summed over every round of the interaction and every usage
   * entry in each, `null` for a side no entry carried. Reset at settle.
   */
  usage: UsageTotals;
}

// Author-written markup, never server data, so assigned without sanitising.
const ICON_FAILED =
  '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.1"/></svg>';

/** What a failure tells the host, with the keys it did not carry left out. */
function errorDetail(message: string, runError: RunErrorInfo | undefined): RunErrorDetail {
  return {
    message,
    ...(runError?.code === undefined ? {} : { code: runError.code }),
    ...(runError?.status === undefined ? {} : { status: runError.status }),
  };
}

/**
 * Whether a 500's `message` says what failed: it is other than `@ag-ui/client`'s status and
 * body, or that body is a JSON object with words for it.
 */
function saysWhatFailed(message: string): boolean {
  const prefix = "HTTP 500:";
  if (!message.startsWith(prefix)) {
    return true;
  }
  try {
    const body: unknown = JSON.parse(message.slice(prefix.length));
    return (
      typeof body === "object" &&
      body !== null &&
      ["error", "detail", "message"].some((key) => typeof Reflect.get(body, key) === "string")
    );
  } catch {
    return false;
  }
}

/** An empty ledger, for a conversation nothing has run in yet. */
function emptyLedger(): RunLedger {
  return {
    runId: null,
    takesUp: false,
    tools: [],
    serverSettled: new Set<string>(),
    invalidated: new Set<string>(),
    announcedOutcome: false,
    outcome: "completed",
    error: null,
    usage: { input: null, output: null },
  };
}

/** `total` plus `count`, keeping `null` until some entry carried a number. */
function addTokens(total: number | null, count: number | undefined): number | null {
  return count === undefined ? total : (total ?? 0) + count;
}

/** Handlers with the same signatures as `table`, each doing nothing once `attached` is false. */
function whileAttached<T extends object>(table: T, attached: () => boolean): T {
  const guarded: Record<string, (...args: unknown[]) => void> = {};
  for (const [name, handler] of Object.entries(table) as [string, (...args: unknown[]) => void][]) {
    guarded[name] = (...args) => {
      if (attached()) {
        handler(...args);
      }
    };
  }
  return guarded as T;
}

/**
 * The AG-UI event handlers a run is drawn by, and what one interaction
 * accumulates for the host between its first round and its settle: the tool
 * calls it made, the keys it invalidated, and whether it already said how it
 * ended.
 *
 * A controller rather than a factory. The handlers hold nothing of their own,
 * but that bookkeeping is state, and it has never belonged to one handler
 * table: a table is built per client -- the conversation's own, rebuilt after
 * a reset, and one for each checkpoint continuation -- and every table built
 * for one conversation reports into the same bookkeeping. {@link forClient}
 * still returns a fresh table per call.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class RunHandlers {
  readonly #host: RunHandlersHost;
  /**
   * The bookkeeping of the conversation on screen. Replaced rather than
   * emptied by {@link detach}, so a table built before then keeps its own.
   */
  #ledger: RunLedger = emptyLedger();
  /** What offers Continue, a notice or a button under a failure, until the next run starts or fails. */
  #offered: HTMLElement | null = null;
  /** See {@link continues}. */
  #continues = false;
  /** A run announced as started whose end is still to be told: see {@link goesOnElsewhere}. */
  #owed: RunStartedDetail | null = null;

  constructor(host: RunHandlersHost) {
    this.#host = host;
  }

  /**
   * Detach every handler table built so far, because the conversation they
   * drew into has been cleared away.
   *
   * The element calls this when it resets, having first cancelled what was
   * running. A cancelled run still ends later, and a detached table still
   * reports to the host what that run did: a run stopped part-way may already
   * have written something, and {@link RUN_FINISHED_EVENT} fires on
   * cancellation for exactly that reason. Everything else it would do -- draw a
   * stopped note, announce, put the composer back to Send, settle the pending
   * cards -- would land in a transcript and a composer that now belong to
   * another conversation, possibly mid-run, and is dropped. So is any event the
   * run streams after the reset, invalidations included: an abort closes the
   * request those would arrive on, so what a cancelled run still delivers is
   * how it ended.
   */
  detach(): void {
    this.#ledger = emptyLedger();
    this.#continues = false;
  }

  /**
   * The run on screen waited for an approval that was answered elsewhere, so it is taken off
   * with no end told. What tells one names the start it had: the run that goes on, once joined
   * here, or the chat finding it over ({@link takeOwed}).
   */
  goesOnElsewhere(threadId: string): void {
    const { runId } = this.#ledger;
    if (runId !== null) {
      this.#owed = { threadId, runId };
    }
  }

  /** The `runId` the next end is to carry, forgotten here, or nothing when no start is owed one. */
  takeOwed(): { readonly runId?: string } {
    const owed = this.#takeStart();
    return owed === null ? {} : { runId: owed.runId };
  }

  /**
   * The conversation is being left, or the element left the page: a start still owed its end is
   * told it. An interaction in flight that takes the run up is handed it, to tell with its own
   * end, so this comes before {@link detach}.
   */
  settleOwed(): void {
    const owed = this.#takeStart();
    if (owed === null) {
      return;
    }
    if (this.#ledger.takesUp) {
      this.#ledger.runId = owed.runId;
      return;
    }
    // The caller is part-way through a reset, which a listener must not run inside.
    queueMicrotask(() => this.#tellStopped(owed));
  }

  /** The start still owed its end, forgotten here. */
  #takeStart(): RunStartedDetail | null {
    const owed = this.#owed;
    this.#owed = null;
    return owed;
  }

  /**
   * Whether the run about to start goes on from stored results. One that then fails offers
   * Continue in place of Retry, which would drop those results and run their tools again.
   * It holds past the failure, for a run joined under `data-detach-runs` that fails as well.
   */
  continues(on: boolean): void {
    this.#continues = on;
  }

  /** Offer Continue again for a run an earlier page left, drawn as its ending drew it. */
  restoreOffer(ending: ContinueRecord["ending"]): void {
    if ("limit" in ending) {
      this.#drawRoundLimit(this.#roundLimitText(ending.limit));
      return;
    }
    const { message, ...info } = ending.error;
    this.#continues = true;
    this.#drawFailure(message, info).classList.add("message--restored");
  }

  /** Let `control` offer Continue, alone: Retry would run again the tools whose results it goes on from. */
  #offerContinue(control: HTMLElement): void {
    this.#host.actions.withdrawRetry();
    this.#offered = control;
  }

  /** Take Continue off the screen. */
  #withdrawOffer(): void {
    this.#offered?.remove();
    this.#offered = null;
  }

  /**
   * A handler table for one AG-UI client. Every table built for the current
   * conversation draws into the same transcript and shares its bookkeeping, so
   * a continuation run reports into the interaction the user is looking at.
   *
   * `threadId` is the thread the client was built for, named on the
   * run-finished detail. Taken here rather than read when the run settles,
   * because a stopped run settles after the reset that stopped it, when the
   * thread on screen is already the next one.
   *
   * `offers` keeps what the client's runs leave to go on from, for a reload.
   */
  forClient(threadId: string, offers: ContinueOffers): AgUiClientHandlers {
    const ledger = this.#ledger;
    const attached = (): boolean => ledger === this.#ledger;
    const { onSettled, onError, onCancelled, ...drawing } = this.#tableFor(
      ledger,
      threadId,
      offers,
    );
    const guarded = whileAttached({ onError, onCancelled }, attached);
    return {
      ...whileAttached(drawing, attached),
      // Recorded outside the check, like the settle: a detached run's ending is
      // still true, and the ledger is the only place it can be kept for the report.
      onError: (message, runError) => {
        ledger.outcome = "failed";
        ledger.error = errorDetail(message, runError);
        guarded.onError(message, runError);
      },
      onCancelled: () => {
        ledger.outcome = "stopped";
        guarded.onCancelled();
      },
      onSettled: () => {
        if (attached()) {
          onSettled();
        }
        // Last, so a listener that refetches sees a transcript that has already
        // stopped changing -- and outside the check, because what a run did is
        // true whichever conversation is on screen when it ends.
        ledger.usage = { input: null, output: null };
        this.#host.runSettled(threadId, ledger.outcome);
        this.#dispatchRunFinished(ledger, threadId);
      },
    };
  }

  /**
   * The handler table itself, recording into `ledger`. {@link forClient}
   * decides how much of it still runs once the table is detached. An answer is
   * attributed to `threadId`, the thread the client was built for.
   */
  #tableFor(ledger: RunLedger, threadId: string, offers: ContinueOffers): AgUiClientHandlers {
    return {
      onTakesUp: (holder) => {
        // A refused start names its run, which may not be the one owed an end.
        if (holder === undefined || holder === this.#owed?.runId) {
          ledger.takesUp = true;
        }
      },
      onRunStart: (joined) => {
        // Per *round*, so guard on the turn: a run that calls three tools fires
        // this three times and the user needs telling once.
        if (!this.#host.running()) {
          ledger.announcedOutcome = false;
          this.#host.announcer.announce(this.#host.strings().announceResponding);
        }
        this.#host.setRunning(true);
        this.#withdrawOffer();
        offers.requested();
        // A run joined had started before this page asked, whatever the join then hears.
        if (joined) {
          offers.started();
        }
        // Opens the answer group on the turn's first run so the pending
        // indicator (and everything after) lands inside the well. Idempotent:
        // later rounds of the same turn reuse it.
        this.#host.transcript.runStarted();
      },
      onRunStarted: (runId) => {
        // A later round of the same interaction.
        if (ledger.runId !== null) {
          return;
        }
        const owed = this.#takeStart();
        if (owed !== null && ledger.takesUp) {
          ledger.runId = owed.runId;
          return;
        }
        if (owed !== null) {
          this.#tellStopped(owed);
        }
        ledger.runId = runId;
        this.#emit<RunStartedDetail>(RUN_STARTED_EVENT, { threadId, runId });
      },
      onStreamEvent: (type) => {
        if (type === "RUN_STARTED") {
          offers.started();
        }
        this.#host.transcript.heard();
        // The stream may stay open a while after the run it carried.
        if (type === "RUN_FINISHED") {
          this.#host.transcript.streamed();
        }
      },
      onReasoningStart: () => {
        // The model is thinking: a live thoughts region at the top of the
        // turn's answer group. A later round in the same turn finds the region
        // already there, and restarts its clock and its live label.
        this.#host.transcript.showThoughts().begin();
      },
      onReasoningDelta: (buffer) => {
        this.#host.transcript.showThoughts().stream(buffer);
      },
      onReasoningEnd: () => {
        // Settle the header to how long it took, but leave the region expanded
        // until the answer text starts: it collapses on the first text delta.
        this.#host.transcript.settleThoughts();
        this.#host.transcript.settling();
      },
      onTextDelta: (buffer) => {
        this.#host.transcript.streamed();
        // The answer has begun — fold the thoughts away so they don't crowd it.
        this.#host.transcript.collapseThoughts();
        this.#host.stream.queue(buffer);
        this.#host.stream.countDelta();
      },
      onTextEnd: (buffer, message, citations, metadata) => {
        this.#host.transcript.settling();
        // A text message that carried no content is a declaration, not an
        // answer, and drawing one puts an empty bubble above every tool call.
        //
        // `TOOL_CALL_START` names the assistant message a call belongs to, and
        // a response whose first part is a tool call has no text to open that
        // message with. pydantic-ai 2.37 started opening and closing an empty
        // one there so the id names a message the stream actually announced --
        // before that it named one no event carried, which a client could only
        // answer by inventing an id of its own that matches nothing echoed
        // back. So this envelope is a correctness fix upstream, it is legal
        // AG-UI, and any server may send one.
        //
        // `ConversationHistory.replay` already declines to draw a bubble for
        // an assistant message with no text. Without the same rule
        // here the live transcript and the reloaded one disagree about the
        // same conversation, which is the harder half of the bug to notice.
        if (buffer === "") {
          this.#host.stream.end();
          return;
        }
        const bubble = this.#host.stream.into(buffer);
        // Only reveal word-by-word when the message arrived at once. If it
        // streamed across multiple deltas it already revealed progressively, so
        // wrapping it now would replay the finished response one word at a time.
        // One delta is shown already too, where a frame passed before the end.
        if (this.#host.stream.deltas <= 1 && !this.#host.stream.painted) {
          this.#host.transcript.revealWords(bubble);
        }
        attachCopyButtons(bubble, this.#host.strings());
        const model = renderAnsweredByModel(metadata, this.#host.strings());
        if (model !== null) {
          bubble.append(model);
        }
        // A sibling, placed after the action row the attach below inserts.
        this.#host.transcript.appendFooter(bubble, {
          id: message.messageId,
          content: buffer,
          metadata,
          restored: false,
        });
        // Read against this message's own text: its offsets index what this
        // message streamed, not the copy the server may store joined to another.
        const sources = renderCitations(citations, buffer, this.#host.strings());
        if (sources !== null) {
          bubble.append(sources);
        }
        this.#host.actions.attach(bubble, message);
        this.#host.stream.end();
        this.#host.noteUnread(threadId);
      },
      onToolCallStart: (call) => {
        // A capability load may turn out to be a skill's notice, which only its arguments say.
        if (call.name === LOAD_CAPABILITY_TOOL) {
          return;
        }
        this.#host.transcript.settleThoughts();
        // Not in the ledger: a call that only started has not run.
        this.#host.transcript.startCard(call);
      },
      onToolCall: (call) => {
        // A call ends the reasoning before it, whether or not its end arrived,
        // and a turn of reasoning then calls has no text delta to settle it.
        this.#host.transcript.settleThoughts();
        // A skill activation is an ordinary `load_capability` tool call — the
        // deferred-capability mechanism pydantic-ai already uses — so it arrives
        // here rather than on a channel of its own. Render it as a notice and
        // *return*: falling through would show a raw tool card beside the chip,
        // which is worse than the card alone.
        if (this.#host.transcript.noticeIfSkillLoad(call, threadId)) {
          return;
        }
        // Recorded after the skill-load return: a capability load is the agent
        // arranging itself, not work a host's data could have moved under.
        ledger.tools.push({ id: call.id, name: call.name });
        this.#host.transcript.cardFor(call);
      },
      onActivity: (activityType, content, messageId) => {
        this.#host.activities.draw(messageId, activityType, content, true);
      },
      onCustomEvent: (name, value) => {
        if (name === INVALIDATE_CUSTOM_NAME) {
          this.#dispatchInvalidation(ledger, value);
          return;
        }
        if (name === SUBAGENT_CUSTOM_NAME) {
          this.#host.subagents.report(value);
          return;
        }
        // Acted on, then forwarded like any other name: hosts saw it before
        // the element knew it, and some may refetch their own lists on it.
        if (name === SKILLS_CHANGED_CUSTOM_NAME) {
          this.#host.skillsChanged();
        }
        if (name === CONNECTORS_NEED_CONNECT_CUSTOM_NAME) {
          this.#host.needsConnect(value);
        }
        if (name === GUIDES_OFFERED_CUSTOM_NAME) {
          this.#host.transcript.offerGuides(threadId, guideNamesFrom(value));
        }
        // Straight out to the host page, uninterpreted. This is the imperative
        // carrier: whatever it means, it means it to the page, not to the
        // transcript -- so it is dispatched and deliberately not rendered,
        // persisted or replayed. A host that does not know the name simply has
        // no listener, which is the graceful outcome the open field is for.
        this.#host.element.dispatchEvent(
          new CustomEvent<CustomAgentDetail>(CUSTOM_AGENT_EVENT, {
            detail: { name, value },
            bubbles: true,
            composed: true,
          }),
        );
      },
      // The delegation's own lifetime, on the protocol's events rather than the
      // CUSTOM channel its steps ride. Both end at the same panel.
      onSubAgentStarted: (subagentRunId, agent, parentToolCallId) => {
        this.#host.subagents.start(subagentRunId, agent, parentToolCallId);
      },
      onSubAgentFinished: (subagentRunId) => {
        this.#host.subagents.finish(subagentRunId);
      },
      onSubAgentError: (subagentRunId, message, code) => {
        this.#host.subagents.fail(subagentRunId, message, code);
      },
      onMessagesSnapshot: (messages, authoritative) => {
        // A reattach opens on the conversation as it stands, and nothing of the
        // run it joins is on screen yet, so that one is drawn: there is no
        // in-flight UI for it to destroy, and the replay then streams the run
        // into it as a run streams.
        if (authoritative) {
          this.#host.redraw(messages);
          return;
        }
        // Honoured for persistence and announced, not re-rendered.
        //
        // The store follows the server, because the server is authoritative
        // about what the conversation *is* -- and it would follow it anyway:
        // `@ag-ui/client` replaces `agent.messages` before any subscriber runs,
        // and the run loop persists `agent.messages`. Done in silence, the
        // screen and the store would disagree until a reload served a
        // transcript the reader had never seen.
        //
        // Not re-rendered from the snapshot: a snapshot can land mid-run, and rebuilding the
        // transcript then would destroy the in-flight run's own UI state -- the streaming
        // bubble, the open answer group, and every tool card keyed by call id,
        // some of which are still waiting on results. Telling the reader costs
        // none of that, and this is the same answer the same question already
        // got for compaction, one handler up.
        this.#host.transcript.appendNotice(
          "\u{1F504}",
          this.#host.strings().historyReplaced,
          "history-replaced",
        );
      },
      onToolResult: (toolCallId, content, outcome, answeredBy) => {
        const card = this.#host.transcript.card(toolCallId);
        if (card === undefined) {
          return;
        }
        // Settled as the server says it ended, not as "it ended": a refusal
        // settled as DONE is a green card, and a booking the server declined
        // reads, at a glance, as a booking that was made. An absent or
        // unrecognised outcome still means DONE, so a server that never states
        // one renders every call as done.
        card.settle(toolStatusFromOutcome(outcome), content, answeredBy);
        this.#host.childSessions.attach(card, content);
        this.#host.transcript.markServerSettled(toolCallId);
        ledger.serverSettled.add(toolCallId);
      },
      onTurnRefused: (content, attachments, mentions) => {
        // With its attachments: the tray let go of them with the send, so the
        // refused turn is the only copy left.
        this.#host.park({ content, attachments, mentions });
      },
      onActivityChanged: (messageId, activityType, content) => {
        this.#host.activities.draw(messageId, activityType, content, true);
      },
      onRunEnd: () => {
        // Per-round end; the button stays on Stop until the whole interaction
        // settles — the user must be able to cancel between tool rounds.
        this.#host.stream.end();
      },
      onUsage: (usage) => {
        ledger.usage = sumUsage(ledger.usage, usage);
      },
      onError: (message, runError) => {
        ledger.announcedOutcome = true;
        this.#host.announcer.announce(this.#host.strings().announceFailed);
        this.#host.transcript.runEnded();
        this.#withdrawOffer();
        // Otherwise there is nothing to keep, and what was kept went if a run started.
        if (this.#continues) {
          offers.left({ error: errorDetail(message, runError) });
        }
        this.#host.transcript.revealWords(this.#drawFailure(message, runError));
        this.#host.stream.end();
      },
      onCancelled: () => {
        // Deliberate stop, not a failure: keep whatever partial text already
        // streamed and add a muted note instead of an error bubble.
        ledger.announcedOutcome = true;
        offers.dropped();
        this.#host.announcer.announce(this.#host.strings().announceStopped);
        this.#host.transcript.appendStoppedNote();
        this.#host.stream.end();
      },
      onRoundLimit: (limit) => {
        ledger.outcome = "round-limit";
        ledger.announcedOutcome = true;
        offers.left({ limit });
        const text = this.#roundLimitText(limit);
        this.#host.announcer.announce(text);
        this.#drawRoundLimit(text);
      },
      onSettled: () => {
        // Terminal guarantee: whatever path ended the run, return to rest.
        if (!ledger.announcedOutcome) {
          this.#host.announcer.announce(this.#host.strings().announceAnswerReady);
        }
        if (ledger.outcome !== "failed") {
          this.#continues = false;
        }
        const line = usageLineText(this.#host.strings(), ledger.usage);
        const cut = ledger.outcome === "stopped" || ledger.outcome === "failed";
        if (line !== null && !cut && this.#host.showUsage()) {
          this.#host.transcript.appendUsageLine(line);
        }
        this.#host.transcript.runEnded();
        this.#host.setRunning(false);
        this.#host.stream.end();
        // A tool card still pending at settle would hang forever: a call Stop or
        // RUN_ERROR ended before it ran, a server tool whose result never
        // streamed because the connection dropped, an approved call Stop kept
        // from resuming. None of them finished and nobody refused them, so the
        // card says exactly that, in the words the client sends the agent for
        // the same call on the next request.
        for (const card of this.#host.transcript.cards()) {
          if (!card.settled) {
            card.settle(TOOL_CALL_STATUS.INTERRUPTED, this.#host.strings().callNotFinished);
          }
        }
        this.#host.transcript.closeGroup();
      },
    };
  }

  #roundLimitText(limit: number): string {
    return fillUiString(this.#host.strings().roundLimitReached, { n: limit });
  }

  /** The notice that a run met its round limit, which offers Continue. */
  #drawRoundLimit(text: string): void {
    const notice = renderRunNotice("\u23F8\uFE0E", text, "round-limit", {
      label: this.#host.strings().continueRun,
      onActivate: () => this.#host.continueRun(false),
      kind: "continue",
    });
    this.#offerContinue(notice);
    this.#host.transcript.ensureGroup().append(notice);
    this.#host.transcript.follow();
  }

  /**
   * A failure's bubble and what is offered under it: Retry, or Continue in its place.
   *
   * Not a `run-notice`: a notice reports something that is not a failure. Its action row is only
   * worth having for Retry, since there is nothing here worth copying and nothing to rate.
   */
  #drawFailure(message: string, runError: RunErrorInfo | undefined): HTMLDivElement {
    const bubble = this.#failedBubble(message, runError);
    if (this.#continues) {
      this.#host.actions.attach(bubble, { rateable: false, retryable: false });
      this.#offerContinue(
        this.#offer(bubble, "run-error-continue", this.#host.strings().continueRun, () => {
          void this.#host.continueRun(true);
        }),
      );
    } else {
      this.#host.actions.attach(bubble, { rateable: false });
    }
    // An over-long thread id fails every run on this thread, Retry included;
    // a new conversation mints fresh ids, so it is the one action that recovers.
    if (runError?.code === IDENTIFIER_TOO_LONG) {
      this.#offer(bubble, "run-error-offer", this.#host.strings().runErrorNewChat, () => {
        this.#host.newChat();
      });
    }
    return bubble;
  }

  /**
   * The failed bubble's words: a known code's string, the generic string for an
   * unknown one, a string for a 500 that says nothing of what failed, and else
   * the message, as for an over-long identifier, which names the field and limit.
   */
  #errorText(message: string, runError: RunErrorInfo | undefined): string {
    const code = runError?.code;
    const strings = this.#host.strings();
    if (code === undefined && runError?.status === 500 && !saysWhatFailed(message)) {
      return strings.runErrorServer;
    }
    if (code === undefined || code === IDENTIFIER_TOO_LONG) {
      return message;
    }
    switch (code) {
      case "timed_out":
        return strings.runErrorTimedOut;
      case "interrupted":
        return strings.runErrorInterrupted;
      case "stalled":
        return strings.runErrorStalled;
      case "unreachable":
        return strings.runErrorUnreachable;
      case "disconnected":
        // A stream that closed without ending the run has `connectionLost` for its message.
        return runError?.worded === true ? message : strings.runErrorDisconnected;
      default:
        return strings.runErrorFailed;
    }
  }

  /** The host's words for a failure, or `null` when it has none or its hook throws. */
  #formatted(detail: RunErrorDetail): string | Node | null {
    try {
      return this.#host.formatRunError()?.(detail) ?? null;
    } catch (error) {
      console.warn("ag-ui-chat: formatRunError threw", error);
      return null;
    }
  }

  /**
   * The failed bubble: an icon, then the host's words from `formatRunError` or
   * the default ones. The icon is an element rather than a glyph in the text, so
   * Copy and a screen reader read only the words. A string goes through the
   * bubble's own markdown path and its sanitiser; a node is the host's DOM.
   */
  #failedBubble(message: string, runError: RunErrorInfo | undefined): HTMLDivElement {
    const drawn = this.#formatted(errorDetail(message, runError));
    const words = drawn ?? this.#errorText(message, runError);
    const bubble = this.#host.appendMessage(
      MESSAGE_ROLE.ASSISTANT,
      typeof words === "string" ? words : "",
    );
    bubble.classList.add("message--failed");
    bubble.setAttribute("part", "message message-assistant message-failed");
    const text = document.createElement("div");
    text.className = "message-failed-text";
    text.append(...bubble.childNodes);
    if (typeof words !== "string") {
      text.append(words);
    }
    const icon = document.createElement("span");
    icon.className = "message-failed-icon";
    icon.setAttribute("part", "message-failed-icon");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = ICON_FAILED;
    bubble.replaceChildren(icon, text);
    return bubble;
  }

  /** Put a button named `part` under a failed `bubble` and its action row. */
  #offer(bubble: HTMLElement, part: string, label: string, press: () => void): HTMLElement {
    const offer = document.createElement("button");
    offer.type = "button";
    offer.className = "suggestion-chip run-error-offer";
    offer.setAttribute("part", part);
    offer.textContent = label;
    offer.addEventListener("click", press);
    (existingBar(bubble) ?? bubble).after(offer);
    this.#host.transcript.follow();
    return offer;
  }

  /**
   * Tell the host the interaction is over and what ran in it.
   *
   * Last thing in `onSettled`, so a listener that refetches sees a transcript
   * that has already stopped changing. `side` is read from the streamed-result
   * bookkeeping rather than from the tool list: whether a call executed on the
   * server is a fact about the run, and a name can appear on both sides across a
   * conversation.
   */
  #dispatchRunFinished(ledger: RunLedger, threadId: string): void {
    const tools: ToolRun[] = ledger.tools.map(({ id, name }) => ({
      name,
      side: ledger.serverSettled.has(id) ? "server" : "client",
    }));
    const invalidated = [...ledger.invalidated];
    ledger.tools.length = 0;
    ledger.serverSettled.clear();
    ledger.invalidated.clear();
    const { runId, takesUp, outcome, error } = ledger;
    ledger.runId = null;
    ledger.takesUp = false;
    ledger.outcome = "completed";
    ledger.error = null;
    // Something new that never started tells a run still owed its end first, as a start of it does.
    const owed = takesUp ? null : this.#takeStart();
    if (owed !== null) {
      this.#tellStopped(owed);
    }
    this.#emit<RunFinishedDetail>(RUN_FINISHED_EVENT, {
      threadId,
      ...(runId === null ? this.takeOwed() : { runId }),
      tools,
      invalidated,
      outcome,
      ...(error === null ? {} : { error }),
    });
  }

  /** Tell the end of a run that goes on without this chat, as one a switch cut off. */
  #tellStopped(started: RunStartedDetail): void {
    this.#emit<RunFinishedDetail>(RUN_FINISHED_EVENT, {
      ...started,
      tools: [],
      invalidated: [],
      outcome: "stopped",
    });
  }

  #emit<T>(type: string, detail: T): void {
    this.#host.element.dispatchEvent(
      new CustomEvent<T>(type, { detail, bubbles: true, composed: true }),
    );
  }

  /**
   * Route one invalidation to the host, and remember it for the run summary.
   *
   * Dispatched immediately rather than only at the end, because that is what
   * makes a long multi-step run feel live -- the list refreshes as the third of
   * eight writes lands. The accumulated set rides
   * {@link RUN_FINISHED_EVENT} as well, so a host that would rather refetch once
   * upgrades by reading one extra field instead of adding a listener.
   *
   * Nothing is rendered, persisted or replayed. An invalidation is an
   * imperative: it has no place in the transcript and no meaning once acted on,
   * and replaying one on every thread load would be a refetch storm. That is the
   * whole reason the server sends it as `CUSTOM` rather than as an activity.
   */
  #dispatchInvalidation(ledger: RunLedger, value: unknown): void {
    const payload = (value ?? {}) as { keys?: unknown; reason?: unknown };
    // Defensive about the payload, not about the name: `value` is typed
    // `unknown` by the protocol, so a server can put anything there, and a
    // malformed announcement must not take the run down with it.
    const keys = Array.isArray(payload.keys)
      ? payload.keys.filter((key): key is string => typeof key === "string")
      : [];
    if (keys.length === 0) {
      return;
    }
    for (const key of keys) {
      ledger.invalidated.add(key);
    }
    this.#emit<InvalidateDetail>(INVALIDATE_EVENT, {
      keys,
      reason: typeof payload.reason === "string" ? payload.reason : null,
    });
  }
}

/** `totals` with each entry of `usage` added, side by side. */
function sumUsage(totals: UsageTotals, usage: readonly TokenUsage[]): UsageTotals {
  let { input, output } = totals;
  for (const entry of usage) {
    input = addTokens(input, entry.inputTokens);
    output = addTokens(output, entry.outputTokens);
  }
  return { input, output };
}

/** The string names of an `ag_ui.guides_offered` value, or none when it has no list. */
function guideNamesFrom(value: unknown): readonly string[] {
  if (typeof value !== "object" || value === null) {
    return [];
  }
  const names: unknown = (value as Record<string, unknown>)["names"];
  return Array.isArray(names) ? names.filter((name) => typeof name === "string") : [];
}
