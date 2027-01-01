import { type AbstractAgent, randomUUID } from "@ag-ui/client";
import { contentToText, type Interrupt, type Message } from "@ag-ui/core";
import { MESSAGE_ROLE, TOOL_CALL_STATUS, TOOL_OUTCOME } from "../../constants.js";
import type { ActivityRegistry } from "../../core/activity_registry.js";
import type { AgUiClient } from "../../core/agui_client.js";
import { messageAttachments } from "../../core/attachment.js";
import type { ClientSeed } from "../../core/client_seed.js";
import {
  type ClientConversationStore,
  type ContinueRecord,
  type ForkRecord,
  KEPT_UNDER,
  type NavigationCheckpoint,
  SessionStorageStore,
  type ThreadMeta,
  type ThreadStatus,
} from "../../core/conversation_store.js";
import type { ThreadDetail } from "../../core/events/thread_detail.js";
import { type MentionRef, messageMentions } from "../../core/mention.js";
import type { MessageRole } from "../../core/message_role.js";
import { mintThread } from "../../core/mint_thread.js";
import {
  RemoteConversationStore,
  SERVER_MESSAGES,
  STOPPED_AT,
} from "../../core/remote_conversation_store.js";
import { RunIndex } from "../../core/run_index.js";
import { toolStatusFromOutcome } from "../../core/tool_outcome.js";
import { turnsBefore } from "../../core/turns_before.js";
import { userTurnText } from "../../core/user_turn_text.js";
import { answerUnansweredCalls, metadataOrTopLevel, toolCallIds } from "../../core/utils.js";
import type { MaybeAsync } from "../../core/when_ready.js";
import { skillNameFrom } from "../../skills/skill_name_from.js";
import type { ToolCatalog } from "../../tools/tool_catalog.js";
import { childSessionMessage } from "../progress/child_session_message.js";
import type { ChildSessions } from "../progress/child_sessions.js";
import { messageOrigin, WAKE_ORIGIN } from "../progress/message_origin.js";
import type { AnswerActions } from "../transcript/answer_actions.js";
import { renderAnsweredByModel } from "../transcript/answered_by_model.js";
import { renderAttachmentChips } from "../transcript/attachment_chips.js";
import { markMentions } from "../transcript/mark_mentions.js";
import { renderCitations } from "../transcript/render_citations.js";
import type { Transcript } from "../transcript/transcript.js";
import type { UiStrings } from "../ui_strings.js";
import type { CheckpointMenu, CheckpointVerb } from "./checkpoint_menu.js";
import { keptContinue } from "./kept_continue.js";
import { LoadFailure } from "./load_failure.js";
import { postToFork } from "./post_to_fork.js";
import { resumableRun } from "./resumable_run.js";
import { showRestoring } from "./show_restoring.js";
import type { ThreadDrawer } from "./thread_drawer.js";

/** A restore of the conversation already on screen, which stays until the new one has loaded. */
export interface InPlaceRestore {
  /**
   * Clear the conversation for the replay; the function returned runs once it is drawn. `null`
   * to leave it, when it has moved on since the restore began.
   */
  readonly clear: () => (() => void) | null;
  /** The restore drew nothing: no messages came, or `clear` returned `null`. */
  readonly failed: () => void;
  /** The restore is on screen: the names of the tools whose calls it added, in order. */
  readonly drew: (called: readonly string[]) => void;
}

/** What conversation history needs from the element that owns it. */
export interface ConversationHistoryHost {
  /**
   * The custom element: the attributes history reads and stamps, and the
   * `this` a host's `agentFactory` and `navigationResult` are called with.
   */
  readonly element: HTMLElement;
  /** The `data-runs-url` route, or `null` when unset or undeclared. */
  readonly surfaceUrl: () => string | null;
  /** The conversation list, which the element builds and renders. */
  readonly drawer: ThreadDrawer;
  /** The checkpoint panel, which the element builds and renders. */
  readonly checkpoints: CheckpointMenu;
  /** The transcript a restored conversation is replayed into. */
  readonly transcript: Transcript;
  /** The action row under each finished answer. */
  readonly actions: AnswerActions;
  /** The activity renderers, which redraw a restored activity. */
  readonly activities: ActivityRegistry;
  /** The frontend tools, whose renderers a restored call is redrawn with. */
  readonly tools: ToolCatalog;
  /** Links a restored `start_session` or `delegate_to` card to its child session. */
  readonly childSessions: ChildSessions;
  /** The composer, whose text a continuation sends. */
  readonly input: HTMLTextAreaElement;
  /** The one-line hint above the composer. */
  readonly hint: HTMLDivElement;
  /** The resolved string table. */
  readonly strings: () => UiStrings;
  /** The element's `allowImages`, read per render. */
  readonly allowImages: () => boolean;
  /** The element's `conversationStore`, read per use. */
  readonly conversationStore: () => ClientConversationStore;
  /** The element's `navigationResult`. */
  readonly navigationResult: () => (checkpoint: NavigationCheckpoint) => unknown;
  /** The request headers, having first reported the destination if it is foreign. */
  readonly headersFor: (url: string) => MaybeAsync<Record<string, string>>;
  /** The configured cookie policy as `fetch` spells it. */
  readonly requestCredentials: () => RequestCredentials | undefined;
  /** The element's `retryUnauthorized`, read per request. */
  readonly retryUnauthorized: () => boolean;
  /** The element's `appendMessage`, which a restored bubble opens through. */
  readonly appendMessage: (role: MessageRole, content: string) => HTMLDivElement;
  /**
   * Draw a turn the user sent and dispatch the submit event, as the element's
   * own send does before it starts a run.
   */
  readonly announceTurn: (content: string, mentions: readonly MentionRef[]) => void;
  /**
   * Take the turn `content` out of the composer, recorded for arrow-key recall
   * as the element's own send records one, and return what it mentions.
   */
  readonly takeTurn: (content: string) => readonly MentionRef[];
  /** Put a turn {@link takeTurn} took back in the composer, unless something is there. */
  readonly putBackTurn: (content: string, mentions: readonly MentionRef[]) => void;
  /**
   * A continuation has ended, whether or not it ever ran.
   *
   * The composer parks a turn typed while one is in flight, and learns a run
   * has settled from its own events -- which never arrive for a continuation
   * that failed before starting one. Without this, such a turn stayed parked
   * with nothing left to release it.
   */
  readonly continuationEnded: () => void;
  /** The conversation on screen is no longer held back while its store answers. */
  readonly loadingEnded: () => void;
  /**
   * Clear the conversation on screen for a fork about to replace it, keeping
   * the composer, its recall and its attachments.
   */
  readonly leaveThread: () => void;
  /** The element's `sendMessage`, with no attachments. */
  readonly send: (content: string, mentions: readonly MentionRef[]) => Promise<boolean>;
  /** Draw `messages` in place of the transcript, keeping the attachment tray. */
  readonly redraw: (messages: readonly Message[]) => void;
  /** Whether the store in use reads its threads from the server `data-threads-url` names. */
  readonly readsServerThreads: () => boolean;
  /**
   * Whether the server may keep the conversations, but the chat has not learnt so: the capabilities
   * document has not answered, could not be read, or names the threads and is not applied yet.
   */
  readonly threadsUnsure: () => boolean;
  /**
   * Wait for the capabilities document and take up what it says, which remounts the chat onto the
   * server's threads when it names them. Resolves {@link threadsUnsure} as it then stands.
   */
  readonly readThreads: () => Promise<boolean>;
  /**
   * Run `restore`, and wait too for the one that took its place if the element was put back on the
   * page meanwhile, as taking up a capabilities document does.
   */
  readonly throughRemounts: (restore: () => Promise<void>) => Promise<void>;
  /** Ask for a capabilities document that could not be read again, while {@link threadsUnsure}. */
  readonly askThreadsAgain: () => void;
  /** The conversation's own client, or `null` until one is built. */
  readonly client: () => AgUiClient | null;
  /** The conversation's own client, built on first use. */
  readonly ensureClient: () => AgUiClient;
  /**
   * A client from the same construction as the conversation's own, differing
   * only in what `seed` says. A continuation's comes from here so that nothing
   * added to one can be missing from the other.
   */
  readonly buildClient: (seed: ClientSeed) => AgUiClient;
  /**
   * Forget the conversation's own client, so the next one is built from
   * {@link ConversationHistory.restored}. Nothing is cancelled: this is for a
   * client that is not running.
   */
  readonly releaseClient: () => void;
  /**
   * Whether an interaction is in flight, which the composer owns: from the
   * moment a send or a retry is taken, or a restore starts loading, not only
   * once its run has started.
   */
  readonly running: () => boolean;
  /**
   * Hold the composer as a send holds it from the moment it is taken: the
   * built-in Send parks its turn, a Retry and a pick refuse. Let go of when the
   * run starts, by a Stop, or by {@link RunHold.release}.
   *
   * A host's send refuses too, unless `restored` is given: then the hold is a
   * restore's with no run to resume, and a host's send waits for `restored` to
   * settle and sends after it, with the conversation drawn. `restored` settles
   * once that restore has ended, or has been stopped, and never rejects.
   */
  readonly holdRun: (restored: Promise<void> | null) => RunHold;
  /**
   * Let go of the in-flight run here: the request is aborted, and a run that
   * asked to detach goes on on the server. What leaving a thread does.
   */
  readonly cancelRun: () => void;
  /** Stop the in-flight run, on the server too when it detached: what deleting it does. */
  readonly stopRun: () => void;
  /**
   * Whether `threadId` has a run in flight on the server that this element can
   * rejoin, never rejecting; `null`, asking nothing, without `data-detach-runs`
   * and `data-threads-url`.
   */
  readonly runningOnServer: (threadId: string) => Promise<boolean> | null;
  /**
   * The store could not say what `threadId`'s run waits on. Whether it may be waiting, so that the
   * next check restores the thread again: not when {@link runningOnServer} heard that it is over.
   */
  readonly approvalsUnknown: (threadId: string) => boolean;
  /** Join the run in flight on the thread on screen, through the conversation's own client. */
  readonly reattach: () => void;
  /** Offer the approvals the thread on screen's run is parked on, and resume it with the answers. */
  readonly answerParked: (approvals: readonly Interrupt[]) => void;
  /** Drop the in-memory run and transcript, leaving the thread untouched. */
  readonly resetState: () => void;
  /** Swap the composer between Send and Stop, which the composer owns. */
  readonly setRunning: (running: boolean) => void;
  /**
   * Say the conversation on screen changed, once its transcript is replaced.
   * The element fills in the thread it replaced, which it last reported.
   */
  readonly threadChanged: (threadId: string, reason: ThreadDetail["reason"]) => void;
  /** Hear the rows the conversation list was just given, for the title on screen. */
  readonly threadsListed: (threads: readonly ThreadMeta[]) => void;
  /** The status the thread list the element holds gives `threadId`, or `null`. */
  readonly listedStatus: (threadId: string) => ThreadStatus | null;
  /** Say `message` to a screen reader, unless the chat is collapsed. */
  readonly announce: (message: string) => void;
  /** Clear what stands on screen of a conversation that did not load, now that it has. */
  readonly clearUnloaded: () => void;
  /** Such a conversation is drawn, by whichever restore loaded it: its title is known now. */
  readonly nowLoaded: () => void;
  /** Offer Continue for a run an earlier page left, under the conversation just drawn. */
  readonly offerContinue: (ending: ContinueRecord["ending"]) => void;
  /** What ends once the server has answered the last stop it was told of in the thread, if any. */
  readonly stopTold: (threadId: string) => Promise<unknown> | undefined;
  /** How many rounds of page tools one send may take in this chat. */
  readonly roundLimit: () => number;
  /** A thread was deleted, so whatever the element kept about it goes too. */
  readonly threadDeleted: (threadId: string) => void;
}

