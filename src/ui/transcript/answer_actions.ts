import {
  FEEDBACK_EVENT,
  ICON_RETRY,
  MESSAGE_ACTION_EVENT,
  MESSAGE_ACTIONS,
} from "../../constants.js";
import type { AgUiMessageIds } from "../../core/agui_client.js";
import type { FeedbackDetail } from "../../core/events/feedback_detail.js";
import type { MessageActionDetail } from "../../core/events/message_action_detail.js";
import type { MessageAction } from "../../core/message_action.js";
import type { MessageActionsProvider } from "../../core/message_actions_provider.js";
import { commaTokens } from "../../core/utils.js";
import { copyPayload } from "../excerpts/copy_payload.js";
import type { UiStrings } from "../ui_strings.js";
import { hostActionButton } from "./host_action_button.js";
import { messageActionBar } from "./message_action_bar.js";
import { messageActionButton } from "./message_action_button.js";
import { attachMessageActions } from "./message_actions.js";
import { existingBar } from "./utils.js";

/** What a host action id may be: it becomes a class and a part name. */
const ACTION_ID = /^[A-Za-z0-9_-]+$/;

/** The built-in actions' modifiers, which a host id would collide with. */
const BUILT_IN_IDS: ReadonlySet<string> = new Set(["copy", "retry", "up", "down"]);

/** Ids whose part, message-action-<id>, would be the icon or label holder's part. */
const HOLDER_PART = /^(icon|label)(-|$)/;

/** What the answer actions need from the element that owns them. */
export interface AnswerActionsHost {
  /** The custom element: its `data-message-actions`, and where feedback is dispatched. */
  readonly element: HTMLElement;
  /** The message list, which scrolls. */
  readonly messages: () => HTMLElement;
  /** The resolved string table. */
  readonly strings: () => UiStrings;
  /** Retry the last turn, as the element's public `retryLastTurn` does. */
  readonly retry: () => void;
  /** Whether Retry has a turn to re-run, which a started action leaves it without. */
  readonly retryable: () => boolean;
  /** Whether a run is going, whose answers get their rows once it is over. */
  readonly running: () => boolean;
  /** The element's current conversation thread. */
  readonly threadId: () => string;
  /** Follow the transcript's foot, as every site that adds to it does. */
  readonly follow: () => void;
  /** The element's `messageActions`, read per answer so a hook set late applies from the next. */
  readonly messageActions: () => MessageActionsProvider | null;
}

/** A finished bubble that is not an answer, and so carries no rating. */
interface Unrateable {
  readonly rateable: false;
  /** `false` where Retry would throw away what the run it re-asks already did: this row goes without. */
  readonly retryable?: false;
}

/** A finished bubble whose row waits for its run to be over. */
interface HeldRow {
  readonly bubble: HTMLDivElement;
  readonly message: AgUiMessageIds | Unrateable;
  /** The thread the bubble was drawn in, which is the one it is stored under. */
  readonly threadId: string;
  /** `false` once Retry was withdrawn from the answers so far. */
  retry: boolean;
}

/**
 * The action row under a finished answer -- copy, retry, feedback -- and the
 * one row currently holding Retry.
 *
 * A row says that the answer above it is the agent's last word, so the answers
 * of a run get theirs together, once it is over: until then a sentence between
 * two tool calls would offer a Retry that does nothing.
 *
 * Owned one-to-one by an `<ag-ui-chat>`, and holding no state outside the
 * instance.
 */
export class AnswerActions {
  readonly #host: AnswerActionsHost;
  /**
   * The one action row currently carrying Retry, if any.
   *
   * Retry belongs to the **last** turn only: re-running an older one is
   * branching, and a page-driving agent's past turns clicked buttons that a
   * re-run does not undo. One owner keeps exactly one offer on screen.
   */
  #retryOwner: HTMLElement | null = null;
  /** The rows of the running turn, oldest first. */
  #held: HeldRow[] = [];
  /** The rows drawn since the last turn began, for a run found to go on with it after all. */
  #turn: HeldRow[] = [];
  /** Whether what is being drawn again belongs to a turn that a run is about to go on with. */
  #goesOn = false;

  constructor(host: AnswerActionsHost) {
    this.#host = host;
  }

  /** Forget the row holding Retry, and those not drawn yet, with the transcript they were in. */
  forget(): void {
    this.#retryOwner = null;
    this.#held = [];
    this.#turn = [];
    this.#goesOn = false;
  }

  /** A run goes on with the turn about to be drawn again: until {@link forget}, hold rows as if it were going. */
  hold(): void {
    this.#goesOn = true;
  }

