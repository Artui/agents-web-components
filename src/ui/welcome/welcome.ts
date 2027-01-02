import type { Context } from "@ag-ui/core";
import { WELCOME_CONTEXT } from "../../constants.js";
import type { ClientConversationStore } from "../../core/conversation_store.js";
import type { WelcomeDetail } from "../../core/events/welcome_detail.js";
import { inTime } from "../../core/utils.js";
import type { UiStrings } from "../ui_strings.js";
import { isNewcomer } from "./is_newcomer.js";
import { isOwnThread } from "./is_own_thread.js";
import { listOnce } from "./list_once.js";
import { saidNewcomer } from "./said_newcomer.js";
import { WelcomeCard } from "./welcome_card.js";
import { welcomeFacts } from "./welcome_facts.js";
import { type WelcomeForm, welcomeForm } from "./welcome_form.js";
import { WelcomeMessage } from "./welcome_message.js";
import { welcomeTold } from "./welcome_told.js";
import { type WelcomeWords, welcomeWords } from "./welcome_words.js";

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
  /** Whether the chat is in the page and open, whatever its conversation is doing. */
  readonly open: () => boolean;
  /** Whether a conversation is on view, as {@link ready} asks, with messages or without. */
  readonly onView: () => boolean;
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
  /** Put `row` ahead of the conversation, or nothing for `null`, and `draw` it where it stands. */
  readonly lead: (row: HTMLElement | null, draw: () => void) => void;
  readonly shown: (detail: WelcomeDetail) => void;
  /** The link to How this works was pressed. */
  readonly how: () => void;
}

/** What the conversation list says of the person, and of the conversation on screen. */
interface Listed {
  readonly newcomer: boolean;
  /** Whether the person started it, and not a routine or another conversation. */
  readonly own: boolean;
}

/** What is taken where the list cannot be had in time. */
const UNLISTED: Listed = { newcomer: false, own: true };

/** What one conversation's welcome goes by. Kept as it was first shown. */
interface Decision extends Listed {
  readonly thread: string;
  readonly form: WelcomeForm;
  /** Whether the conversation was empty, so that this is the first the person sees of it there. */
  readonly first: boolean;
  readonly description: string | null;
  readonly place: boolean;
  readonly approvals: boolean;
}

/** What the list is asked for: a conversation, in one stay of the chat in the page. */
interface Asked {
  readonly thread: string;
  readonly signal: AbortSignal;
}

/** A decision being made, by `until` on the page's clock whatever is asked again meanwhile. */
interface Pending extends Asked {
  readonly form: WelcomeForm;
  readonly first: boolean;
  readonly until: number;
  /** What was left of the wait when `signal` aborted: time out of the page does not use it up. */
  left: number;
  /** Stop listening to `signal`, which lasts as long as the chat is in the page. */
  readonly release: () => void;
}

/**
 * The welcome that `data-welcome` turns on: a card in the empty conversation, or a message ahead of
 * every conversation the person started.
 *
 * What it says depends on who is new, and that on a list a server may be slow to give. So the empty
 * state stays out of sight until it is known, or the wait is over, and what is then drawn stays:
 * only the host changes it, by writing an attribute. Nothing is asked before the conversation is on
 * view, so a collapsed chat asks as it opens.
 */
export class Welcome {
  readonly #host: WelcomeHost;
  readonly #card: WelcomeCard;
  readonly #message: WelcomeMessage;
  /** What the message on view says, or `null` with none on view. */
  #words: WelcomeWords | null = null;
  #decision: Decision | null = null;
  #pending: Pending | null = null;
  /** The list, asked for while a saved conversation still loads. */
  #ahead: (Asked & { readonly listed: Promise<Listed> }) | null = null;
  #told: Decision | null = null;
  #drawn: WelcomeForm | null = null;
  #waiting = false;
  #scheduled = false;
  #stale = false;
  /** Whether to decide again, with the message left on view until then. */
  #again = false;

  constructor(host: WelcomeHost) {
    this.#host = host;
    this.#card = new WelcomeCard(host.how);
    this.#message = new WelcomeMessage(host.element, host.how);
  }

