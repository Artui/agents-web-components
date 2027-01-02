import { OPEN_THREAD_EVENT } from "../../constants.js";
import type { ThreadMeta, ThreadStatus } from "../../core/conversation_store.js";
import type { OpenThreadDetail } from "../../core/events/open_thread_detail.js";
import { ParentBreadcrumb } from "../history/parent_breadcrumb.js";
import type { UiStrings } from "../ui_strings.js";
import { type AgentNameFormatter, agentDisplayName } from "./agent_display_name.js";
import { agentLabel, type DrawnAgent } from "./agent_label.js";
import { ChildSessionLink } from "./child_session_link.js";
import type { ChildSessionMessage } from "./child_session_message.js";
import { childSessionReceipt } from "./child_session_receipt.js";
import { renderChildSessionMessage } from "./child_session_report.js";
import { mentionedHandle } from "./mentioned_handle.js";
import type { ToolCallCard } from "./tool_call_card.js";
import { wordChildReport } from "./word_child_report.js";

/** What {@link ChildSessions} needs from the chat it serves. */
export interface ChildSessionsHost {
  /** The chat element: {@link OPEN_THREAD_EVENT} is dispatched on it. */
  readonly element: HTMLElement;
  /** The transcript's container: a link no longer inside it was drawn over. */
  readonly transcript: () => HTMLElement;
  readonly strings: () => UiStrings;
  /** The element's `formatAgentName`, read each time an agent is named; `null` shows the id. */
  readonly formatAgentName: () => AgentNameFormatter | null;
  /** The thread on screen. */
  readonly activeThread: () => string;
  /** Open `threadId` in this chat, the way a row picked in the drawer does. */
  readonly open: (threadId: string) => void;
}

/**
 * The chat's side of child sessions: the link in each card that started one, the
 * card of what a child sent back, and the breadcrumb from a child to its parent.
 *
 * Both read the thread list the chat already holds, from whichever of its two
 * sources last delivered one (the drawer's listing or the status watch), and
 * nothing here asks for a list of its own. A link drawn before any list
 * arrives reads as plain, and is reworded when one does.
 *
 * Opening a thread asks first: {@link OPEN_THREAD_EVENT} goes out cancelable,
 * since the chat cannot tell which agent it serves and a child usually runs on
 * another. A host that routes threads across agents takes it and calls
 * `preventDefault()`; otherwise the thread opens in place.
 */
export class ChildSessions {
  readonly #host: ChildSessionsHost;
  readonly #breadcrumb: ParentBreadcrumb;
  readonly #links = new Set<ChildSessionLink>();
  /** What each report and question card draws, for as long as the card is held elsewhere. */
  readonly #reports = new WeakMap<Element, ChildSessionMessage>();
  #threads: readonly ThreadMeta[] = [];
  #rewordQueued = false;
  readonly #gone = new Set<string>();

  constructor(host: ChildSessionsHost) {
    this.#host = host;
    this.#breadcrumb = new ParentBreadcrumb((parent) => this.#open(parent.scope, parent.threadId));
    host.element.addEventListener("click", (event) => this.#openReported(event));
  }

  /** The breadcrumb's root, for the chat to place in its column. */
  get breadcrumb(): HTMLElement {
    return this.#breadcrumb.element;
  }

  /**
   * Link `card` to the child its result names, when it is a `start_session`
   * or `delegate_to` receipt. Anything else, a refusal included, leaves the card alone.
   */
  attach(card: ToolCallCard, content: string): void {
    const toolName = card.element.getAttribute("data-tool-name");
    const receipt = childSessionReceipt(toolName, content);
    if (receipt === null) {
      return;
    }
    // The receipt says who got the work, which an approval may have changed from the stored call.
    // For one without a handle, the arguments are whole here: the result ends the call.
    const link = new ChildSessionLink(
      receipt,
      receipt.handle ?? mentionedHandle(toolName, card.approvedArgs ?? card.args),
      (target) => this.#open(target.agentId, target.threadId),
    );
    // Among no others yet: the rewording that follows sets it apart from any it reads like.
    this.#word(link, []);
    card.subagentSlot.appendChild(link.element);
    this.#links.add(link);
    this.#rewordSoon();
  }

  /** The card for what a child sent its parent, renamed from here on when a name changes. */
  report(message: ChildSessionMessage, allowImages: boolean): HTMLElement {
    const card = renderChildSessionMessage(
      message,
      this.#host.strings(),
      allowImages,
      this.#reportLabel(message, []),
    );
    this.#reports.set(card, message);
    this.#rewordSoon();
    return card;
  }

  /** Take a thread list the chat received, rewording every link and the breadcrumb. */
  listed(threads: readonly ThreadMeta[]): void {
    this.#threads = threads.map((meta) =>
      meta.parent !== undefined && this.#gone.has(meta.parent.threadId)
        ? withoutParent(meta)
        : meta,
    );
    this.#reword();
    this.shown();
  }