/**
 * A hold {@link ConversationHistoryHost.holdRun} took.
 *
 * It says nothing about whether the restore that took it was stopped. A
 * restore asks its generation that, because a host's send that waited on a
 * restore with no run to resume takes the hold over from it, and a restore
 * stopped by a newer one finds that one's hold in its place -- see
 * {@link ConversationHistory.rehydrate}.
 */
interface RunHold {
  /**
   * Let go, if nothing else has, and send what the composer parked behind it,
   * because no run is going to settle and send it.
   */
  readonly release: () => void;
  /** Whether nothing has let go of it, which for a hold no host's send waits on means no Stop. */
  readonly held: () => boolean;
  /** Take it again, after a Stop let go of it. */
  readonly retake: () => void;
}

/**
 * A forked thread whose earlier turns are still only on the server: what its
 * client is built with in place of the ordinary seed.
 */
interface Fork extends Required<Pick<ClientSeed, "endpoint" | "earlier">> {
  /** The run it was forked from. */
  readonly run: string;
  /** The id of the first turn sent in it, once there is one: a history with turns ahead of it is whole. */
  first: string | null;
  /** Whether it was read back from this tab, so the server may hold answers this page has not seen. */
  readonly restored: boolean;
  /** Make an agent sending to {@link endpoint} post what the fork takes. */
  readonly prepare: (agent: AbstractAgent) => void;
}

/**
 * The conversation a restore set out to restore: which restore, by its
 * generation, and the record and thread it reads.
 */
interface RestoreClaim {
  readonly generation: number;
  readonly record: ClientConversationStore | string;
  readonly threadId: string;
}