  /** What is shown in the conversation on screen, or `null` before that and without a welcome. */
  get shown(): WelcomeDetail | null {
    return this.#decision === null || this.#drawn === null ? null : detailOf(this.#decision);
  }

  /** Whether an empty conversation has a welcome, drawn already or not. */
  get on(): boolean {
    return this.#form() !== null;
  }

  /** What the empty state holds of it, ahead of the starters. */
  get nodes(): readonly HTMLElement[] {
    return this.#drawn === "card" ? [this.#card.element] : [];
  }

  /** What a new person is told of the chat as it is now; with `needed`, never nothing. */
  facts(needed: boolean): readonly string[] {
    const { element, strings, hasPlace, hasApprovalCards } = this.#host;
    const controls = { place: hasPlace(), approvals: hasApprovalCards() };
    return welcomeFacts(element, strings(), controls, needed);
  }

  /**
   * What a run is told of it: the words of the message on view, which a person may answer. Read off
   * what is drawn, so none before that; and none of the card, which goes with the first message.
   */
  context(): Context[] {
    if (this.#words === null) {
      return [];
    }
    const value = welcomeTold(this.#host.element, this.#words);
    return value === "" ? [] : [{ description: WELCOME_CONTEXT, value }];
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
    this.#again = this.#decision?.form === "message";
    if (!this.#again) {
      this.#decision = null;
    }
    this.#drop();
    this.#ahead = null;
    this.sync();
  }

  /** {@link forget}, and what was told with it, for a chat that is another person's now. */
  handOver(): void {
    this.#told = null;
    this.#decision = null;
    this.forget();
  }

  /** The conversation goes on as `thread`, and a message on view with it. */
  goOn(thread: string): void {
    if (this.#decision?.form === "message") {
      this.#decision = { ...this.#decision, thread };
      this.#told &&= { ...this.#told, thread };
    }
  }

  /** The form to draw, or `null` with none named, and for a card where the host fills its place. */
  #form(): WelcomeForm | null {
    const { element } = this.#host;
    const form = welcomeForm(element.getAttribute("data-welcome"));
    return form === "card" && fills(element, "empty") ? null : form;
  }

  #settle(): void {
    const form = this.#form();
    const thread = this.#host.threadId();
    if (form === null) {
      this.#decision = null;
      this.#drop();
      this.#told = null;
    } else {
      if (this.#decision?.thread !== thread || this.#decision.form !== form) {
        this.#decision = null;
      }
      if (this.#decision === null || this.#again) {
        this.#decideIn(form, thread);
      }
    }
    this.#draw();
    this.#waiting =
      form !== null && (this.#decision === null || (this.#decision.own && this.#drawn === null));
    this.#host.emptyWrap().toggleAttribute("data-waiting", this.#waiting);
    this.#tell();
  }