  /** The status the held list gives `threadId`, or `null` when it lists none. */
  status(threadId: string): ThreadStatus | null {
    return this.#threads.find((meta) => meta.threadId === threadId)?.status ?? null;
  }

  /** A thread was deleted: no list, now or later, names it as a parent. */
  deleted(threadId: string): void {
    this.#gone.add(threadId);
    this.listed(this.#threads);
  }

  /** The thread on screen changed: the breadcrumb follows it. */
  shown(): void {
    this.#breadcrumb.show(this.#threads, this.#host.activeThread(), this.#host.strings());
  }

  /** Name every agent again, after the host's formatter changed. */
  renamed(): void {
    this.#reword();
  }

  /** Word everything again, after the strings changed. */
  relocalize(): void {
    this.renamed();
    this.shown();
  }

  /**
   * A new link or card can make two agents read the same, on ones drawn before it. The
   * caller puts a report's card in the transcript after it is returned, so this waits.
   */
  #rewordSoon(): void {
    if (!this.#rewordQueued) {
      this.#rewordQueued = true;
      queueMicrotask(() => {
        this.#rewordQueued = false;
        this.#reword();
      });
    }
  }

  /** Word every link and report card in the transcript, dropping the links drawn over. */
  #reword(): void {
    const transcript = this.#host.transcript();
    for (const link of this.#links) {
      if (!transcript.contains(link.element)) {
        this.#links.delete(link);
      }
    }
    const cards = this.#reportCards();
    const everyone = [
      ...[...this.#links].map(linkedAgent),
      ...cards.map(([, message]) => this.#reportedAgent(message)),
    ];
    for (const link of this.#links) {
      this.#word(link, everyone);
    }
    for (const [card, message] of cards) {
      const label = this.#reportLabel(message, everyone);
      wordChildReport(card, message, this.#host.strings(), label);
    }
  }

  #reportCards(): (readonly [Element, ChildSessionMessage])[] {
    const drawn: (readonly [Element, ChildSessionMessage])[] = [];
    for (const card of this.#host.transcript().querySelectorAll(".child-report")) {
      // A host's activity renderer can use the class too, and its card is its own.
      const message = this.#reports.get(card);
      if (message !== undefined) {
        drawn.push([card, message]);
      }
    }
    return drawn;
  }

  #word(link: ChildSessionLink, everyone: readonly DrawnAgent[]): void {
    const row = this.#threads.find((meta) => meta.threadId === link.receipt.threadId);
    link.update(
      this.#host.strings(),
      row?.status ?? null,
      agentLabel(linkedAgent(link), everyone, () => this.#named(link.receipt.agentId)),
    );
  }

  /**
   * Who a report or a question is from: the agent it names itself. One that names none, as
   * from an older server, takes that of the link of its thread: the agent has one name in
   * one conversation.
   */
  #reportedAgent(message: ChildSessionMessage): DrawnAgent {
    // A link drawn over, as by another thread, is held until the links are worded again.
    const link = [...this.#links].find(
      ({ element, handle, receipt }) =>
        this.#host.transcript().contains(element) &&
        handle !== null &&
        receipt.threadId === message.threadId,
    );
    const { agentHandle, shownName } = message;
    if (agentHandle === null && shownName === null && link !== undefined) {
      return linkedAgent(link);
    }
    return { handle: agentHandle ?? link?.handle ?? null, name: shownName };
  }

  #reportLabel(message: ChildSessionMessage, everyone: readonly DrawnAgent[]): string {
    return agentLabel(this.#reportedAgent(message), everyone, () => this.#named(message.agentName));
  }

  #named(agentId: string): string {
    return agentDisplayName(agentId, this.#host.formatAgentName());
  }

  /** A click on a child's report card's link, delegated: the card is drawn by a renderer. */
  #openReported(event: Event): void {
    const target = event.composedPath()[0];
    const link = target instanceof Element ? target.closest(".child-report-link") : null;
    if (link !== null) {
      this.#open(
        link.getAttribute("data-agent-id") || null,
        String(link.getAttribute("data-thread-id")),
      );
    }
  }

  #open(agentId: string | null, threadId: string): void {
    const event = new CustomEvent<OpenThreadDetail>(OPEN_THREAD_EVENT, {
      detail: { agentId, threadId },
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    if (this.#host.element.dispatchEvent(event)) {
      this.#host.open(threadId);
    }
  }
}

function linkedAgent(link: ChildSessionLink): DrawnAgent {
  return { handle: link.handle, name: link.receipt.shownName };
}

function withoutParent(meta: ThreadMeta): ThreadMeta {
  const { parent: _parent, ...rest } = meta;
  return rest;
}