/**
 * Which conversation is on screen, and how one gets there: restoring it from
 * the store, switching to another from the conversation list, and continuing
 * a run from the checkpoint panel.
 *
 * The one writer of the active thread's id and of the messages a restore
 * seeded the next client with. The element reads both when it builds its
 * client, and asks for a transition -- adopt the store's thread, mint a new
 * one -- rather than writing either. Clearing the run, the transcript and the
 * composer around a transition stays the element's, because it spans every
 * part of it; history calls back for that.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class ConversationHistory {
  readonly #host: ConversationHistoryHost;
  /** The active thread's id. Empty until the element connects. */
  #threadId = "";
  /**
   * The conversation as last written for the next client the element builds to
   * start from: what the last restore replayed, or what a checkpoint
   * continuation last saved after it. Emptied with the rest of the in-memory run.
   */
  #restored: readonly Message[] = [];
  /**
   * Counts the conversations cleared away, so a continuation can tell whether
   * the one it continued is still on screen when it saves.
   */
  #cleared = 0;
  /**
   * Which restore may draw: bumped by every rehydrate, and by every clear of
   * the conversation on screen. A restore whose generation is stale draws
   * nothing more and resumes nothing: a newer one has started, or New chat, a
   * thread switch or a `user-key` handover has cleared what it was restoring.
   */
  #generation = 0;
  /**
   * The conversation the latest restore claimed, written by every restore as
   * it starts; `null` before the first. It speaks for the restore now current
   * only while its generation is the current one, because clearing the
   * conversation moves that on. See `#forgetStopped` for the one reader.
   */
  #claim: RestoreClaim | null = null;
  /** Built lazily from `data-runs-url`, again when that changes; `null` when the host didn't opt in. */
  #runIndex: RunIndex | null = null;
  /** The URL {@link #runIndex} was built from. */
  #runsUrl = "";
  /**
   * The checkpoint continuation in flight, so stopping the conversation's run
   * reaches it. `null` when none is running.
   */
  #continuation: AgUiClient | null = null;
  /**
   * Settles what a host's send waits on while the restore now current, one
   * with no run to resume, loads and replays; `null` when no such restore is
   * under way. Called when that restore ends, and as soon as it is stopped by
   * anything that moves the generation, so a send waiting on a conversation
   * that is no longer on screen hears so at once rather than when an
   * abandoned load answers.
   *
   * Also what tells a pick refused for a load from one refused for a run.
   */
  #loading: (() => void) | null = null;
  /** The fork on screen until its earlier turns are drawn, or `null`. */
  #fork: Fork | null = null;
  /** Set while {@link drawFork} lets go of its hold, which sends the turn it read for. */
  #forkRead = false;
  /** What says that the conversation on screen could not be loaded, until it has; or `null`. */
  #unloaded: LoadFailure | null = null;
  /** Whether that restore had a run to resume, which leaving the thread then stops. */
  #unresumed = false;
  /** The hold of a restore that does not know yet whether the server keeps the conversation. */
  #awaiting: RunHold | null = null;
  /** The hold of the restore under way, or `null` once it has ended or been cleared away. */
  #holding: RunHold | null = null;
  /** Takes away what says that the conversation is loading; `null` while nothing is to say so. */
  #endLoading: (() => void) | null = null;
  /** The thread switch under way and the promise that settles it, or `null`. */
  #switching: { readonly threadId: string; readonly done: Promise<void> } | null = null;
  /** Counts the listings of the drawer and of the checkpoints, whose latest alone is drawn. */
  #listing = 0;
  #runListing = 0;
  /** The rows the drawer holds and the store they are of, whose next listing may fail. */
  #listed: {
    readonly store: ClientConversationStore;
    readonly threads: readonly ThreadMeta[];
  } | null = null;
  /** The last change asked of each thread, whose refusal alone is said. Emptied for the next person. */
  readonly #asked = new Map<string, object>();
  /** The store beside which the checkpoint panel's runs were read, or `null` before any were. */
  #runsOf: ClientConversationStore | null = null;

  constructor(host: ConversationHistoryHost) {
    this.#host = host;
  }

  /** The active thread's id. */
  get threadId(): string {
    return this.#threadId;
  }

  /** The conversation as last written, for seeding the next client. */
  get restored(): readonly Message[] {
    return this.#restored;
  }

  /** The checkpoint continuation in flight, or `null` when none is running. */
  get continuation(): AgUiClient | null {
    return this.#continuation;
  }

  /** What the forked thread on screen builds its client with, until it is drawn whole; or `null`. */
  get fork(): Fork | null {
    return this.#fork;
  }

  /** Whether the conversation on screen could not be loaded, so that nothing may be sent into it. */
  get unloaded(): boolean {
    return this.#unloaded !== null;
  }

  /** Whether a keyboard's focus is on the button of the line that says so. */
  get unloadedFocused(): boolean {
    return this.#unloaded?.focused === true;
  }

  /** Whether the restore under way waits to learn if the server keeps the conversation. */
  get awaitsThreads(): boolean {
    return this.#awaiting !== null;
  }

  /** Hold the composer for the restore under way again: a Stop ends a send that waited, not it. */
  holdAgain(): void {
    this.#holding?.retake();
  }

  /** Load a conversation that could not be loaded again, and say so when it still cannot be. */
  async loadAgain(): Promise<void> {
    // A store that rejects has not loaded it either.
    await this.rehydrate(null).catch(() => undefined);
    this.sayUnloaded();
  }

  /** Say so to a screen reader, when it is so. */
  sayUnloaded(): void {
    if (this.#unloaded !== null) {
      this.#host.announce(this.#unloaded.text);
    }
  }

  /** Point at the thread the store says is active. */
  adoptActiveThread(): void {
    this.#threadId = this.#host.conversationStore().threadId();
  }

  /** Make a freshly minted thread the active one. */
  startThread(): void {
    this.#stopUnresumed();
    this.#threadId = mintThread(this.#host.conversationStore());
  }

  /** Leaving a thread stops the run a failed load left waiting to resume, as it stops any other. */
  #stopUnresumed(): void {
    if (this.#unresumed) {
      this.#unresumed = false;
      this.#host.conversationStore().saveCheckpoint(this.#threadId, null);
    }
  }

  /**
   * Stop the checkpoint continuation in flight, if there is one.
   *
   * A continuation runs on a client of its own, which the element never held,
   * so Stop cancelled the conversation's client and left this one streaming:
   * the button read Stop and did nothing, and New chat, a thread switch or
   * removing the element carried on drawing the resumed answer into whatever
   * came next. The element calls this wherever it stops its own run.
   */
  stopContinuation(): void {
    this.#continuation?.cancel();
    this.#continuation = null;
  }

  /** Forget the messages the last restore seeded, with the rest of the run. */
  forgetRestored(): void {
    this.#forgetSeeded();
    this.#awaiting = null;
    this.#holding = null;
    this.#sayLoaded();
    // A restore still loading or replaying must stop too, or New chat during a
    // slow load would draw the conversation being left into the new one and hand
    // it to the new chat's client as its history.
    this.#generation += 1;
    // A host's send waiting on that restore is addressed to the conversation
    // just cleared. The element's Stop has let go of it already; this wakes it
    // to find so, rather than leaving it waiting on a load nobody wants -- for
    // good, if that load never answers. The drop tests in
    // `ag_ui_chat_send_during_restore.test.ts` hang without it.
    this.#endWait();
  }

  /** {@link forgetRestored} short of stopping a restore, which one in place does for itself. */
  #forgetSeeded(): void {
    this.#restored = [];
    this.#fork = null;
    if (this.#unloaded !== null) {
      this.#unloaded = null;
      // Which may say that this conversation could not be loaded.
      this.#host.hint.hidden = true;
    }
    // The element clears the conversation through here, so a continuation
    // still saving afterwards learns the conversation is no longer this one.
    this.#cleared += 1;
  }

  /** Settle what waits on the restore now loading, if anything does, and forget it. */
  #endWait(): void {
    const end = this.#loading;
    this.#loading = null;
    end?.();
  }

  /** Delete the active thread if nothing was ever sent in it. */
  reapUnsent(): void {
    // A thread nothing was ever sent in has nothing to come back to, and the
    // drawer never listed it — so reap it here rather than strand one record
    // per press of a button whose whole use is being pressed again.
    if (this.#host.conversationStore().isUnsent?.(this.#threadId) === true) {
      this.#host.conversationStore().clear(this.#threadId);
    }
  }

  /** The run index, built once per `data-runs-url`; `null` when unset. */
  runs(): RunIndex | null {
    const url = this.#host.surfaceUrl();
    if (url === null || url === "") {
      return null;
    }
    if (this.#runIndex === null || this.#runsUrl !== url) {
      this.#runsUrl = url;
      this.#runIndex = new RunIndex(
        url,
        () => this.#host.headersFor(url),
        () => this.#host.requestCredentials(),
        () => this.#host.retryUnauthorized(),
      );
    }
    return this.#runIndex;
  }

  /** Open the conversation list, dismissing the checkpoint panel. */
  openThreads(): void {
    // Two overlapping surfaces, so opening one dismisses the other. Clicking away
    // already covers the built-in buttons, but a host driving its own chrome
    // through these methods raises no pointer event — and the drawer would then
    // open *underneath* a popover still floating over it.
    this.#host.checkpoints.close();
    void this.refreshDrawer();
    this.#host.drawer.open();
  }

  /** Open the checkpoint panel, dismissing the conversation list. */
  openCheckpoints(): void {
    // The other half of the pair — see `openThreads`.
    this.#host.drawer.close();
    void this.#refreshCheckpoints();
    this.#host.checkpoints.open();
  }

  /**
   * Switch the active conversation to an existing thread and replay it.
   *
   * A call for the thread a switch is already loading is handed that switch's
   * own promise, so it settles when the thread is drawn rather than at once,
   * before the replay.
   *
   * A store that rejects the load leaves the element on the thread it was on:
   * the switch has already cleared the transcript, so it points back at the
   * old thread and draws it again, saying nothing, and then rejects with the
   * store's error. Left as it was, the element named a thread it was not
   * showing and never reported it.
   */
  switchThread(threadId: string): Promise<void> {
    if (threadId === this.#threadId) {
      return this.#switching?.threadId === threadId ? this.#switching.done : Promise.resolve();
    }
    const previous = this.#threadId;
    const done = this.#switchTo(threadId, previous).finally(() => {
      if (this.#switching === entry) {
        this.#switching = null;
      }
    });
    const entry = { threadId, done };
    this.#switching = entry;
    return done;
  }

  async #switchTo(threadId: string, previous: string): Promise<void> {
    this.#host.cancelRun();
    this.#host.resetState();
    this.#stopUnresumed();
    this.#host.conversationStore().setActiveThread(threadId);
    this.#threadId = threadId;
    this.#host.setRunning(false);
    try {
      await this.#host.throughRemounts(() => this.rehydrate("switch"));
    } catch (error) {
      // Only while this switch is still the one on screen: a newer switch, a
      // new chat or a delete has moved the thread on, and undoing that would
      // put the old one back over it.
      if (this.#threadId === threadId) {
        this.#threadId = previous;
        this.#host.conversationStore().setActiveThread(previous);
        // Drawn again without a word: the thread on screen is the one the last
        // event reported, so there is nothing to tell a host. A store that
        // cannot answer for it either leaves the screen as it is.
        await this.rehydrate(null).catch(() => undefined);
      }
      throw error;
    }
  }

  /**
   * Rename a thread, then reload the list that shows its title. `refused` is called with the list
   * that holds the old title again, if the store could not keep the new one.
   */
  renameThread(
    threadId: string,
    title: string,
    refused: (threads: readonly ThreadMeta[]) => void,
  ): void {
    this.#host.conversationStore().renameThread(threadId, title);
    void this.#sayRefused(threadId, "rename", refused);
    void this.refreshDrawer();
  }

  /** Wait for the change just asked of the store, and say at the thread's row if it was refused. */
  async #sayRefused(
    threadId: string,
    change: "rename" | "delete",
    refused?: (threads: readonly ThreadMeta[]) => void,
  ): Promise<void> {
    const ask = {};
    this.#asked.set(threadId, ask);
    const inDrawer = this.#host.drawer.asking;
    const refusal = (await this.#host.conversationStore().changeRefused?.(threadId)) ?? null;
    if (refusal === null || !this.#host.element.isConnected) {
      return;
    }
    await this.refreshDrawer();
    const last = this.#asked.get(threadId);
    if (last === undefined) {
      return;
    }
    refused?.(this.#listed?.threads ?? []);
    if (last === ask) {
      this.#host.drawer.setRefused(threadId, change, refusal.reason, inDrawer);
    }
  }

  /** Another person is here: let go of the last one's lists, those still on their way included. */
  forgetLists(): void {
    this.#listing += 1;
    this.#runListing += 1;
    this.#listed = null;
    this.#runsOf = null;
    this.#asked.clear();
    this.#host.drawer.forget();
    this.#host.checkpoints.setRuns([]);
  }

  /** Read the lists again after {@link forgetLists}: the drawer's, and the runs while they are open. */
  refreshLists(): void {
    void this.refreshDrawer();
    if (this.#host.checkpoints.open_) {
      void this.#refreshCheckpoints();
    }
  }

  /** Delete a thread; if it was the active one, fall back to a fresh chat. */
  deleteThread(threadId: string): void {
    const wasActive = threadId === this.#threadId;
    if (wasActive) {
      this.#host.stopRun();
    }
    this.#host.conversationStore().clear(threadId);
    void this.#sayRefused(threadId, "delete");
    this.#host.threadDeleted(threadId);
    if (wasActive) {
      this.#host.resetState();
      this.adoptActiveThread();
      this.#host.setRunning(false);
      // No replay to wait for: the thread that took its place is a fresh one.
      this.#host.threadChanged(this.#threadId, "delete");
    }
    void this.refreshDrawer();
  }

  /**
   * Reload the drawer's thread list, marking the active thread. A list that could not be read says
   * so over the rows the store still gives, or over the ones there are where the store rejects.
   */
  async refreshDrawer(): Promise<void> {
    this.#listing += 1;
    const listing = this.#listing;
    const store = this.#host.conversationStore();
    // A list known to be empty keeps saying so: a refresh follows each run, and would blink it.
    if (this.#listed?.store !== store) {
      this.#host.drawer.setLoading();
    }
    let threads: readonly ThreadMeta[] | null = null;
    try {
      threads = await store.listThreads();
    } catch {
      // A store that rejects has not read its list either.
    }
    if (listing !== this.#listing) {
      return;
    }
    if (store !== this.#host.conversationStore()) {
      // The host gave another meanwhile, as it may for another person.
      return this.refreshDrawer();
    }
    const failed = threads === null || store.listFailed?.() === true;
    const rows = threads ?? (this.#listed?.store === store ? this.#listed.threads : []);
    this.#listed = { store, threads: rows };
    this.#host.drawer.setThreads(rows, this.#threadId, failed ? () => this.refreshDrawer() : null);
    if (threads !== null) {
      this.#host.threadsListed(threads);
    }
  }

  /** Load the checkpoint panel with the runs that can actually be continued. */
  async #refreshCheckpoints(): Promise<void> {
    this.#runListing += 1;
    const listing = this.#runListing;
    const store = this.#host.conversationStore();
    const index = this.runs();
    if (this.#runsOf !== store) {
      this.#host.checkpoints.setLoading();
    }
    const runs = (await index?.list()) ?? [];
    if (listing !== this.#runListing) {
      return;
    }
    if (index?.listFailed() === true) {
      if (this.#runsOf !== null && this.#runsOf !== store) {
        // The rows are another agent's.
        this.#runsOf = null;
        this.#host.checkpoints.setRuns([]);
      }
      this.#host.checkpoints.setFailed(() => this.#refreshCheckpoints());
      return;
    }
    this.#runsOf = store;
    // Found among all of them, before the rows without a snapshot are dropped:
    // a newest run that cannot be resumed must not hand its place to an older one.
    this.#host.checkpoints.setRuns(
      runs.filter((run) => run.continuable),
      resumableRun(runs, this.#threadId),
    );
  }

  /**
   * Continue `runId` as a **new** run, seeded server-side from its snapshot:
   * a fork in a thread of its own ({@link #openFork}), a resume in this one.
   *
   * A resume is offered on the thread's newest run alone, and asked about again
   * here, since a panel can have been open while another page added a turn: the
   * server writes the thread as the named run left it, and cuts what came after.
   *
   * Uses a short-lived agent pointed at the resume endpoint and seeded with no
   * history, because that endpoint supplies the prior turns from the snapshot
   * and re-sending them would duplicate. A separate agent makes that structural
   * and mints the fresh `run_id` the endpoint also requires. It answers the
   * first request only: what a page tool or an approval sends back goes to the
   * ordinary endpoint with the whole conversation, since the snapshot holds no
   * call for it to answer.
   *
   * Built by the same construction as the conversation's own client, so the
   * continuation streams into the same transcript the user is looking at and
   * runs under the same state, tools and bounds. It is the run in flight while
   * it lasts: {@link stopContinuation} is how the element's Stop reaches it.
   *
   * What it adds joins the conversation. Its saves write the conversation on
   * screen ahead of its exchange, and each one hands that whole list to the
   * next client the element builds, so the next ordinary message is sent with
   * the exchange it follows. The conversation's own client never held it, and
   * was sending without it.
   */
  async continueRun(runId: string, verb: CheckpointVerb): Promise<void> {
    const index = this.runs();
    if (index === null) {
      // Unreachable from the built-in control: the header button is only
      // rendered when `runs()` is configured, so a row to pick cannot exist
      // without one. A host calling `openCheckpoints()` regardless gets the
      // documented empty panel, which has no rows either. Typed, not silent.
      return;
    }
    if (this.#refused()) {
      return;
    }
    if (verb === "fork") {
      await this.#openFork(index.forkUrl(runId));
      return;
    }
    const content = this.#host.input.value.trim();
    // Typed in the composer and sent by a press, so it is recallable as any
    // other turn is. Recorded as it leaves the box, where the element's own
    // send records one, rather than once it is sent: the box is empty from
    // here, and a continuation that fails before its run starts has still
    // taken the turn out of it.
    const mentions = this.#host.takeTurn(content);
    // Held from the pick, so a turn typed while the index answers parks behind
    // this one, and let go of only once the continuation holds in its place.
    const hold = this.#host.holdRun(null);
    try {
      const refusal = await this.#resumeRefusal(index, runId);
      if (!hold.held()) {
        return;
      }
      if (refusal !== null) {
        this.#host.putBackTurn(content, mentions);
        this.#refuse(refusal);
        return;
      }
      await this.#sendResumed(index.resumeUrl(runId), content, mentions, hold);
    } finally {
      hold.release();
    }
  }

  /** Why `runId` cannot be resumed as things stand now, or `null` when it can. */
  async #resumeRefusal(index: RunIndex, runId: string): Promise<string | null> {
    const strings = this.#host.strings();
    const runs = await index.list();
    // A fork stopped or failed before it was drawn has turns only the store
    // holds, and the resume saves the conversation from what is here.
    const whole = await this.loadFork();
    // An index that listed the picked run and now lists none could not be read.
    if (!whole || runs.length === 0) {
      return strings.conversationNotLoaded;
    }
    return resumableRun(runs, this.#threadId) === runId ? null : strings.resumeUnavailable;
  }

  /** Run the resume itself, as the run in flight from here. */
  async #sendResumed(
    endpoint: string,
    content: string,
    mentions: readonly MentionRef[],
    hold: RunHold,
  ): Promise<void> {
    const cleared = this.#cleared;
    // A fork still not loaded has nothing to load, and this is its next run. Nothing was
    // kept in the tab for it: that is done only where the server's threads are read.
    this.#fork = null;
    const follows = this.#host.client()?.messages ?? this.#restored;
    const client = this.#host.buildClient({
      endpoint,
      // The seed the endpoint assumes: nothing. The snapshot is the history.
      initialMessages: [],
      // What its saves write ahead of the exchange: the conversation on screen,
      // in the form the store holds it. From the conversation's own client when
      // there is one, because that client keeps how each call ended beside its
      // messages rather than on them; otherwise what the last restore or
      // continuation wrote, which is already in that form.
      follows,
      earlier: async (own) => turnsBefore(follows, own),
      onSaved: (conversation) => {
        // A continuation stopped by New chat or a thread switch saves once its
        // request closes, into its own thread; the conversation now on screen
        // is not the one it continued.
        if (cleared !== this.#cleared) {
          return;
        }
        // The conversation's own client holds the conversation without this
        // exchange, and would send it that way. Released rather than patched:
        // the next client is built from this list exactly as a reload builds
        // one from the store, outcomes included.
        //
        // Nothing can run on the released client in between, because the
        // composer refuses to start one while a continuation is in flight --
        // it parks the turn instead. It said here that only a script in the
        // same task could, which was wrong by a whole request: `running` does
        // not turn on until the continuation's first event, and a person who
        // typed in that window got a second run against the snapshot
        // `follows` had already frozen, so whichever saved last dropped the
        // other's turn.
        this.#restored = conversation;
        this.#host.releaseClient();
      },
    });
    this.#continuation = client;
    try {
      // Drawn and announced as the element's own send does, because this is
      // the same act sent somewhere else. Without the bubble the answer arrived
      // under no question, while the save below wrote the turn, so a reload
      // showed what the live transcript never had.
      //
      // The submit event fires too. A host listens to it as "the user sent
      // something", which a continued turn is: typed in the composer and sent
      // by a press. Only the endpoint differs, and the host chose that when it
      // configured the panel; leaving it out would make a host's own record of
      // the conversation miss exactly the turns this panel exists to add.
      //
      // Only once the continuation is recorded, because a listener runs here:
      // a host's own send from it is refused as overlapping the run in flight,
      // as it would be from any later moment of this one.
      this.#host.announceTurn(content, mentions);
      // A listener can also have stopped it: New chat, a thread switch, or
      // moving the element all reach the stop. That cancelled a client whose
      // run had not begun, and a run resets its own cancellation when it
      // starts, so sending now would start one that nothing holds and nothing
      // can stop -- in a conversation the user has already left, with its
      // tools still driving the page.
      if (this.#continuation !== client) {
        return;
      }
      await client.send(content, { mentions });
    } finally {
      // Only if it is still the one in flight: stopping forgets it at once, and
      // a continuation started after that one is not this one to forget.
      //
      // In a finally because the send can fail before its run ever starts. The
      // first save goes through the host's `conversationStore` synchronously
      // inside it, and a store is the host's to replace: the built-in one
      // swallows a write the browser refused, a server-backed one need not. A
      // throw there left this pointing at a client that would never run, so
      // every later pick was refused with no Stop to clear it -- the composer's
      // button is Send until a run reports a start -- and `#liveClient` went on
      // handing that dead client the shared state a host wrote.
      if (this.#continuation === client) {
        this.#continuation = null;
        // Let go of first: a send that never started a run still holds the
        // composer, and what queued behind it would be taken off and refused.
        hold.release();
        this.#host.continuationEnded();
      }
    }
  }

  /** Whether a picked run cannot be continued now, having said why at the composer. */
  #refused(): boolean {
    if (this.#host.running() || this.#continuation !== null) {
      // Refused rather than started beside it. The panel opens and its rows
      // take a pick while a run streams, and a second run would draw its answer
      // into the turn still arriving; a second continuation would also replace
      // the one Stop reaches, leaving the first streaming where nothing could
      // end it. Nor is the earlier run cancelled for it: a pick in a panel is not
      // a Stop, and what is streaming may be the answer the user is waiting on.
      //
      // Both checks, because they see different things. `running` is the
      // composer's own state: it spans every round of an interaction, from the
      // moment a send or a retry is taken rather than from its run's first
      // event, which is a microtask behind it. A continuation is not the
      // composer's, and is recorded here the moment it starts.
      //
      // Said at the composer, as an empty composer is below, because the row
      // closed the panel before this ran. The typed turn stays where it is --
      // it is what the user wants sent once the run is done -- and the caret
      // goes back to it, where Escape stops the run.
      //
      // A restore with no run to resume holds the composer too, and there is
      // no answer to wait for and nothing Escape can stop, so it says the
      // conversation is still loading instead. A restore that will resume a
      // run keeps the running wording: what it is loading is that run.
      const strings = this.#host.strings();
      this.#refuse(
        this.#loading === null ? strings.continueWhileRunning : strings.continueWhileLoading,
      );
      return true;
    }
    if (this.unloaded) {
      this.#refuse(this.#host.strings().conversationNotLoaded);
      return true;
    }
    if (this.#host.input.value.trim() === "") {
      // A continuation sends *only* the next turn -- the snapshot supplies
      // everything before it -- so with an empty composer there is nothing to
      // send. Returning here was the same failure the endpoint guard above had:
      // the row's button closes the panel before this runs, so the widget
      // visibly reacted and then did nothing, which reads as a resume that was
      // attempted and lost rather than one that never started.
      //
      // Said at the composer rather than in the transcript, because that is
      // where the fix goes and because the hint clears itself on the first
      // keystroke -- a transcript notice for a recoverable slip would outlive
      // the slip. Focus follows for the same reason applying a skill moves it when
      // a template is short of a field.
      this.#refuse(this.#host.strings().continueNeedsTurn);
      return true;
    }
    return false;
  }

  /**
   * Send the composer's turn to `endpoint`, a run's fork, as the first turn of a
   * new thread, so the thread the run was picked from stays whole.
   *
   * An ordinary send in an ordinary thread but for where its first request goes:
   * Stop, Retry, the queue and the submit event are the element's own.
   */
  async #openFork(endpoint: string): Promise<void> {
    this.#host.leaveThread();
    this.startThread();
    const threadId = this.#threadId;
    // The run alone is kept: `fork/<run>/` is derived again wherever it is asked.
    const run = decodeURIComponent(endpoint.split("/").at(-2) as string);
    const fork = this.#forkOf(threadId, { run, first: null }, false);
    this.#fork = fork;
    this.#rememberFork(threadId, fork);
    this.#host.threadChanged(threadId, "fork");
    if (this.#threadId !== threadId) {
      return;
    }
    // A listener that reloaded or moved the element has made it forget the fork,
    // and one can have sent a turn or taken the element away. The text stays in
    // the composer then, and the next press sends it to the fork.
    this.#fork = fork;
    if (this.#host.running() || !this.#host.element.isConnected) {
      return;
    }
    const content = this.#host.input.value.trim();
    const sent = this.#host.send(content, this.#host.takeTurn(content));
    // The send has added its turn by the time it returns.
    this.#noteFirst(threadId, fork, this.#host.client()?.messages ?? []);
    await sent;
  }

  /** The fork `record` describes, as the client of `threadId` is built with it. */
  #forkOf(threadId: string, record: ForkRecord, restored: boolean): Fork {
    const history = this;
    const fork: Fork = {
      run: record.run,
      first: record.first,
      restored,
      // Derived when it is used, from the index this page names: a restored fork has no other
      // address, and none at all while the page names no index.
      get endpoint() {
        return history.runs()?.forkUrl(record.run) ?? "";
      },
      prepare: (agent) =>
        postToFork(agent, fork.endpoint, this.#host.strings().conversationNotLoaded),
      earlier: async (own, started) => {
        const stored = await this.#readFork(threadId, fork, own);
        const before = stored === null ? null : turnsBefore(stored, own);
        // Sent on without them, the next run would be stored as the whole
        // thread, and they would be gone. The fork's endpoint puts them ahead of
        // what it is sent, and refuses a thread the server holds already, so it
        // is asked again: for a run that failed before it was stored, and while
        // the server cannot be read.
        return before?.length === 0 && !started ? null : before;
      },
    };
    return fork;
  }

  /** The store that keeps this tab's thread, under the server's or alone; `null` for a host's own. */
  #tabStore(): SessionStorageStore | null {
    const store = this.#host.conversationStore();
    const local = store instanceof RemoteConversationStore ? store.local : store;
    return local instanceof SessionStorageStore ? local : null;
  }

  /** Keep `fork` in this tab for a reload, where the server's threads can give its earlier turns. */
  #rememberFork(threadId: string, { run, first }: ForkRecord): void {
    if (this.#host.readsServerThreads()) {
      this.#tabStore()?.saveFork(threadId, { run, first });
    }
  }

  /** Note which turn `fork` begins with, from `own`, the turns sent in it. */
  #noteFirst(threadId: string, fork: Fork, own: readonly Message[]): void {
    const first = own[0]?.id;
    if (fork.first === null && first !== undefined) {
      fork.first = first;
      this.#rememberFork(threadId, fork);
    }
  }

  /**
   * Settle a fork read back from the tab against what the store `loaded` for its
   * thread: with its earlier turns there it is an ordinary thread from here on,
   * and without them it is still a fork, which the next client is built for.
   *
   * What was loaded is the server's copy, or this tab's when that could not be
   * read. The tab's begins with the first turn sent in the fork, unless a run
   * since has saved the thread whole.
   */
  #restoreFork(threadId: string, loaded: readonly Message[]): void {
    const fork = this.#fork;
    if (fork === null || loaded.length === 0 || loaded[0]?.id === fork.first) {
      return;
    }
    this.#fork = null;
    // The browser's copy first: it may hold the fork's own turns alone, and nothing says so after.
    // In the store in use now, which a `user-key` adopted since the load has moved.
    this.#host.conversationStore().saveMessages(threadId, loaded);
    this.#tabStore()?.saveFork(threadId, null);
  }

  /**
   * What the store holds of the fork `threadId`, or `null` when that could not
   * be read. `own`, the turns sent from here, when those are the whole of it.
   *
   * The server's copy of a fork always has something ahead of `own`. Finding
   * nothing means the request failed and the browser's copy of `own` answered
   * for it, or the server has not stored the run yet. Any other store is taken
   * at its word, unless the fork was kept in the tab, which says a server has it.
   */
  async #readFork(
    threadId: string,
    fork: Fork,
    own: readonly Message[],
  ): Promise<readonly Message[] | null> {
    this.#noteFirst(threadId, fork, own);
    if (own.findIndex((message) => message.id === fork.first) > 0) {
      return own;
    }
    try {
      const stored = (await this.#host.conversationStore().loadMessages(threadId)) ?? [];
      const nothing = turnsBefore(stored, own).length === 0;
      return nothing && (fork.restored || this.#host.readsServerThreads()) ? null : stored;
    } catch {
      return null;
    }
  }

  /**
   * Draw the fork on screen whole, once the server has stored its first
   * exchange with the turns it was forked from ahead of it.
   *
   * Those turns come from the store because nothing here holds them: the run's
   * snapshot never reaches the page, and the run may be another thread's. From
   * then on the thread is an ordinary one. A store with nothing ahead of the
   * exchange leaves the screen as it is, and is asked again after the next turn.
   * Does nothing when the thread on screen is not such a fork.
   */
  async drawFork(): Promise<void> {
    if (this.#fork === null) {
      return;
    }
    const restored = new Promise<void>((resolve) => {
      this.#loading = resolve;
    });
    const waiting = this.#loading;
    const hold = this.#host.holdRun(restored);
    try {
      await this.loadFork();
    } finally {
      // The release sends what the composer parked before it returns. Read or not, that
      // turn is not waited for twice: a second read of a server still down would take it
      // off the queue and hold it nowhere on screen.
      this.#forkRead = true;
      hold.release();
      this.#forkRead = false;
      if (this.#loading === waiting) {
        this.#endWait();
      }
    }
  }

  /**
   * Whether the fork on screen was read back from this tab, and is read from the
   * server ahead of every request until it is whole: the first request of a
   * client built for one would go to the fork's endpoint without asking. Not
   * for the turn {@link drawFork} sends as it ends, which that read was for.
   */
  get forkRestored(): boolean {
    return this.#fork?.restored === true && !this.#forkRead;
  }

  /**
   * {@link drawFork} for a caller already holding the composer. `false` when the
   * conversation here still lacks turns that could not be read.
   */
  async loadFork(): Promise<boolean> {
    const fork = this.#fork;
    if (fork === null) {
      return true;
    }
    const generation = this.#generation;
    const threadId = this.#threadId;
    const own = this.#host.ensureClient().messages;
    const stored = await this.#readFork(threadId, fork, own);
    if (!this.#restoring(generation)) {
      return true;
    }
    if (stored === null) {
      return false;
    }
    const before = turnsBefore(stored, own);
    if (before.length === 0 && stored !== own) {
      return true;
    }
    // After a reload the server's copy is the fuller one: its run may have gone on
    // without this page. Only the turns it never had are added to it, and the result
    // this page has for a call the server still holds open, as a navigation leaves one.
    const held = new Set(stored.map((message) => message.id));
    const whole = fork.restored
      ? [
          ...withResults(stored, own),
          ...own.filter(({ id, role }) => role === MESSAGE_ROLE.USER && !held.has(id)),
        ]
      : [...before, ...own];
    this.#fork = null;
    this.#restored = whole;
    // The browser's copy too, which a reload draws when the server cannot be read.
    this.#host.conversationStore().saveMessages(threadId, whole);
    this.#tabStore()?.saveFork(threadId, null);
    this.#host.releaseClient();
    this.#host.redraw(whole);
    return true;
  }

  /**
   * Say at the composer why a picked run did not continue, and put the caret
   * there. The hint clears itself on the next keystroke.
   */
  #refuse(reason: string): void {
    this.#host.hint.textContent = reason;
    this.#host.hint.hidden = false;
    this.#host.input.focus();
  }

  /**
   * Restore the conversation from the store on mount, then — if a navigating
   * tool reloaded the page mid-run — resume the loop by supplying that tool's
   * result from the page we landed on.
   *
   * Any other call the stored run left unanswered is answered on the way in, as
   * not finished, because no run is left to answer it.
   *
   * **What the store holds after a reload mid-run.** The run loop persists a
   * round when its stream ends, which is *before* it asks about a gated call,
   * runs a frontend tool, or collects a server-side approval. A reload in that
   * window leaves the round's calls stored with no result, and the request that
   * would have produced one died with the page.
   *
   * **Why not finished, and not declined.** Stop declines an open card because
   * pressing it is a person answering the question. A reload answers nothing, and
   * the stored shape is the same whether the round waited on a person or on a
   * handler the reload killed, so declined would be unproven for the first and
   * false for the second. A marker saved while a card is open could tell them
   * apart, but every host store would have to round-trip it, and a store that
   * dropped it would fall back to this wording anyway -- which is true of both.
   *
   * The answers come from the same helper the client runs before each request,
   * so a restored card and the result the next request carries cannot disagree.
   * Giving them to the replay, rather than leaving the client to add them, is
   * what settles each card from its result. The checkpointed call is excluded,
   * because the resume path answers it from the page the reload landed on; that
   * exclusion is held by "resumes with the landed page's result, and its card says
   * so" in `ag_ui_chat_reload_mid_run.test.ts`.
   *
   * **Every restore holds the composer from before the load.** Until the
   * store answers, the conversation's client can only be seeded from nothing.
   * With a remote store that is a real request, and a send, a Retry or a pick
   * in it was refused by nothing: each built the conversation's client before
   * the conversation had loaded, so a send went out carrying none of it, its
   * first save replaced the stored one, and the replay then drew the stored
   * conversation under the new turn. The client stayed cached without it, so
   * every later turn went out without it too. So the composer is held as a
   * send holds it: what was typed parks and goes out after the replay, and a
   * Retry and a pick are refused -- a Retry has nothing on screen to retry, and
   * after the load it would re-ask the previous visit's last question.
   *
   * **A host's send waits for a restore with no run to resume.** It is
   * usually a prompt fired as the element mounts, which no host could time
   * against a load nothing announces, and refusing it would lose the turn.
   * So it waits for this restore to end, taking the hold over as it does,
   * and then sends with the conversation drawn above it; what the built-in
   * Send parked goes out after its run. Stopped while it waits, it is dropped,
   * as a send stopped by its own submit listener is.
   *
   * **A restore that resumes refuses a host's send instead.** The resume is a
   * run, and the restore ends by starting it, so a send that waited would only
   * reach that run and be refused there. The resume gives way to nothing: what
   * was typed parks behind the resumed run and goes out after its answer.
   *
   * The other way round, the resume standing down for the send, was rejected.
   * The send that got in first had already gone out without the conversation,
   * so standing down kept that loss, and it also dropped the run the navigation
   * was part of, which the user asked for before the reload: the agent stopped
   * halfway through the task, with the navigating call never answered.
   *
   * **A restore stops where it was stopped, held or not.** New chat, a thread
   * switch, a `user-key` handover, a newer restore or the element leaving the
   * page can each come while the store answers, and from host code the restore
   * runs itself: the activity and tool renderers each replayed message draws
   * through, and `navigationResult`. From then on it draws nothing more and
   * resumes nothing. The hold cannot say so, because a host's send that
   * waited may hold it by then. So the restore asks its generation, which clearing
   * the conversation moves on as a newer restore does, and asks it after the
   * load, after each replayed message -- as a Retry asks after each one -- and
   * once more before the resume. Stopped by anything but the element leaving
   * the page, it also forgets the checkpoint it loaded, since that was a Stop
   * for the run it would have resumed -- unless what replaced it is a restore
   * of the same conversation, still current, which answers for that run
   * instead; see `#forgetStopped`.
   *
   * `reason` is what the thread event this restore ends with reports as why
   * the conversation changed. A restore that is stopped reports nothing, and
   * neither does one given `null`, which draws the thread already reported.
   *
   * With `inPlace` the conversation on screen stays until everything the restore
   * waits for has answered, then is cleared and replayed in one synchronous step.
   * When no messages came, or the approvals are unknown, it is left as it is.
   *
   * **Approvals that could not be asked for are unknown, not none.** The calls the run may be
   * parked on are then left open, neither answered nor offered, until a later restore learns
   * more. A turn sent meanwhile moves the conversation on, so the client answers them as not
   * finished in that request.
   *
   * **A load that failed ends the restore there.** What came, if anything, is an older copy: it is
   * drawn with {@link LoadFailure} under it, no run is resumed or joined, and {@link unloaded} keeps
   * everything from being sent until a later restore has loaded the thread. One asked for from that
   * line leaves the screen as it is until then, and the checkpoint stays for it.
   *
   * **A conversation the server may keep is not loaded until the chat knows.** With a capabilities
   * document still unread, the copy drawn is this tab's. The restore then goes on, holding the
   * composer, until the document has answered: a remount restores the server's copy in its place,
   * a server without threads leaves this one, and a failed read is a failed load.
   */
  async rehydrate(reason: ThreadDetail["reason"] | null, inPlace?: InPlaceRestore): Promise<void> {
    // Claimed before awaiting, and checked by `#restoring` wherever the restore
    // has waited or run host code. With a slow remote store, picking thread B
    // then C interleaved both replays into one transcript, and New chat drew
    // the conversation being left into the new one.
    this.#generation += 1;
    const generation = this.#generation;
    // Read before the load rather than after it, because a checkpoint means
    // this restore ends by starting a run, and the window a send could start a
    // second one in is the load, not the resume -- see "A restore that resumes"
    // above. The store's checkpoint is synchronous and the built-in remote store
    // keeps it in this tab, so nothing the load fetches can change it. And
    // before the replay, which has to know the one unanswered call a reload was
    // *expected* by, so as not to settle it as abandoned.
    //
    // The thread and the store are taken once, here, because a restore that is
    // stopped forgets its checkpoint where it read it: by then the active
    // thread can be a new chat's, and the store scoped to the next principal.
    const threadId = this.#threadId;
    const store = this.#host.conversationStore();
    // Claimed with the generation, record and thread just taken, whether or not
    // there is a checkpoint: a restore of the same conversation that finds none
    // has found it resumed or forgotten already, so an older one has nothing
    // left there to forget. Claiming only with a checkpoint would differ only
    // where one was written after this restore started, which an older restore
    // should not wipe either, so no test tells the two apart. See
    // `#claimedByCurrent`.
    this.#claim = { generation, record: recordOf(store), threadId };
    const checkpoint = store.loadCheckpoint(threadId);
    const kept = this.#tabStore()?.loadFork(threadId) ?? null;
    const seedFork = (): void => {
      if (kept !== null) {
        this.#fork = this.#forkOf(threadId, kept, true);
      }
    };
    // Before the load, so a client built during it is the fork's. In place, after the clear.
    if (inPlace === undefined) {
      seedFork();
    }
    // Asked beside the load rather than after it, and not at all when the
    // restore resumes a navigating call, which is the run then, nor of a
    // thread nothing was sent in, which cannot have one.
    const asks = checkpoint === null && store.isUnsent?.(threadId) !== true;
    const live = asks ? this.#host.runningOnServer(threadId) : null;
    // Beside the load too: the approvals a run parked on before this page
    // loaded, which the replay must leave open for the person to answer.
    const parked = asks
      ? (store.waitingInterrupts?.(threadId).then(approvalsOnly, () => null) ?? null)
      : null;
    // What a host's send waits on, for a restore with no run to resume, and
    // the hold either kind takes. Taken before the load for the same reason
    // the checkpoint is read before it: the load is the window.
    //
    // Every restore but the first and one in place follows a clear, where
    // `forgetRestored` has settled and forgot an earlier wait.
    this.#endWait();
    // Every other restore follows a clear, which forgets this.
    const retried = inPlace === undefined && this.unloaded;
    const restored =
      checkpoint === null
        ? new Promise<void>((resolve) => {
            this.#loading = resolve;
          })
        : null;
    const waiting = this.#loading;
    const hold = this.#host.holdRun(restored);
    // Not one nothing was sent in, which the server cannot hold more of, nor a restore in place,
    // whose conversation this page has followed.
    const unsure =
      inPlace === undefined && store.isUnsent?.(threadId) !== true && this.#host.threadsUnsure();
    this.#awaiting = unsure ? hold : null;
    this.#holding = hold;
    try {
      // Held while the store answers. A remote store answers after first paint,
      // and a conversation it is still fetching is more likely to have messages
      // than not, so without this the page would paint the greeting and a centred
      // composer and then drop the composer the moment they land. The built-in
      // store answers in a microtask, before paint, so for it this never reaches
      // the screen. Released in `finally` so a store that rejects cannot leave the
      // layout held for good, and only by the restore that is still current.
      if (inPlace === undefined) {
        this.#host.element.setAttribute("data-restoring", "");
        this.#sayLoading();
      }
      let messages: readonly Message[] | null;
      let failed: boolean;
      let answered: readonly Interrupt[] | null = NO_APPROVALS;
      try {
        // Read before then, the history has neither the results nor the stop.
        const told = this.#host.stopTold(threadId);
        if (told !== undefined) {
          await told;
          // Left meanwhile, so the read would ask with whatever headers hold now.
          if (!this.#restoring(generation)) {
            this.#forgetStopped(store, threadId, checkpoint);
            return;
          }
        }
        messages = await (inPlace === undefined
          ? store.loadMessages(threadId)
          : this.#loadAnew(store, threadId));
        failed = store.loadFailed?.(threadId) === true;
        // Still restoring: nothing is drawn before these have answered either.
        if (parked !== null) {
          answered = await parked;
        }
        // Nothing on screen goes until this too has answered, and it may say that a run the
        // approvals are unknown of is over.
        if (inPlace !== undefined || answered === null) {
          await live;
        }
      } finally {
        if (generation === this.#generation && this.#awaiting === null) {
          this.#endRestoring();
        }
      }
      // Stopped while the store answered. Going on drew the conversation being
      // left into the chat that replaced it, and resumed its run there, on a
      // client seeded from what the restore had just drawn.
      if (!this.#restoring(generation)) {
        this.#forgetStopped(store, threadId, checkpoint);
        return;
      }
      const approvals = answered ?? NO_APPROVALS;
      const unknown = answered === null && this.#host.approvalsUnknown(threadId);
      const unloaded = this.#unloaded;
      const leftFocus = unloaded?.focused === true;
      let drawn: (() => void) | null = null;
      let called: readonly string[] = [];
      if (inPlace !== undefined) {
        if (unknown || failed) {
          inPlace.failed();
          return;
        }
        // Before the clear, which lets go of the conversation this is told against.
        called = this.#calledSince(messages ?? []);
        drawn = messages === null ? null : inPlace.clear();
        if (drawn === null) {
          inPlace.failed();
          return;
        }
        this.#forgetSeeded();
        seedFork();
      }
      if (retried && !failed) {
        // With the line still on screen; at once where nothing is in doubt.
        failed = await this.#unread(generation);
        if (!this.#restoring(generation)) {
          this.#forgetStopped(store, threadId, checkpoint);
          return;
        }
      }
      this.#unresumed = failed && checkpoint !== null;
      if (retried) {
        if (failed) {
          return;
        }
        this.#host.clearUnloaded();
        this.#forgetSeeded();
        seedFork();
      }
      if (leftFocus) {
        this.#host.input.focus();
      }
      this.#restoreFork(threadId, messages ?? []);
      // Before any message is drawn, so a stored load of an offered guide reads as one.
      this.#offerStoredGuides(threadId, store.guidesOffered?.(threadId) ?? null);
      const stopped =
        store instanceof RemoteConversationStore ? store[STOPPED_AT](threadId) : undefined;
      const left = messages === null ? null : this.#leftToContinue(store, threadId, messages);
      if (messages !== null) {
        const unfinished = this.#host.strings().callNotFinished;
        const restored = answerUnansweredCalls(
          // A server's copy ends at the last round's calls: their results were never sent to it.
          left === null ? messages : withResults(messages, left.results),
          // The shape the store holds for a call the client answered the same
          // way: its tool message, with the outcome in its metadata.
          (toolCallId) => ({
            id: randomUUID(),
            role: "tool",
            content: unfinished,
            toolCallId,
            metadata: { outcome: TOOL_OUTCOME.INTERRUPTED },
          }),
          new Set(
            unknown || failed
              ? lastTurnCalls(messages)
              : checkpoint === null
                ? approvals.map(({ toolCallId }) => toolCallId as string)
                : [checkpoint.toolCallId],
          ),
        );
        this.#restored = restored;
        if (restored.length > 0) {
          // Here too, as the restore may go on past the copy of this tab.
          this.#sayLoaded();
        }
        // The run that asked is not over: this restore ends by going on with it.
        if (checkpoint !== null || approvals.length > 0) {
          this.#host.actions.hold();
        }
        for (const message of restored) {
          this.replay(message);
          // A replay draws through the host's activity and tool renderers,
          // which can stop the restore as well as anything outside it can.
          // Checked after each one, as a Retry checks, so the rest of the
          // conversation being left is not drawn into the chat that replaced it,
          // and after the last, so its run is not resumed there.
          if (!this.#restoring(generation)) {
            this.#forgetStopped(store, threadId, checkpoint);
            return;
          }
        }
      }
      drawn?.();
      // Not awaited when nothing was asked, so a restore takes no longer than it did.
      const running = live !== null && (await live);
      if (!this.#restoring(generation)) {
        this.#forgetStopped(store, threadId, checkpoint);
        return;
      }
      let told = reason === null;
      if (this.#awaiting === hold && !failed) {
        // Drawn, so said now: the server's copy, if one replaces it, is said as it is drawn. Only
        // Try again gives no reason, and it has waited for the document above.
        this.#host.threadChanged(threadId, reason as ThreadDetail["reason"]);
        told = true;
        failed = await this.#unread(generation);
        if (!this.#restoring(generation)) {
          this.#forgetStopped(store, threadId, checkpoint);
          return;
        }
      }
      // A thread whose run is still going ends on its turn because the answer
      // is still coming, which the reattach below is about to show.
      if (failed) {
        this.#unresumed = checkpoint !== null;
        this.#drawUnloaded();
      } else if (checkpoint === null && !running) {
        this.#noticeIfRunUnfinished(threadId, messages);
        if (stopped !== undefined) {
          // Whatever the list says: a thread that stopped so is listed as waiting, on the page.
          if (approvals.length === 0) {
            this.#host.offerContinue({ limit: stopped ?? this.#host.roundLimit() });
          }
        } else if (left !== null && !unknown && approvals.length === 0 && !this.#goesOn(threadId)) {
          this.#host.offerContinue(left.ending);
        }
      }
      // Said once the transcript is the restored one, and only by a restore
      // still current: one that was stopped returned above, so two quick
      // switches report the second alone. Before a resume, because the resume
      // is a run, and waiting for it reported the change a whole answer late.
      if (reason !== null && !told) {
        this.#host.threadChanged(threadId, reason);
      }
      inPlace?.drew(called);
      if (failed) {
        return;
      }
      if (unloaded !== null) {
        this.#host.nowLoaded();
      }
      if (checkpoint !== null) {
        // A listener is host code, and can stop the restore as a replayed
        // renderer can. Resuming then answered the call into the conversation
        // that replaced it, and left the checkpoint for a later visit to resume.
        if (!this.#restoring(generation)) {
          this.#forgetStopped(store, threadId, checkpoint);
          return;
        }
        await this.#resumeFrom(checkpoint, generation);
      } else if (running && this.#restoring(generation)) {
        // Not awaited, unlike a resume: the restore is over once the thread is
        // drawn, and a host waiting on it hears so now rather than when the
        // joined run ends. The reattach marks the composer running before it
        // returns, so the release below sends nothing it parked. The rows the replay drew for
        // that turn go until it is over: the release draws them if no run starts.
        this.#host.actions.takeBack();
        this.#host.reattach();
      } else if (approvals.length > 0 && this.#restoring(generation)) {
        // Not awaited either: the person may take minutes to decide.
        this.#host.answerParked(approvals);
      }
    } finally {
      // The resumed run starting has let go of the hold already, as a send's
      // does, and a request that then fails still started one: the client
      // reports a run before it sends. Still held here only if none started --
      // the store rejected the load, or the store or the host threw on the way
      // to the resume -- and then this is what sends a turn the composer parked
      // meanwhile, since no run is going to settle and send it.
      //
      // A host's send that waited on this restore has taken the hold over, so
      // the release does nothing and the send goes first; what was parked goes
      // out after its run. Woken only after the replay, here, rather than when
      // the store answers, or its turn would be drawn above the conversation.
      // Only this restore's wait: one that was stopped was woken by what
      // stopped it, and the wait now current, if any, is a newer restore's.
      // Waking that one here sent its turn before its conversation was drawn,
      // which "drops the waiting send on a drawer switch, and a send then
      // carries the picked thread" in `ag_ui_chat_send_during_restore.test.ts`
      // holds.
      if (this.#awaiting === hold) {
        this.#knowsThreads();
      }
      // Ahead of the release, which sends what was parked: a listener's Stop of that send must
      // not take this hold back, with nothing left to release it.
      if (this.#holding === hold) {
        this.#holding = null;
      }
      hold.release();
      if (this.#loading === waiting) {
        this.#endWait();
      }
    }
  }

  /** Wait until the chat knows whether the server keeps the conversation: `true` if it cannot learn. */
  async #unread(generation: number): Promise<boolean> {
    const unread = await this.#host.readThreads();
    if (this.#restoring(generation)) {
      this.#knowsThreads();
    }
    return unread;
  }

  #knowsThreads(): void {
    this.#awaiting = null;
    this.#endRestoring();
  }

  #endRestoring(): void {
    this.#host.element.removeAttribute("data-restoring");
    this.#sayLoaded();
    this.#host.loadingEnded();
  }

  /** Say that the conversation is loading, where there is nothing on screen yet. */
  #sayLoading(): void {
    if (this.#host.transcript.isEmpty()) {
      this.#endLoading = showRestoring(
        this.#host.element,
        this.#host.strings().conversationLoading,
      );
    }
  }

  #sayLoaded(): void {
    this.#endLoading?.();
    this.#endLoading = null;
  }

  /** Say under what is drawn that the conversation could not be loaded, and offer to load it again. */
  #drawUnloaded(): void {
    const { conversationUnavailable, conversationOutdated, conversationTryAgain } =
      this.#host.strings();
    const failure = new LoadFailure(
      this.#host.transcript.isEmpty() ? conversationUnavailable : conversationOutdated,
      conversationTryAgain,
      () => {
        // First: it says where the conversation is to be loaded from.
        this.#host.askThreadsAgain();
        return this.loadAgain();
      },
    );
    this.#unloaded = failure;
    // Asking an earlier turn again would send it without the later ones.
    this.#host.actions.withdrawRetry();
    this.#host.transcript.appendBlock(failure.element);
    this.sayUnloaded();
  }

  /**
   * The load of a restore in place, `null` when nothing came: the screen may be ahead of the
   * copy this tab keeps, so a server that cannot be read does not answer with it.
   */
  async #loadAnew(
    store: ClientConversationStore,
    threadId: string,
  ): Promise<readonly Message[] | null> {
    if (this.#host.readsServerThreads()) {
      const read = await (store as RemoteConversationStore)[SERVER_MESSAGES](threadId);
      return read?.messages ?? null;
    }
    return store.loadMessages(threadId).catch(() => null);
  }

  /**
   * The names of the tools `messages` calls and the conversation on screen does not. A
   * capability load is left out, as it is of a live run's: it moves nothing a host renders.
   */
  #calledSince(messages: readonly Message[]): readonly string[] {
    const onScreen = this.#host.client()?.messages ?? this.#restored;
    const seen = new Set(onScreen.flatMap(callsOf).map(({ id }) => id));
    return messages
      .flatMap(callsOf)
      .filter(({ id }) => !seen.has(id))
      .map((call) => ({
        id: call.id,
        name: call.function.name,
        args: this.#parseArgs(call.function.arguments),
      }))
      .filter((call) => skillNameFrom(call) === null)
      .map(({ name }) => name);
  }

  /** Hand the transcript the guides the stored thread says its runs offered; `null` is unknown. */
  #offerStoredGuides(threadId: string, names: readonly string[] | null): void {
    if (names !== null) {
      this.#host.transcript.offerGuides(threadId, names);
    }
  }

  /**
   * Whether the restore that claimed `generation` may go on: nothing has
   * replaced or cleared the conversation it is restoring, and the element is
   * still on the page.
   *
   * On the page, because leaving it is the one stop that clears nothing: the
   * element is not reset until it connects again, and connecting restores the
   * conversation afresh. A restore with nothing to resume went on regardless,
   * drawing into a node that had gone and running the host's renderers for it.
   * One that resumes learnt it from the Stop letting go of its hold; nothing
   * asks the hold that now, so this is what keeps the resume's request in.
   *
   * One `&&`, so coverage cannot tell whether either half is held. Removing the
   * generation fails "draws nothing into a new chat started while it loads" in
   * `conversation_history.test.ts`, and "drops a stale thread replay when a
   * newer switch started" in `ag_ui_chat.test.ts`; removing the connection
   * fails "draws nothing into an element that left the page while it loads".
   */
  #restoring(generation: number): boolean {
    return generation === this.#generation && this.#host.element.isConnected;
  }

  /**
   * Forget the checkpoint a stopped restore loaded, when what stopped it also
   * stopped the run it was about to resume.
   *
   * New chat, a thread switch, a `user-key` handover and a newer restore all
   * move the generation, and each is a Stop for that run. Left in the store,
   * the checkpoint outlived the Stop: coming back to the conversation later
   * resumed the navigating call with whatever page was current by then.
   * Forgotten, the call is answered as not finished there, as any stopped call
   * is.
   *
   * Not while the restore now current claimed the same conversation, which it
   * has in two cases. It is this restore, when only the element left the page,
   * which moves no generation: a move or a framework re-render is not a
   * farewell, and the restore connecting starts has to find the checkpoint to
   * resume from. Or it is a newer restore of the same thread in the same record
   * -- `reload()`, switching away and back, the element connecting again, or
   * the remount onto what a capabilities document names -- which read the
   * checkpoint as it started, or found it gone, and answers for it from then
   * on: its resume clears it, and when it is stopped in turn this same rule
   * decides.
   *
   * A newer restore's case does not forget it: if the element leaves the page
   * while the newer one loads, or that load fails, that one stands down keeping
   * the checkpoint for the next, and a store that no longer held it would leave
   * no run to resume.
   *
   * Written to the store and the thread it was read from. After a handover
   * that is the previous principal's: the built-in store's clear is a removal
   * from a namespace the handover has already purged, so it changes nothing,
   * and nothing reaches the next principal's. A host's store is the same object
   * either side of a handover; one the host replaced is held by "still refuses
   * a send for the newer restore once the older has stood down".
   *
   * Two conditions. Clearing with no checkpoint fails "draws nothing into a new
   * chat started while it loads", which runs no store code for one. Clearing
   * what the current restore claimed fails "resumes nothing once the element
   * leaves the page while the store answers", where the claim is this
   * restore's own and the re-inserted element resumes, and "resumes once the
   * element is back when the host reloads and it then leaves the page", where
   * it is the reload's. The claim's own three are named on `#claimedByCurrent`.
   */
  #forgetStopped(
    store: ClientConversationStore,
    threadId: string,
    checkpoint: NavigationCheckpoint | null,
  ): void {
    if (checkpoint !== null && !this.#claimedByCurrent(store, threadId)) {
      store.saveCheckpoint(threadId, null);
    }
  }

  /**
   * Whether the restore now current claimed the conversation a stopped restore
   * read its checkpoint from: the same thread, in the same record.
   *
   * A claim from an earlier generation speaks for nobody: the conversation was
   * cleared after it was made, so whatever it would have resumed was stopped,
   * and that holds of a stopped restore's own claim as much as of any other.
   * The record is what {@link recordOf} answers rather than the store, because
   * connecting builds the element's own stores afresh over the same storage. A
   * store the host assigned since is a different record of the conversation, and
   * the one the checkpoint was read from still has to forget it.
   *
   * One `&&` of three, so coverage cannot tell whether any is held. Dropping
   * the generation fails "forgets the checkpoint when New chat stops the
   * resume, so the call ends as not finished", where the claim is the stopped
   * restore's own; dropping the record fails "still refuses a send for the newer
   * restore once the older has stood down", whose host replaces the store
   * between the two; dropping the thread fails "forgets the checkpoint of a
   * thread switched away from, though the next has one of its own".
   */
  #claimedByCurrent(store: ClientConversationStore, threadId: string): boolean {
    const claim = this.#claim;
    return (
      claim?.generation === this.#generation &&
      claim.record === recordOf(store) &&
      claim.threadId === threadId
    );
  }

  /**
   * Notice a previous run that never produced a response.
   *
   * {@link AgUiClient.send} persists the user's message before starting the
   * run, so a transcript ending on that user message means nothing came back.
   * The transcript's shape alone detects it, needing no store method and no
   * `pagehide` listener — neither of which fires on a crash or force-quit.
   *
   * An agent-initiated reload is not this case: a navigating tool leaves a
   * checkpoint and resumes, so the caller returns early on one.
   *
   * Deliberately a notice, never a resume. AG-UI has no resume-an-aborted-run
   * primitive, and re-sending the accumulated messages is semantically a new
   * run, so any server-side tool already executed would run a second time.
   */
  #noticeIfRunUnfinished(threadId: string, messages: readonly Message[] | null): void {
    const last = messages?.at(-1);
    if (last === undefined || last.role !== MESSAGE_ROLE.USER) {
      return;
    }
    if (this.#goesOn(threadId)) {
      return;
    }
    this.#host.transcript.appendNotice("⚠", this.#host.strings().runInterrupted, "interrupted");
  }

  /**
   * Whether the list says the thread is running or parked, so that its answer is still coming,
   * from a run elsewhere: a child session opened from its parent's link.
   */
  #goesOn(threadId: string): boolean {
    const listed = this.#host.listedStatus(threadId);
    return listed === "running" || listed === "waiting";
  }

  /** What the store kept of the run `messages` ends at, or `null`, forgetting one that is no longer it. */
  #leftToContinue(
    store: ClientConversationStore,
    threadId: string,
    messages: readonly Message[],
  ): ContinueRecord | null {
    const kept = store.loadContinue?.(threadId) ?? null;
    if (kept === null) {
      return null;
    }
    const left = keptContinue(kept, messages);
    if (left === null) {
      store.saveContinue?.(threadId, null);
    }
    return left;
  }

  /**
   * Replay a restored message: text bubbles *and* tool activity. An assistant
   * turn may carry `toolCalls` (rendered as cards) and/or text; a `tool` turn
   * carries a result that settles the matching card. So a refreshed page shows
   * the full transcript — tool calls and their results — not just the prose.
   */
  replay(message: Message): void {
    // A sub-agent's own round, kept by the client under its delegation's tag: the parent's
    // transcript never drew it live, so a reload does not draw it either.
    if (message.subagentRunId !== undefined) {
      return;
    }
    const text = typeof message.content === "string" ? message.content : "";
    if (message.role === MESSAGE_ROLE.USER) {
      this.#host.actions.endTurn();
      // A wake line is no user's words, and a child's report draws as the child's card.
      const metadata = (message as { metadata?: unknown }).metadata;
      const child = childSessionMessage(metadata);
      if (child !== null) {
        const group = this.#host.transcript.ensureGroup();
        group.append(this.#host.childSessions.report(child, this.#host.allowImages()));
        this.#host.transcript.afterGrew();
        return;
      }
      if (messageOrigin(metadata) === WAKE_ORIGIN) {
        return;
      }
      const attachments = messageAttachments(message);
      if (text !== "" || attachments.length > 0) {
        const drawn = this.#host.element.shadowRoot as ShadowRoot;
        const bubble = this.#host.appendMessage(MESSAGE_ROLE.USER, userTurnText(message, drawn));
        markMentions(bubble, text, messageMentions(message));
        if (attachments.length > 0) {
          bubble.appendChild(renderAttachmentChips(attachments));
        }
      }
      return;
    }
    if (message.role === MESSAGE_ROLE.ASSISTANT) {
      if (text !== "") {
        // Restored history must appear statically — entrance animations
        // (fade / word) are for freshly-arriving messages. On reload the whole
        // transcript mounts at once, so animating every bubble's text in
        // parallel looks wrong. Mark it so the fade CSS skips it, and don't
        // wrap words.
        const restoredBubble = this.#host.appendMessage(MESSAGE_ROLE.ASSISTANT, text);
        restoredBubble.classList.add("message--restored");
        const model = renderAnsweredByModel(message.metadata, this.#host.strings());
        if (model !== null) {
          restoredBubble.append(model);
        }
        // What the live path drew for this answer: a sibling, after the action row.
        this.#host.transcript.appendFooter(restoredBubble, {
          id: typeof message.id === "string" && message.id !== "" ? message.id : undefined,
          content: text,
          metadata: message.metadata,
          restored: true,
        });
        // The stored copy's citations index the stored text, which can join
        // two streamed messages into one: read them against this text only.
        const sources = renderCitations(
          message.metadata?.["citations"],
          text,
          this.#host.strings(),
        );
        if (sources !== null) {
          restoredBubble.append(sources);
        }
        // The stored id, which is the streamed one wherever the store kept
        // it. A Retry re-renders the turns it keeps through here too, so a
        // kept answer stays the message it was. No run id: a stored message
        // does not carry one.
        //
        // Narrowed rather than trusted, like the fields below: a host store or
        // a `data-threads-url` server can return a message with no id, and a
        // rating that names nothing is a pair of buttons that lead nowhere.
        // Such an answer keeps its copy and loses only the rating.
        const id: unknown = message.id;
        this.#host.actions.attach(
          restoredBubble,
          typeof id === "string" && id !== "" ? { messageId: id } : { rateable: false },
        );
      }
      // Narrowed rather than trusted, for the same reason `messageAttachments`
      // narrows the neighbouring field: anything that throws in this loop aborts
      // the replay at this message, and every later turn silently disappears from
      // the transcript. See `restoredToolCalls`.
      for (const call of restoredToolCalls(message.toolCalls)) {
        const restored = {
          id: call.id,
          name: call.function.name,
          args: this.#parseArgs(call.function.arguments),
          // The start's metadata the client folded onto the stored call, a connector's among it.
          metadata: call.metadata,
        };
        // Restored history goes through the same interception as the live
        // stream — otherwise a reload resurrects the raw `load_capability`
        // card the live path deliberately replaced.
        if (this.#host.transcript.noticeIfSkillLoad(restored, this.#threadId)) {
          continue;
        }
        this.#host.transcript.setCardElement(
          restored.id,
          this.#host.transcript.cardFor(restored).element,
        );
        // Only `render` is replayed, never `handler`. A restored transcript
        // redraws what the call drew; it must not re-run what the call *did*.
        // Only the renderer is handed over, never the tool. The guarantee that
        // a reload cannot re-run a tool's *effect* is worth more than a comment
        // saying so: this signature cannot reach `handler`, so a later
        // maintainer adding a "no render? fall back to the handler" convenience
        // here has to change the type first, which is exactly the moment the
        // question should be asked.
        const render = this.#host.tools.resolve(restored.name)?.render;
        if (render !== undefined) {
          this.#host.transcript.renderToolOutput(render, restored);
        }
      }
      return;
    }
    if (message.role === "activity") {
      // The client materialises a pushed activity as a message of its own, so a
      // chart's data is in the transcript already and survives a reload. Only
      // the drawing had to be put back.
      const activity = message as unknown as { activityType?: unknown; content?: unknown };
      if (typeof activity.activityType === "string") {
        this.#host.activities.draw(message.id, activity.activityType, activity.content, false);
      }
      return;
    }
    if (message.role === "tool") {
      const card = this.#host.transcript.card(message.toolCallId);
      if (card !== undefined) {
        const text = contentToText(message.content);
        // The outcome in the message's metadata -- folded there from a server's
        // result by `@ag-ui/client`, or written there by `AgUiClient` for a
        // result it made itself -- read back through the same mapping the live
        // path uses, so a card that said "declined" before the reload still
        // says it after. History stored by an earlier release has it at the
        // top level instead, which is read when the metadata has none. Narrowed
        // off `unknown` rather than trusted, like every other field read out of
        // the store: metadata is open by key, a host store may not round-trip
        // it, and history written before outcomes existed has none. All three
        // land on DONE, which is what this line did unconditionally.
        card.settle(
          toolStatusFromOutcome(metadataOrTopLevel(message, "outcome")),
          // Flattened exactly as the live path flattens it, so a reload shows
          // the card the user watched settle.
          text,
          // Metadata only: django-ag-ui never states it at the top level, and
          // a mark is not worth trusting from anywhere it did not write it.
          (Object((message as { metadata?: unknown }).metadata) as Record<string, unknown>)[
            "answered_by"
          ],
        );
        // From the same flattened text the live settle reads, so a reload links where the run did.
        this.#host.childSessions.attach(card, text);
      }
    }
  }

  /** Parse a tool call's JSON `arguments` from history into an object. */
  #parseArgs(raw: unknown): Record<string, unknown> {
    if (typeof raw !== "string") {
      // A restored call whose `arguments` are missing or not a string still has
      // a name worth showing, so this renders an empty-args card rather than
      // dropping the card.
      return {};
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === "object" && parsed !== null) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Malformed history — fall back to empty args rather than failing replay.
    }
    return {};
  }

  /**
   * Complete the checkpointed navigating tool call and continue the run.
   *
   * The call's card is settled here, from the result the continuation carries.
   * The restore left it open on purpose -- it is the one call a reload was
   * expected by -- and nothing after this answers it: the run that follows
   * streams no result for a call the client answered itself. Left open, it
   * spun through the whole continuation, and the sweep that closes a run then
   * found it pending and called it not finished -- on the one call known to
   * have finished, since the page it moved to is the page doing the asking.
   *
   * Settled from the string the stored message holds, and with no outcome,
   * since `addToolResult` writes none, so the card is the one a later reload
   * draws from that message. The card can be missing, when the stored
   * transcript does not hold the call -- a store that kept the checkpoint and
   * lost the turn that made it -- and then there is nothing to settle. That
   * guard is held by "resumes a checkpointed navigating tool call on mount" in
   * `ag_ui_chat.test.ts`, whose transcript never made the call.
   */
  async #resumeFrom(checkpoint: NavigationCheckpoint, generation: number): Promise<void> {
    this.#host.conversationStore().saveCheckpoint(this.#threadId, null);
    const client = this.#host.ensureClient();
    // Called on the element, as `this.navigationResult(...)` always was.
    const landed = JSON.stringify(
      this.#host.navigationResult().call(this.#host.element, checkpoint),
    );
    // The store's save and `navigationResult` are host code, and either can
    // have stopped the restore. Going on answered the call and resumed anyway:
    // on the client taken before `navigationResult` ran, which nothing held any
    // more, with its tools still driving the page -- or, stopped by the save, on
    // the new chat's own client, which the line above had just built.
    if (!this.#restoring(generation)) {
      return;
    }
    client.addToolResult(checkpoint.toolCallId, landed);
    this.#host.transcript.card(checkpoint.toolCallId)?.settle(TOOL_CALL_STATUS.DONE, landed);
    await client.resume();
  }
}