  /** Whether there is a conversation on view that `form` is for. */
  #ready(form: WelcomeForm): boolean {
    return form === "card" ? this.#host.ready() : this.#host.onView();
  }

  /**
   * Start deciding once the conversation is there. The list is asked for beside a conversation that
   * loads, so that a message ahead of it is mostly drawn with it rather than after.
   */
  #decideIn(form: WelcomeForm, thread: string): void {
    if (this.#ready(form)) {
      this.#decide(form, thread);
    } else if (form === "message" && this.#host.open()) {
      const signal = this.#host.connection();
      if (this.#ahead?.thread !== thread || this.#ahead.signal !== signal) {
        this.#ahead = { thread, signal, listed: this.#listed({ thread, signal }) };
      }
    }
  }

  /** Start deciding, unless that is under way. A chat put back in the page asks again, in what was left. */
  #decide(form: WelcomeForm, thread: string): void {
    const pended = this.#pending;
    const before = pended?.thread === thread && pended.form === form ? pended : null;
    if (before?.signal.aborted === false) {
      return;
    }
    this.#drop();
    const left = before?.left ?? WAIT_MS;
    const signal = this.#host.connection();
    const stopClock = (): void => {
      pending.left = pending.until - performance.now();
    };
    const pending: Pending = {
      thread,
      form,
      signal,
      first: this.#decision?.first ?? this.#host.ready(),
      until: performance.now() + left,
      left,
      release: () => signal.removeEventListener("abort", stopClock),
    };
    signal.addEventListener("abort", stopClock);
    this.#pending = pending;
    void this.#ask(pending);
  }

  /** Let go of the decision being made, if any. */
  #drop(): void {
    this.#pending?.release();
    this.#pending = null;
  }

  async #ask(pending: Pending): Promise<void> {
    const { element } = this.#host;
    const { thread, form, signal, first } = pending;
    const left = Math.max(0, pending.until - performance.now());
    const [listed, description] = await Promise.all([
      this.#known(pending) ?? inTime(signal, () => this.#asked(pending), UNLISTED, left),
      element.getAttribute("data-welcome-text")?.trim()
        ? null
        : inTime(signal, () => this.#host.description(), null, left),
    ]);
    if (this.#pending !== pending || signal.aborted) {
      return;
    }
    this.#drop();
    this.#again = false;
    // A card is for a conversation that is still empty. A message waits for a send to have gone.
    if (form === "message" || this.#host.ready()) {
      const newcomer = saidNewcomer(element) ?? listed.newcomer;
      const own = form === "card" || listed.own;
      const place = this.#host.hasPlace();
      const approvals = this.#host.hasApprovalCards();
      this.#decision = { thread, form, first, newcomer, own, description, place, approvals };
      this.#stale = true;
      this.#settle();
    }
  }

  /** What needs no list: who is new where the host says so, in a conversation begun here. */
  #known({ form, thread }: Pending): Listed | null {
    const said = saidNewcomer(this.#host.element);
    const begun = form === "card" || this.#host.store().isUnsent?.(thread) === true;
    return said !== null && begun ? { newcomer: said, own: true } : null;
  }

  /** What the list says, as asked for while the conversation loaded, else asked for now. */
  #asked(asked: Asked): Promise<Listed> {
    const ahead = this.#ahead;
    this.#ahead = null;
    return ahead?.thread === asked.thread && ahead.signal === asked.signal
      ? ahead.listed
      : this.#listed(asked);
  }

  /** What the list says, asked of the store the chat has by then. */
  async #listed(asked: Asked): Promise<Listed> {
    // A document that names the list puts the chat in the page anew, which asks for itself.
    if ((await this.#host.threadsUnread()) || asked.signal.aborted) {
      return UNLISTED;
    }
    const store = this.#host.store();
    const listing = listOnce(store);
    const newcomer = await isNewcomer(listing, asked.thread);
    const own = await isOwnThread(listing, asked.thread);
    return store === this.#host.store() ? { newcomer, own } : this.#listed(asked);
  }

  #draw(): void {
    const { element, strings, redraw, lead } = this.#host;
    const was = this.#drawn;
    let drawMessage: (() => void) | null = null;
    if (this.#decision?.own !== true) {
      this.#drawn = null;
    } else if (this.#stale && this.#ready(this.#decision.form)) {
      // Not while it is out of view: it says what the person was told.
      const newcomer = saidNewcomer(element) ?? this.#decision.newcomer;
      this.#decision = { ...this.#decision, newcomer };
      const words = welcomeWords(element, strings(), this.#decision);
      if (this.#decision.form === "card") {
        this.#card.draw(words, newcomer, strings().howItWorks);
      } else {
        this.#words = words;
        const labels = { mark: strings().welcomeMark, how: strings().howItWorks };
        drawMessage = () => this.#message.draw(words, newcomer, labels);
      }
      this.#stale = false;
      this.#drawn = this.#decision.form;
    }
    if (this.#drawn !== "message") {
      this.#words = null;
    }
    this.#card.element.toggleAttribute("data-filled", fills(element, "welcome"));
    if ((was === "card") !== (this.#drawn === "card")) {
      redraw();
    }
    if (drawMessage !== null || (was === "message" && this.#drawn !== "message")) {
      lead(drawMessage === null ? null : this.#message.element, drawMessage ?? (() => {}));
    }
  }

  /** Say what is shown, once for a conversation unless the host then says otherwise of the person. */
  #tell(): void {
    const decision = this.#decision;
    const told = this.#told;
    if (decision === null || this.#drawn === null) {
      return;
    }
    const again = told?.thread === decision.thread && told.form === decision.form;
    if (again ? told.newcomer !== decision.newcomer : decision.first) {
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