  /** The turn drawn so far is an earlier one: whatever goes on below it, its rows are due. */
  endTurn(): void {
    this.#drawHeld((held) => this.#draw(held));
    this.#turn = [];
  }

  /** A run goes on with the turn drawn last: take its rows off again, and hold them until it is over. */
  takeBack(): void {
    for (const { bubble } of this.#turn) {
      const bar = existingBar(bubble);
      if (bar === this.#retryOwner) {
        this.#retryOwner = null;
      }
      bar?.remove();
    }
    this.#held.push(...this.#turn.splice(0));
  }

  /**
   * The run is over, however it ended: draw the rows it held, in order, so the
   * last answer ends with Retry. A row that lands above what the reader sees
   * takes the scroll with it, since the list does no anchoring of its own.
   */
  release(): void {
    this.#drawHeld((held) => {
      const { bubble } = held;
      const list = this.#host.messages();
      const above = bubble.getBoundingClientRect().bottom <= list.getBoundingClientRect().top;
      const { scrollHeight, scrollTop } = list;
      this.#draw(held);
      if (above) {
        list.scrollTop = scrollTop + list.scrollHeight - scrollHeight;
      }
    });
  }

  /** One at a time off the list, which a host's hook that starts a new chat empties. */
  #drawHeld(draw: (held: HeldRow) => void): void {
    for (let held = this.#held.shift(); held !== undefined; held = this.#held.shift()) {
      draw(held);
    }
  }

  /**
   * Give a finished assistant bubble its action row, now or once the run that
   * is going is over.
   *
   * `message` names the answer, which is what a rating is filed under; a bubble
   * that is not an answer says so instead, and has no id to give.
   */
  attach(bubble: HTMLDivElement, message: AgUiMessageIds | Unrateable): void {
    const held = { bubble, message, threadId: this.#host.threadId(), retry: true };
    if (this.#goesOn || this.#host.running()) {
      this.#held.push(held);
    } else {
      this.#draw(held);
    }
  }

  /**
   * Draw a finished bubble's action row, and hand it Retry.
   *
   * Every finished bubble gets copy and feedback -- both are safe on a message
   * of any age. Retry moves to the newest, because it is the only one where
   * re-running answers the same question rather than rewriting history.
   *
   * `data-message-actions` subtracts from that. The row is built only when
   * something survives to go in it: an empty row still takes its margin, still
   * answers to the `message-actions` part, and still reads to a screen reader
   * as a group of actions with none in it.
   */
  #draw(held: HeldRow): void {
    const { bubble, message, threadId, retry } = held;
    this.#turn.push(held);
    const enabled = this.#enabled();
    const copyable = enabled.has(MESSAGE_ACTIONS.COPY);
    // A failed run is copyable -- error text is what people paste into a bug
    // report -- but not rateable: a rating is a statement about an *answer*,
    // and mixing "the connection dropped" into that signal makes the host's
    // feedback data say less than it did before.
    const answer = "messageId" in message ? message : null;
    const rateable = answer !== null && enabled.has(MESSAGE_ACTIONS.FEEDBACK);
    if (copyable || rateable) {
      attachMessageActions(bubble, {
        strings: this.#host.strings(),
        // Read at click time, not captured: a bubble rendered from markdown
        // holds its text in the DOM, and that is what the user sees and means
        // to copy. Serialised rather than read off `textContent`, which welds
        // a table into one run of digits and picks up the code blocks' own
        // copy buttons on the way past.
        ...(copyable
          ? {
              text: () => copyPayload(bubble).text,
              html: () => copyPayload(bubble).html,
            }
          : {}),
        ...(rateable
          ? {
              onFeedback: (rating: "up" | "down", withdrawn: boolean) => {
                this.#host.element.dispatchEvent(
                  new CustomEvent<FeedbackDetail>(FEEDBACK_EVENT, {
                    detail: {
                      content: copyPayload(bubble).text,
                      rating,
                      withdrawn,
                      messageId: answer.messageId,
                      threadId,
                      // Omitted rather than undefined: a restored message has
                      // no run, and a key holding nothing reads as one that
                      // was looked up and came back empty.
                      ...(answer.runId === undefined ? {} : { runId: answer.runId }),
                    },
                    bubbles: true,
                    composed: true,
                  }),
                );
              },
            }
          : {}),
      });
    }
    if (answer !== null) {
      this.#attachHostActions(bubble, answer.messageId, threadId);
    }
    const retryable = retry && !("retryable" in message) && this.#host.retryable();
    if (retryable && enabled.has(MESSAGE_ACTIONS.RETRY)) {
      this.#moveRetryTo(bubble);
    }
    // The row is insertion too: without this a pinned transcript rests one row short of its foot.
    this.#host.follow();
  }

  /**
   * Append the host's own buttons for this answer, after the built-in ones.
   *
   * Independent of `data-message-actions`, which selects among the built-in
   * actions: setting the hook is the host's opt-in. Only an answer with an id
   * is asked, since the event names the message it was pressed on.
   */
  #attachHostActions(bubble: HTMLDivElement, messageId: string, threadId: string): void {
    const provider = this.#host.messageActions();
    if (provider === null) {
      return;
    }
    let actions: unknown;
    try {
      actions = provider({ id: messageId, content: copyPayload(bubble).text });
    } catch (error) {
      console.warn("<ag-ui-chat>: messageActions failed", error);
      return;
    }
    if (!Array.isArray(actions)) {
      return;
    }
    const seen = new Set<string>();
    const buttons: HTMLButtonElement[] = [];
    for (const action of actions as readonly unknown[]) {
      if (!isUsable(action, seen)) {
        console.warn("<ag-ui-chat>: message action dropped", action);
        continue;
      }
      seen.add(action.id);
      const button = hostActionButton(action);
      button.addEventListener("click", () => {
        this.#host.element.dispatchEvent(
          new CustomEvent<MessageActionDetail>(MESSAGE_ACTION_EVENT, {
            detail: {
              id: action.id,
              messageId,
              threadId,
              // Read at click time, as Copy does: the DOM holds what the user sees.
              content: copyPayload(bubble).text,
            },
            bubbles: true,
            composed: true,
          }),
        );
      });
      buttons.push(button);
    }
    // Built only when something survives, for the reason an empty built-in row is not.
    if (buttons.length > 0) {
      messageActionBar(bubble, this.#host.strings()).append(...buttons);
    }
  }

  /** Take Retry off whichever row holds it, and from the answers whose rows are still held. */
  withdrawRetry(): void {
    for (const held of this.#held) {
      held.retry = false;
    }
    this.#takeRetry();
  }

  /** Take Retry off the row holding it, and that row too where it held nothing else. */
  #takeRetry(): void {
    const owner = this.#retryOwner;
    owner?.querySelector(".message-action--retry")?.remove();
    if (owner?.childElementCount === 0) {
      owner.remove();
    }
    this.#retryOwner = null;
  }

  /** Move the Retry button under `bubble`, taking it off whoever held it. */
  #moveRetryTo(bubble: HTMLElement): void {
    // First: the row it leaves may be this bubble's, and go with it.
    this.#takeRetry();
    const bar = messageActionBar(bubble, this.#host.strings());
    const retry = messageActionButton("retry", this.#host.strings().retryMessage, ICON_RETRY);
    retry.addEventListener("click", () => {
      this.#host.retry();
    });
    // First in the row: it is the action a reader reaches for when the answer
    // was wrong, which is when they are least inclined to hunt for a control.
    bar.prepend(retry);
    this.#retryOwner = bar;
  }

  /**
   * Which message actions a finished bubble offers, from
   * `data-message-actions`.
   *
   * **Absent means copy and retry, not all three.** Those two work with nothing
   * wired: copy reads the DOM, retry drives this element. The rating pair does
   * not -- it fires `ag-ui-feedback` and stores nothing by design, because a
   * rating belongs to whatever the host already uses for product signal. With no
   * listener the buttons still latch `aria-pressed`, so a reader is told their
   * rating was taken and a screen reader announces it, while nothing recorded
   * anything. This README has always said two buttons that lead nowhere are
   * worse than none; shipping them by default was that sentence being false.
   *
   * A host with a listener asks for them: `data-message-actions="copy,retry,feedback"`.
   * A value names the survivors, which makes `data-message-actions="false"` --
   * the spelling its sibling `data-quote-selection` uses -- an empty set by
   * falling out of the same rule rather than by a case of its own.
   */
  #enabled(): ReadonlySet<string> {
    const attr = this.#host.element.getAttribute("data-message-actions");
    if (attr === null) {
      return new Set([MESSAGE_ACTIONS.COPY, MESSAGE_ACTIONS.RETRY]);
    }
    return new Set(commaTokens(attr));
  }
}

/** Whether `action` is a well-formed host action whose id is free in this row. */
function isUsable(action: unknown, seen: ReadonlySet<string>): action is MessageAction {
  if (typeof action !== "object" || action === null) {
    return false;
  }
  const { id, label, icon } = action as Record<string, unknown>;
  return (
    typeof id === "string" &&
    ACTION_ID.test(id) &&
    !BUILT_IN_IDS.has(id) &&
    !HOLDER_PART.test(id) &&
    !seen.has(id) &&
    typeof label === "string" &&
    label.trim() !== "" &&
    (icon === undefined || typeof icon === "string")
  );
}