/** One tool call as a restored assistant message carries it. */
interface RestoredToolCall {
  readonly id: string;
  readonly function: { readonly name: string; readonly arguments?: unknown };
  readonly metadata?: unknown;
}

/**
 * The tool calls a restored assistant turn carries, with anything shapeless dropped.
 *
 * Narrowing here rather than trusting the declared type, for three reasons that
 * point the same way.
 *
 * **`null` is a value this field really takes.** `@ag-ui/core` types `toolCalls`
 * as optional (`z.ZodOptional`), so TypeScript offers only `undefined` — but the
 * protocol's Python models declare `tool_calls: list[ToolCall] | None`, and a
 * server dumping them without `exclude_none` sends `null`. The two SDKs disagree
 * about the wire, and a client cannot afford to take either one's word for it.
 *
 * **A throw here costs the rest of the transcript.** This runs inside the replay
 * of stored history, one message at a time; an exception aborts the whole replay,
 * so a single bad entry silently truncates the conversation from that point on —
 * with no error state and nothing on screen to explain the gap.
 *
 * **Storage is untrusted anyway** — hand-edited, truncated, written by an older
 * version, or supplied by a host's own store. `messageAttachments` already takes
 * exactly this stance for the neighbouring field on the same message.
 */
function restoredToolCalls(value: unknown): readonly RestoredToolCall[] {
  return Array.isArray(value) ? value.filter(isRestoredToolCall) : [];
}

