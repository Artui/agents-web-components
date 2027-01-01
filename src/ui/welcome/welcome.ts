import type { ClientConversationStore } from "../../core/conversation_store.js";
import type { WelcomeDetail } from "../../core/events/welcome_detail.js";
import { inTime } from "../../core/utils.js";
import type { UiStrings } from "../ui_strings.js";
import { isNewcomer } from "./is_newcomer.js";
import { saidNewcomer } from "./said_newcomer.js";
import { WelcomeCard } from "./welcome_card.js";
import { type WelcomeForm, welcomeForm } from "./welcome_form.js";
import { welcomeWords } from "./welcome_words.js";

/** The longest the empty conversation waits for what the welcome depends on. */
const WAIT_MS = 500;

/** What the welcome asks of the chat it is drawn in. */
export interface WelcomeHost {
  readonly element: HTMLElement;
  /** The empty state, kept out of sight while the welcome is being decided. */
  readonly emptyWrap: () => HTMLElement;
  readonly strings: () => UiStrings;
  /** Whether an empty conversation is on view, with no load or send under way in it. */
  readonly ready: () => boolean;
  readonly threadId: () => string;
  /** Aborted when the chat leaves the page, as it does to apply a capabilities document. */
  readonly connection: () => AbortSignal;
  readonly store: () => ClientConversationStore;
  /** Resolves whether the chat cannot tell if the server keeps the conversations. */
  readonly threadsUnread: () => Promise<boolean>;
  /** The server's description of the agent, or `null`. */
  readonly description: () => Promise<string | null>;
  /** Whether the chat names the page beside the composer. */
  readonly hasPlace: () => boolean;
  /** Whether the chat asks for an OK in cards of its own, not in what the host gave it instead. */
  readonly hasApprovalCards: () => boolean;
  /** Put {@link Welcome.nodes} in the empty state again. */
  readonly redraw: () => void;
  readonly shown: (detail: WelcomeDetail) => void;
}

/** What one empty conversation's welcome goes by. Kept as it was first shown. */
interface Decision {
  readonly thread: string;
  readonly form: WelcomeForm;
  readonly newcomer: boolean;
  readonly description: string | null;
  readonly place: boolean;
  readonly approvals: boolean;
}

/** A decision being made, by `until` on the page's clock whatever is asked again meanwhile. */
interface Pending {
  readonly thread: string;
  readonly signal: AbortSignal;
  readonly until: number;
  /** What was left of the wait when `signal` aborted: time out of the page does not use it up. */
  left: number;
}

/**
 * The welcome in the empty conversation, which `data-welcome` turns on.
 *
 * What it says depends on who is new, and that on a list a server may be slow to give. So the empty
 * state stays out of sight until it is known, or the wait is over, and what is then drawn stays:
 * only the host changes it, by writing an attribute. Nothing is asked before the conversation is on
 * view, so a collapsed chat asks as it opens.
 */
export class Welcome {
  readonly #host: WelcomeHost;
  readonly #card = new WelcomeCard();
  #decision: Decision | null = null;
  #pending: Pending | null = null;
  #told: Decision | null = null;
  #drawn = false;
  #waiting = false;
  #scheduled = false;
  #stale = false;

  constructor(host: WelcomeHost) {
    this.#host = host;
  }

  /** What was shown in the conversation on screen, or `null` before that and without a welcome. */
  get shown(): WelcomeDetail | null {
    return this.#decision === null ? null : detailOf(this.#decision);
  }

  /** Whether an empty conversation has a welcome, drawn already or not. */
  get on(): boolean {
    return this.#form() !== null;
  }

  /** What the empty state holds of it, ahead of the starters. */
  get nodes(): readonly HTMLElement[] {
    return this.#drawn ? [this.#card.element] : [];
  }

  /**
   * Something the welcome goes by may have changed: the conversation, whether it is empty or on
   * view, and with `words` what it says. Looked at once the task is over, so that a conversation
   * which is cleared and drawn again in one task is never taken for an empty one.
   */
  sync(words = false): void {
    this.#stale ||= words;
    if (this.#scheduled || (this.#form() === null && this.#decision === null && !this.#waiting)) {
      return;
    }
    this.#scheduled = true;
    queueMicrotask(() => {
      this.#scheduled = false;
      this.#settle();
    });
  }

