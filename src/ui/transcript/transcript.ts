import {
  A2UI_RENDER_TOOL,
  MESSAGE_ROLE,
  type ToolGroupDisplayMode,
  X_SUMMARY_KEY,
  X_SUMMARY_TEMPLATE_KEY,
} from "../../constants.js";
import type { AgUiToolCall, AgUiToolCallStart } from "../../core/agui_client.js";
import type { FooterMessage } from "../../core/footer_message.js";
import type { MessageRole } from "../../core/message_role.js";
import { skillNameFrom } from "../../skills/skill_name_from.js";
import type { ChartRenderer, ClientTool } from "../../tools/client_tool_registry.js";
import type { ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import type { ResultDisplay } from "../../tools/parse_result_display.js";
import { attachCopyButtons } from "../excerpts/attach_copy_buttons.js";
import { fillUiString } from "../fill_ui_string.js";
import { fillSummaryTemplate } from "../progress/fill_summary_template.js";
import { prettifyToolName } from "../progress/prettify_tool_name.js";
import { renderRunNotice } from "../progress/run_notice.js";
import { ThoughtsBlock } from "../progress/thoughts_block.js";
import {
  ToolCallCard,
  type ToolCallCardOptions,
  type ToolDisplayMode,
  type ToolPayload,
} from "../progress/tool_call_card.js";
import { ToolStepGroup } from "../progress/tool_step_group.js";
import type { UiStrings } from "../ui_strings.js";
import { groupsToolSteps } from "./groups_tool_steps.js";
import { interceptLinks } from "./intercept_links.js";
import { messageAvatar } from "./message_avatar.js";
import { PendingDots } from "./pending_dots.js";
import { renderMarkdown } from "./render_markdown.js";
import { renderOrWarn } from "./render_or_warn.js";
import { wrapWords } from "./reveal_words.js";
import { createStickToBottom, type StickToBottom } from "./stick_to_bottom.js";

/** What the transcript needs from the element that owns it. */
export interface TranscriptHost {
  /** The custom element: its text-animation attribute, and the `data-empty` stamp. */
  readonly element: HTMLElement;
  /** The scrolling message list. */
  readonly messages: HTMLDivElement;
  /** The empty-state region at the top of the list. */
  readonly emptyWrap: HTMLDivElement;
  /** The resolved string table. */
  readonly strings: () => UiStrings;
  /** The element's `allowImages`, read per render. */
  readonly allowImages: () => boolean;
  /** Resolve a frontend tool by name, for its `x-summary`. */
  readonly resolveTool: (name: string) => ClientTool | null;
  /** The element's `toolSummaries`, read per card. */
  readonly toolSummaries: () => Record<string, string>;
  /** The server catalog's label for a tool, if it sent one. */
  readonly serverSummary: (name: string) => string | undefined;
  /** The server catalog's `{name}` label template for a tool, if it sent one. */
  readonly serverSummaryTemplate: (name: string) => string | undefined;
  /** How a tool's arguments read: its own schema's, else the server catalog's. */
  readonly argumentDisplays: (name: string) => ArgumentDisplays | undefined;
  /** How the server catalog says a tool's result reads, asked when its call settles. */
  readonly resultDisplay: (name: string) => ResultDisplay | undefined;
  /** How a result draws its nested values (`data-tool-result-nested`), asked as each is drawn. */
  readonly nestedResult: () => "count" | "expand";
  /** The element's `locale`, read per card: its readable lists draw dates and fractions in it. */
  readonly locale: () => string;
  /** The element's `formatToolPayload`, asked per region of a card. */
  readonly formatToolPayload: (payload: ToolPayload) => Node | string | null;
  /** The element's `toolDisplay`, read per card: it decides whether calls fold into a step group. */
  readonly toolDisplay: () => ToolDisplayMode;
  /** The element's `toolGroupDisplay`, read per row: it decides what a lone step offers. */
  readonly toolGroupDisplay: () => ToolGroupDisplayMode;
  /** Told after every change to what the list holds, which is when the empty state is re-read. */
  readonly changed: () => void;
  /** Whether an empty conversation shows a welcome, which is read from its first line. */
  readonly welcomes: () => boolean;
  /** Told whether any approval, question or confirmation is open, whenever that is read again. */
  readonly asking: (asking: boolean) => void;
  /** The note under every finished answer (`data-answer-note`), or `null` for none. */
  readonly answerNote: () => string | null;
  /** The element's `renderMessageFooter`, asked per finished answer; `null` draws nothing. */
  readonly renderFooter: (message: FooterMessage) => Node | null;
  /** The element's `disposeMessageFooter`, handed each footer node that leaves the transcript. */
  readonly disposeFooter: (node: Node) => void;
}

/**
 * The transcript: the bubbles, the open answer group, the pending dots, the
 * reasoning region, the tool cards by call id, and the scroller that follows
 * the foot.
 *
 * The hub most other parts of the element draw into, so it holds only the
 * transcript's own state and asks the element for nothing but configuration.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class Transcript {
  readonly #host: TranscriptHost;
  /** Tool-call cards awaiting execution, keyed by call id. */
  readonly #toolCards = new Map<string, ToolCallCard>();
  /** Card elements by call id, so a rendering handler can find its own card. */
  readonly #cardElements = new Map<string, HTMLElement>();
  /**
   * Cards whose call is being run, by call id. A card leaves the awaiting ones
   * the moment its call is dispatched, and a handler that opens a prompt on its
   * own card is still running long after, so it is found here.
   */
  readonly #running = new Map<string | undefined, ToolCallCard>();
  /**
   * Call ids whose card was already settled from a streamed server-side result
   * (`TOOL_CALL_RESULT`), so the post-run executeTool sweep doesn't overwrite
   * the real output with the generic "executed on the server" fallback.
   */
  readonly #serverSettled = new Set<string>();
  /**
   * The guides each thread's runs offered, the union over its runs, keyed by
   * thread and kept for the element's life, so a new thread starts with none,
   * switching back finds a thread's names again, and a late report from a
   * stopped run lands on its own thread. A wipe keeps them: a retry
   * redraws the same thread.
   */
  readonly #guides = new Map<string, Set<string>>();
  /** What stands ahead of the conversation without being part of it; see {@link lead}. */
  #lead: HTMLElement | null = null;
  /** Follows the foot of the transcript, and stops when the reader scrolls away. */
  #scroller!: StickToBottom;
  /** The dots at the foot of the open answer, and the rule for when they show. */
  readonly #dots: PendingDots;
  // The current assistant turn's grouping container. One `.answer`
  // wraps everything a single answer produces — streamed text, tool cards, the
  // pending indicator — so it can be boxed as one "well" by CSS. Opened on the
  // turn's first run start, closed at settle, so it spans the whole multi-round
  // frontend-tool loop (which is several AG-UI runs), not one run. `null`
  // between turns; user bubbles never enter it.
  #currentGroup: HTMLDivElement | null = null;
  // The current turn's streamed-reasoning region, shown at the top of
  // the answer group while a reasoning model thinks and collapsed once the
  // answer's first text token arrives. `null` outside a reasoning turn.
  #thoughts: ThoughtsBlock | null = null;
  /** The step group behind each group element, so a new card can find its run. */
  readonly #stepGroups = new WeakMap<Element, ToolStepGroup>();
  /** Each card's redraw under the catalog as it stands, by its element, for {@link refreshResults}. */
  readonly #cardsByElement = new WeakMap<Element, () => void>();
  /**
   * An empty comment after each step group that has rendered output, which
   * every later output is placed before, so a group's outputs come out in call
   * order. Every card of a round joins its group before any handler runs, so
   * placing each output straight after the group would put the newest first;
   * and a marker rather than the last output, because an output may be a
   * fragment, which leaves nothing behind to place the next one after.
   */
  readonly #groupEnds = new WeakMap<Element, Comment>();
  /**
   * The step group element each placed output belongs to. A tool's own output
   * does not end its group: the next call joins the group above it. Without
   * that, replay -- which draws each restored call's output before the next
   * call's card -- would split a run the live stream drew as one group.
   */
  readonly #outputGroups = new WeakMap<Node, Element>();
  /** The nodes `renderMessageFooter` drew, in order, each handed to the dispose hook on its way out. */
  #footers: Node[] = [];
  /** Each finished answer's id, by its bubble, for the link event to name. */
  readonly #messageIds = new WeakMap<Element, string>();

  constructor(host: TranscriptHost) {
    this.#host = host;
    this.#dots = new PendingDots({
      messages: host.messages,
      group: () => this.ensureGroup(),
      strings: host.strings,
      grew: () => this.follow(),
      asking: host.asking,
    });
    // A link in an answer or a drawn surface is offered to the host; one elsewhere (a footer, a card) is not.
    interceptLinks(host.messages, host.element, (anchor) => {
      const bubble = anchor.closest(".message--assistant");
      if (bubble !== null) {
        return this.#messageIds.get(bubble) ?? null;
      }
      return anchor.closest("[data-a2ui-surface]") === null ? undefined : null;
    });
  }

  /**
   * Start following the foot of the list, and wire the jump button to it.
   * Called while rendering rather than at construction: the viewport has to
   * exist and the observer has to have something to observe. The button
   * outlives a connection, so its listener goes under `signal`.
   */
  mountScroller(jumpButton: HTMLButtonElement, signal: AbortSignal, onJump: () => void): void {
    jumpButton.addEventListener("click", onJump, { signal });
    // What the last connection's reader had missed; this one starts at the foot.
    delete jumpButton.dataset["missed"];
    this.#scroller = createStickToBottom({
      viewport: this.#host.messages,
      onMissedContent: (missed) => {
        jumpButton.dataset["missed"] = String(missed);
      },
      startsAtTop: () => this.isEmpty() && this.#host.welcomes(),
    });
  }

  /** Stop following, when the element leaves the document. */
  disposeScroller(): void {
    this.#scroller.dispose();
  }

  /** Keep the list at its foot, if the reader is there. */
  follow(): void {
    this.#scroller.follow();
  }

  /** Go to the foot, whether or not the reader had scrolled away. */
  jump(): void {
    this.#scroller.jump();
  }

  /** Whether the empty-state region is showing, which is when nothing else is. */
  isEmpty(): boolean {
    return !this.#host.emptyWrap.hidden;
  }

  /** The card drawn for a call id, while it is still awaiting execution. */
  card(callId: string): ToolCallCard | undefined {
    return this.#toolCards.get(callId);
  }

  /** Every card still awaiting execution. */
  cards(): IterableIterator<ToolCallCard> {
    return this.#toolCards.values();
  }

  /** Stop tracking a call's card as awaiting execution. */
  forgetCard(callId: string): void {
    this.#toolCards.delete(callId);
  }

  /** Remember the element a call's card is, for a renderer to place itself against. */
  setCardElement(callId: string, element: HTMLElement): void {
    this.#cardElements.set(callId, element);
  }

  /** Record that a call's card was settled from a streamed server-side result. */
  markServerSettled(callId: string): void {
    this.#serverSettled.add(callId);
  }

  /** Whether a call's card was settled from a streamed server-side result. */
  isServerSettled(callId: string): boolean {
    return this.#serverSettled.has(callId);
  }

  /** Fold the reasoning region away, once the answer has begun. */
  collapseThoughts(): void {
    this.#thoughts?.collapse();
  }

  /**
   * Stop the reasoning region's clock and settle its header, when reasoning
   * ends or whatever replaces its end arrives first. A no-op without one.
   */
  settleThoughts(): void {
    this.#thoughts?.settle();
  }

  /**
   * Close the turn's answer group. Drop it if the turn rendered nothing
   * (e.g. a server-only round that streamed no text/card) so an opted-in
   * well leaves no empty box behind.
   */
  closeGroup(): void {
    if (this.#currentGroup !== null && this.#currentGroup.childElementCount === 0) {
      this.#currentGroup.remove();
      this.updateEmptyState();
    }
    // A turn can end with its reasoning never ended, by a stop, an error or a
    // server that sent no end, and the live label must not outlive the turn.
    this.settleThoughts();
    this.#currentGroup = null;
    this.#thoughts = null;
  }

  /**
   * Let go of the open turn: its group, its reasoning region, its pending dots
   * and the cards awaiting execution. The first half of wiping the transcript.
   */
  releaseTurn(): void {
    this.#currentGroup = null;
    this.#thoughts = null;
    this.#dots.stop();
    this.#toolCards.clear();
  }

  /** Forget which cards settled from the server and where each card is. */
  forgetCards(): void {
    this.#serverSettled.clear();
    this.#cardElements.clear();
    this.#running.clear();
  }

  /** Remember the card of a call being run, for {@link setAsking}. */
  holdRunning(callId: string, card: ToolCallCard): void {
    this.#running.set(callId, card);
  }

  /**
   * Say whether a prompt is open on the card of a running call, for as long as
   * which the dots are down. A call id of none, or one no card was held for, has
   * no card to say it on.
   */
  setAsking(callId: string | undefined, asking: boolean): void {
    this.#dots.setAsking(callId, asking);
    this.#running.get(callId)?.setAsking(asking);
  }

  /** Empty the list back to its empty-state region. The last half of wiping it. */
  empty(): void {
    this.#host.messages.replaceChildren(
      ...(this.#lead === null ? [] : [this.#lead]),
      this.#host.emptyWrap,
    );
    this.updateEmptyState();
  }

  /**
   * Put `row` ahead of everything in the list, or nothing for `null`, and `draw` it in its place.
   * It is not counted as part of the conversation, and a wipe leaves it. What the reader has before
   * them stays where it is, and an empty conversation starts at its top.
   */
  lead(row: HTMLElement | null, draw: () => void): void {
    const { messages, emptyWrap } = this.#host;
    const { scrollHeight, scrollTop } = messages;
    const following = this.#scroller.following();
    const moved = row !== this.#lead;
    draw();
    if (moved) {
      this.#lead?.remove();
      this.#lead = row;
      if (row !== null) {
        emptyWrap.before(row);
      }
    }
    if (this.isEmpty()) {
      messages.scrollTop = moved ? 0 : scrollTop;
    } else if (following) {
      this.follow();
    } else {
      messages.scrollTop = scrollTop + messages.scrollHeight - scrollHeight;
    }
  }

  /** The bubble behind `AgUiChat.appendMessage`, whose doc is the contract. */
  append(role: MessageRole, content: string): HTMLDivElement {
    const bubble = document.createElement("div");
    bubble.className = `message message--${role}`;
    bubble.setAttribute("part", `message message-${role}`);
    // Before the bubble, as its sibling: inside it, a streamed answer's redraw
    // would wipe it and Copy would read it.
    const avatar = messageAvatar(this.#host.element, role);
    if (role === MESSAGE_ROLE.ASSISTANT) {
      bubble.innerHTML = renderMarkdown(content, { allowImages: this.#host.allowImages() });
      // A finished bubble: rehydrated history, or a whole message appended at
      // once. The streaming bubble gets its buttons in onTextEnd instead.
      attachCopyButtons(bubble, this.#host.strings());
      this.ensureGroup().append(...(avatar === null ? [] : [avatar]), bubble);
    } else {
      this.#currentGroup = null;
      bubble.textContent = content;
      this.#host.messages.append(...(avatar === null ? [] : [avatar]), bubble);
    }
    this.updateEmptyState();
    // A user bubble means someone just pressed Send, which is as deliberate as
    // pressing the jump button -- so it goes to the bottom even if they had
    // scrolled away to re-read something before typing.
    if (role === MESSAGE_ROLE.USER) {
      this.jump();
    } else {
      this.follow();
    }
    return bubble;
  }

  /**
   * The note and the host's footer under one finished answer, after its action
   * row, or nothing when neither is set.
   *
   * Called before the answer's action row is attached, which puts the row
   * between the bubble and this: the row is found as the bubble's next sibling,
   * so nothing may stand between them. For an answer only, never a failed run.
   */
  appendFooter(bubble: HTMLElement, message: FooterMessage): void {
    if (message.id !== undefined) {
      this.#messageIds.set(bubble, message.id);
    }
    const note = this.#host.answerNote();
    const drawn = renderOrWarn(() => this.#host.renderFooter(message), "message footer");
    if (note === null && drawn === null) {
      return;
    }
    const footer = document.createElement("div");
    footer.className = "message-footer";
    footer.setAttribute("part", "message-footer");
    if (note !== null) {
      const line = document.createElement("p");
      line.className = "answer-note";
      line.setAttribute("part", "answer-note");
      line.textContent = note;
      footer.append(line);
    }
    if (drawn !== null) {
      this.#footers.push(drawn);
      footer.append(drawn);
    }
    bubble.after(footer);
    this.afterGrew();
  }

  /**
   * Let go of every footer `renderMessageFooter` drew, handing each to the
   * dispose hook, with the transcript they were in or on disconnect.
   */
  disposeFooters(): void {
    const drawn = this.#footers;
    this.#footers = [];
    for (const node of drawn) {
      try {
        this.#host.disposeFooter(node);
      } catch (error) {
        console.warn("ag-ui-chat: dispose failed for message footer", error);
      }
    }
  }

  /**
   * The open answer group, creating and appending it on first use. Everything a
   * single assistant turn renders (text, tool cards, the pending indicator)
   * goes inside it, so the opt-in `data-answer-well` styling can box the whole
   * turn. Idempotent across the turn's runs — it persists until the run's
   * settle closes it, see {@link closeGroup}.
   */
  ensureGroup(): HTMLDivElement {
    if (this.#currentGroup === null) {
      const group = document.createElement("div");
      group.className = "answer";
      group.setAttribute("part", "answer");
      this.#currentGroup = group;
      this.#host.messages.appendChild(group);
      this.updateEmptyState();
    }
    return this.#currentGroup;
  }

  /**
   * Word-by-word reveal for the `word` text-animation mode, applied to a
   * completed assistant bubble. `fade` is pure CSS (no JS); `none` is a no-op.
   */
  revealWords(bubble: HTMLDivElement): void {
    if (this.#host.element.getAttribute("data-text-animation") === "word") {
      wrapWords(bubble);
    }
  }

  /**
   * Hide the empty-state region once the message list holds anything else, and
   * say so on the host as `data-empty`.
   *
   * Stamped on the host because the layout has to answer it: where the
   * composer sits is decided outside the list this region lives in, and no
   * selector reaches from inside the list back up to the list's siblings. It is
   * also a documented styling hook for a host's own chrome around a full-page
   * chat.
   */
  updateEmptyState(): void {
    const uncounted = this.#lead === null ? 1 : 2;
    this.#host.emptyWrap.hidden = this.#host.messages.childElementCount > uncounted;
    this.#host.element.toggleAttribute("data-empty", !this.#host.emptyWrap.hidden);
    this.#host.changed();
  }

  /** A muted "⏹ Stopped" line in the transcript (distinct from the failed bubble). */
  appendStoppedNote(): void {
    const note = document.createElement("div");
    note.className = "stopped-note";
    note.setAttribute("part", "stopped");
    note.setAttribute("role", "status");
    note.textContent = this.#host.strings().stopped;
    this.ensureGroup().appendChild(note);
    this.updateEmptyState();
    this.follow();
  }

  /** The muted token-usage line under a finished turn. */
  appendUsageLine(text: string): void {
    const line = document.createElement("div");
    line.className = "usage-line";
    line.setAttribute("part", "usage-line");
    line.textContent = text;
    this.ensureGroup().appendChild(line);
    this.follow();
  }

  /** The run, or a further round of it, was asked for: opens the answer group, with its dots. */
  runStarted(): void {
    this.ensureGroup();
    this.#dots.start();
  }

  /** The run is over, however it ended: nothing drawn from here on brings the dots back. */
  runEnded(): void {
    this.#dots.stop();
  }

  /** An event of the run arrived. */
  heard(): void {
    this.#dots.heard();
  }

  /** The answer's text moved, or the round's stream ended. */
  streamed(): void {
    this.#dots.streamed();
  }

  /** The answer's text, or the reasoning, ended. */
  settling(): void {
    this.#dots.settling();
  }

  /**
   * The current turn's thoughts region, creating it (at the top of the answer
   * group, above any streamed text or tool cards) on first sight. Idempotent
   * across a turn's reasoning tokens.
   */
  showThoughts(): ThoughtsBlock {
    if (this.#thoughts === null) {
      this.#thoughts = new ThoughtsBlock(this.#host.strings());
      const group = this.ensureGroup();
      group.insertBefore(this.#thoughts.element, group.firstChild);
      this.updateEmptyState();
      this.follow();
    }
    return this.#thoughts;
  }

  /** Add `names` to the guides offered on `threadId`, by a run or by the stored thread. */
  offerGuides(threadId: string, names: readonly string[]): void {
    if (names.length === 0) {
      return;
    }
    const held = this.#guides.get(threadId) ?? new Set<string>();
    for (const name of names) {
      held.add(name);
    }
    this.#guides.set(threadId, held);
  }

  /**
   * Render a notice for a `load_capability` call on `threadId`; ``true`` when handled.
   *
   * A guide one of the thread's runs offered reads as reading that guide, any
   * other capability as using a skill. Shared by the live stream and history
   * replay so the transcript looks the same before and after a reload.
   */
  noticeIfSkillLoad(call: AgUiToolCall, threadId: string): boolean {
    const skill = skillNameFrom(call);
    if (skill === null) {
      return false;
    }
    if (this.#guides.get(threadId)?.has(skill) === true) {
      this.appendNotice(
        "📖",
        fillUiString(this.#host.strings().readingGuide, { name: skill }),
        "guide",
      );
      return true;
    }
    this.appendNotice(
      "✨",
      fillUiString(this.#host.strings().usingSkill, { name: skill }),
      "skill",
    );
    return true;
  }

  /**
   * An inline notice about something the run did.
   *
   * Goes through {@link ensureGroup} like a tool card so it lands *inside* the
   * assistant turn it annotates rather than floating between turns, and does
   * the same empty-state and scroll bookkeeping afterwards.
   *
   * `undo` is offered only where the agent rearranged the user's own window --
   * see {@link renderRunNotice} for why a notice may carry that one control and
   * nothing else.
   */
  appendNotice(
    icon: string,
    text: string,
    kind: string,
    undo?: { readonly label: string; readonly onActivate: () => void },
  ): void {
    this.ensureGroup().appendChild(renderRunNotice(icon, text, kind, undo));
    this.updateEmptyState();
    this.follow();
  }

  /** Put `element` at the foot of the list, outside any turn. */
  appendBlock(element: HTMLElement): void {
    this.#currentGroup = null;
    this.#host.messages.append(element);
    this.updateEmptyState();
    this.follow();
  }

  /**
   * Place a tool's rendered node against its own card.
   *
   * Anchored rather than appended because a client tool's handler does not run
   * until the round is over: appending would put the node after everything the
   * model said next, visibly detached from the call that produced it, and in a
   * different order than the same transcript takes on reload. The card was
   * created inline, in the right place, so anchoring makes *when* the handler
   * runs stop mattering.
   */
  renderToolOutput(render: ChartRenderer, call: AgUiToolCall): void {
    const node = renderOrWarn(() => render(call.args), `tool ${call.name}`);
    if (node === null) {
      return;
    }
    // `after` rather than an insert-or-append branch: both callers set the card
    // element immediately before calling, and a parentless anchor makes `after`
    // a no-op, so the alternative would be a branch nothing can reach.
    //
    // A card folded into a step group has its output placed after the group
    // rather than inside it, so a chart is never hidden one click down.
    const anchor = this.#cardElements.get(call.id);
    const group = anchor?.closest(".tool-group");
    if (group === null || group === undefined) {
      anchor?.after(node);
    } else {
      let end = this.#groupEnds.get(group);
      if (end === undefined) {
        end = document.createComment("");
        group.after(end);
        this.#groupEnds.set(group, end);
      }
      const placed = node instanceof DocumentFragment ? [...node.children] : [node];
      end.before(node);
      for (const output of placed) {
        this.#outputGroups.set(output, group);
      }
    }
    this.afterGrew();
  }

  /** Update the empty state and follow the foot, after the transcript grew. */
  afterGrew(): void {
    this.updateEmptyState();
    this.follow();
  }

  /**
   * Draw the card of a call whose arguments are still being written, unless it has one. One a
   * run's end left {@link ToolCallCard.unwritten} is drawn anew, as by {@link cardFor}.
   */
  startCard(call: AgUiToolCallStart): void {
    const existing = this.#toolCards.get(call.id);
    if (existing === undefined || existing.unwritten) {
      this.#drawCard({ ...call, args: {} }, { label: this.#preparingLabel(call) });
    }
  }

  /**
   * The card for ``call``, creating and appending it on first sight, and filling in one that
   * {@link startCard} drew.
   *
   * The run's tool-call handler creates the card (pending) during the run; the
   * tool's execution later retrieves the same card to settle it.
   */
  cardFor(call: AgUiToolCall): ToolCallCard {
    const existing = this.#toolCards.get(call.id);
    if (existing === undefined || existing.unwritten) {
      return this.#drawCard(call);
    }
    if (existing.preparing) {
      existing.prepared(call.args, this.#labelFor(call), this.#host.argumentDisplays(call.name));
      this.#refreshWith(existing, call);
      this.follow();
    }
    return existing;
  }

  /** What a call is called while it is prepared, in place of its name; `null` keeps the name. */
  #preparingLabel(call: AgUiToolCallStart): string | null {
    return call.name === A2UI_RENDER_TOOL && this.#givenLabel({ ...call, args: {} }) === null
      ? this.#host.strings().toolPreparingForm
      : null;
  }

  /** Have a late catalog redraw ``card`` as the card of ``call``. */
  #refreshWith(card: ToolCallCard, call: AgUiToolCall): void {
    this.#cardsByElement.set(card.element, () => {
      card.relabel(this.#labelFor(call), this.#preparingLabel(call));
      card.refreshArguments(this.#host.argumentDisplays(call.name));
      card.refreshResult();
    });
  }

  /** Draw a card at the foot of the turn, or in the place of the one the call id already has. */
  #drawCard(call: AgUiToolCall, preparing?: ToolCallCardOptions["preparing"]): ToolCallCard {
    const replaced = this.#toolCards.get(call.id)?.element;
    const summary = this.#labelFor(call);
    const displays = this.#host.argumentDisplays(call.name);
    const card = new ToolCallCard(call.name, call.args, summary, this.#host.strings(), {
      ...(displays === undefined ? {} : { display: { arguments: displays } }),
      // A thunk over the live property, not the property itself: the card keeps
      // this for the life of the call, and the result region is filled when the
      // tool settles -- which can be long after a host set the hook.
      formatPayload: (payload) => this.#host.formatToolPayload(payload),
      // A thunk too; a catalog landing after the settle redraws it through refreshResults.
      resultDisplay: () => this.#host.resultDisplay(call.name),
      nestedResult: () => this.#host.nestedResult(),
      metadata: call.metadata,
      locale: this.#host.locale(),
      ...(preparing === undefined ? {} : { preparing }),
    });
    this.#toolCards.set(call.id, card);
    this.#refreshWith(card, call);
    const name = preparing?.label ?? summary;
    if (replaced !== undefined) {
      this.#replaceCard(replaced, card.element, name);
    } else if (groupsToolSteps(this.#host.toolDisplay())) {
      this.#stepGroup().add(card.element, name);
    } else {
      this.ensureGroup().appendChild(card.element);
    }
    this.updateEmptyState();
    this.follow();
    return card;
  }

  /** Put ``card`` where ``replaced`` is, in its step group if it joined one. */
  #replaceCard(replaced: HTMLElement, card: HTMLElement, name: string): void {
    const group = replaced.closest(".tool-group");
    if (group === null) {
      replaced.replaceWith(card);
    } else {
      (this.#stepGroups.get(group) as ToolStepGroup).replace(replaced, card, name);
    }
  }

  /**
   * The label a call's card and step row show.
   *
   * A template filled from the call's arguments comes first: the tool's own
   * `x-summary-template`, else the server catalog's `summary_template`. One the
   * arguments cannot fill falls through, whole, to the static chain: the tool's
   * own `x-summary`; then an explicit `toolSummaries` entry; then the fetched
   * server catalog (`data-tools-url`), which covers server-side tools whose
   * schema never reached the browser; then the prettified name.
   */
  #labelFor(call: AgUiToolCall): string {
    return this.#givenLabel(call) ?? prettifyToolName(call.name);
  }

  /** The label a tool, the host or the server gives the call; `null` when none does. */
  #givenLabel(call: AgUiToolCall): string | null {
    const parameters = this.#host.resolveTool(call.name)?.parameters;
    const own = parameters?.[X_SUMMARY_TEMPLATE_KEY];
    const template = typeof own === "string" ? own : this.#host.serverSummaryTemplate(call.name);
    const filled =
      template === undefined
        ? null
        : fillSummaryTemplate(template, call.args, this.#host.argumentDisplays(call.name));
    if (filled !== null) {
      return filled;
    }
    const labelled = parameters?.[X_SUMMARY_KEY];
    return typeof labelled === "string"
      ? labelled
      : (this.#host.toolSummaries()[call.name] ?? this.#host.serverSummary(call.name) ?? null);
  }

  /**
   * Redraw every card under the catalog as it now stands, once it landed: its
   * label, its arguments and a settled result, then each step group's row and
   * repeat ordinals, which are counted from the labels.
   */
  refreshResults(): void {
    for (const element of this.#host.messages.querySelectorAll(".tool-call")) {
      this.#cardsByElement.get(element)?.();
    }
    for (const element of this.#host.messages.querySelectorAll(".tool-group")) {
      this.#stepGroups.get(element)?.relabel();
    }
  }

  /** Redraw every step group's row, for a change of the inner display, which no card announces. */
  refreshStepGroups(): void {
    for (const element of this.#host.messages.querySelectorAll(".tool-group")) {
      this.#stepGroups.get(element)?.refresh();
    }
  }

  /**
   * Open the step group ``card`` sits in, at once, ahead of a prompt about to be
   * drawn inside it. A no-op for a card drawn in a card display mode, which has
   * no group.
   */
  revealStep(card: ToolCallCard): void {
    const group = card.element.closest(".tool-group");
    (group === null ? undefined : this.#stepGroups.get(group))?.reveal();
  }

  /**
   * The step group a new card joins. Consecutive cards share one, and so do
   * cards separated only by the group's own rendered output; anything else in
   * between (text, a confirmation, a question) starts the next. The dots are
   * skipped over: they stand below whatever the turn drew last.
   */
  #stepGroup(): ToolStepGroup {
    const answer = this.ensureGroup();
    const last = this.#dots.lastDrawn(answer);
    const existing =
      last === null ? undefined : this.#stepGroups.get(this.#outputGroups.get(last) ?? last);
    if (existing !== undefined) {
      return existing;
    }
    const group = new ToolStepGroup(this.#host.strings(), this.#host.toolGroupDisplay);
    this.#stepGroups.set(group.element, group);
    if (last === null) {
      answer.prepend(group.element);
    } else {
      last.after(group.element);
    }
    return group;
  }
}