/** The tool calls a message makes: an assistant's, and none for any other. */
function callsOf(message: Message): readonly RestoredToolCall[] {
  return restoredToolCalls((message as { toolCalls?: unknown }).toolCalls);
}

/** Whether an unknown history entry has enough shape to render a tool card. */
function isRestoredToolCall(value: unknown): value is RestoredToolCall {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const call = value as { id?: unknown; function?: { name?: unknown } };
  return typeof call.id === "string" && typeof call.function?.name === "string";
}

/**
 * What `store` keeps its checkpoints in, to tell whether two stores are one record: the storage keys
 * of the built-in one, any other itself, and under the server's threads the one they wrap.
 */
function recordOf(store: ClientConversationStore): ClientConversationStore | string {
  const local = store instanceof RemoteConversationStore ? store.local : store;
  return local instanceof SessionStorageStore ? local[KEPT_UNDER] : local;
}

const NO_APPROVALS: readonly Interrupt[] = [];

/** The ids of the calls made since the last user turn, the only ones a run can still wait on. */
function lastTurnCalls(messages: readonly Message[]): readonly string[] {
  const asked = messages.map(({ role }) => role).lastIndexOf(MESSAGE_ROLE.USER);
  return messages
    .slice(asked + 1)
    .flatMap(callsOf)
    .map(({ id }) => id);
}

/**
 * The interrupts this element can answer for a run parked before the page
 * loaded: all of them when each is an approval of a call, otherwise none,
 * since a resume has to answer every interrupt and only approvals can be asked
 * here.
 */
function approvalsOnly(interrupts: readonly Interrupt[]): readonly Interrupt[] {
  const asked = interrupts.every(
    (interrupt) =>
      interrupt.toolCallId !== undefined &&
      (interrupt.metadata as { kind?: unknown } | undefined)?.kind === "approval",
  );
  return asked ? interrupts : NO_APPROVALS;
}

/**
 * `stored` with the results `own` holds for calls it left open, each after its call.
 * A result whose call `stored` lacks stays out: a provider refuses a result with no call.
 */
function withResults(stored: readonly Message[], own: readonly Message[]): readonly Message[] {
  const results = new Map(
    own.flatMap((message) => (message.role === "tool" ? [[message.toolCallId, message]] : [])),
  );
  const unknown = stored
    .flatMap((message) => (message.role === "assistant" ? toolCallIds(message.toolCalls) : []))
    .filter((id) => !results.has(id));
  return answerUnansweredCalls(stored, (id) => results.get(id) as Message, new Set(unknown));
}