  /** Decide again, for a chat that reads everything again with other credentials. */
  forget(): void {
    this.#decision = null;
    this.#pending = null;
    this.sync();
  }

  /** {@link forget}, and what was told with it, for a chat that is another person's now. */
  handOver(): void {
    this.#told = null;
    this.forget();
  }

  /** The form to draw, or `null` with none named and where the host fills the empty state itself. */
  #form(): WelcomeForm | null {
    const { element } = this.#host;
    return fills(element, "empty") ? null : welcomeForm(element.getAttribute("data-welcome"));
  }

  #settle(): void {
    const form = this.#form();
    const thread = this.#host.threadId();
    if (form === null) {
      this.#decision = null;
      this.#pending = null;
      this.#told = null;
    } else if (this.#decision?.thread !== thread) {
      this.#decision = null;
      if (this.#host.ready()) {
        this.#decide(form, thread);
      }
    }
    this.#draw();
    this.#waiting = form !== null && !this.#drawn;
    this.#host.emptyWrap().toggleAttribute("data-waiting", this.#waiting);
    this.#tell();
  }

  /** Start deciding, unless that is under way. A chat put back in the page asks again, in what was left. */
  #decide(form: WelcomeForm, thread: string): void {
    const before = this.#pending?.thread === thread ? this.#pending : null;
    if (before?.signal.aborted === false) {
      return;
    }
    const left = before?.left ?? WAIT_MS;
    const signal = this.#host.connection();
    const pending = { thread, signal, until: performance.now() + left, left };
    signal.addEventListener("abort", () => {
      pending.left = pending.until - performance.now();
    });
    this.#pending = pending;
    void this.#ask(form, pending);
  }

  async #ask(form: WelcomeForm, pending: Pending): Promise<void> {
    const { element } = this.#host;
    const { thread, signal } = pending;
    const left = Math.max(0, pending.until - performance.now());
    const said = saidNewcomer(element);
    const [listed, description] = await Promise.all([
      said ?? inTime(signal, () => this.#listed(pending), false, left),
      element.getAttribute("data-welcome-text")?.trim()
        ? null
        : inTime(signal, () => this.#host.description(), null, left),
    ]);
    if (this.#pending !== pending || signal.aborted) {
      return;
    }
    this.#pending = null;
    if (this.#host.ready()) {
      const newcomer = saidNewcomer(element) ?? listed;
      const place = this.#host.hasPlace();
      const approvals = this.#host.hasApprovalCards();
      this.#decision = { thread, form, newcomer, description, place, approvals };
      this.#stale = true;
      this.#settle();
    }
  }

  /** Whether the list says that the person is new, asked of the store the chat has by then. */
  async #listed(pending: Pending): Promise<boolean> {
    // A document that names the list puts the chat in the page anew, which asks for itself.
    if ((await this.#host.threadsUnread()) || pending.signal.aborted) {
      return false;
    }
    const store = this.#host.store();
    const newcomer = await isNewcomer(store, pending.thread);
    return store === this.#host.store() ? newcomer : this.#listed(pending);
  }

  #draw(): void {
    const { element, strings, redraw } = this.#host;
    const decision = this.#decision;
    // Not in a conversation with messages or out of view: it says what the person was told.
    if (decision !== null && this.#stale && this.#host.ready()) {
      const newcomer = saidNewcomer(element) ?? decision.newcomer;
      this.#decision = { ...decision, newcomer };
      this.#card.draw(welcomeWords(element, strings(), this.#decision), newcomer);
      this.#stale = false;
    }
    this.#card.element.toggleAttribute("data-filled", fills(element, "welcome"));
    if ((decision !== null) !== this.#drawn) {
      this.#drawn = decision !== null;
      redraw();
    }
  }

  /** Say what is shown, once for a conversation unless the host then says otherwise of the person. */
  #tell(): void {
    const decision = this.#decision;
    const told = this.#told;
    if (
      decision !== null &&
      (told?.thread !== decision.thread || told.newcomer !== decision.newcomer)
    ) {
      this.#told = decision;
      this.#host.shown(detailOf(decision));
    }
  }
}

function detailOf({ form, newcomer }: Decision): WelcomeDetail {
  return { form, newcomer };
}

/** Whether the host put a child of `element` in the slot `name`. */
function fills(element: HTMLElement, name: string): boolean {
  return [...element.children].some((child) => child.slot === name);
}
