import { MESSAGE_ROLE } from "../../constants.js";
import { messageAvatar } from "../transcript/message_avatar.js";
import { howLink } from "./how_link.js";
import { welcomeLines } from "./welcome_lines.js";
import type { WelcomeWords } from "./welcome_words.js";

/** What the message reads beside its words: its mark, and its way to How this works. */
export interface WelcomeLabels {
  readonly mark: string;
  readonly how: string;
}

/**
 * The ready-made message: what the welcome says, drawn as the first answer of the conversation with
 * a mark that it is not one. The mark stands outside `slot="welcome"`, so a host's own words have it
 * too, and ahead of it, so that a screen reader says it first.
 */
export class WelcomeMessage {
  readonly element: HTMLElement = document.createElement("div");
  readonly #host: HTMLElement;
  readonly #bubble = document.createElement("div");
  readonly #mark = document.createElement("div");
  readonly #slot: HTMLSlotElement;
  readonly #how: HTMLButtonElement;

  constructor(host: HTMLElement, how: () => void) {
    this.#host = host;
    this.element.className = "answer welcome-row";
    this.element.setAttribute("part", "answer");
    // Restored, as what was not just said: no entrance animation.
    this.#bubble.className = "message message--assistant message--restored welcome-message";
    this.#mark.className = "welcome-mark";
    this.#mark.setAttribute("part", "welcome-mark");
    const slot = document.createElement("slot");
    slot.name = "welcome";
    this.#slot = slot;
    this.#how = howLink(how);
    this.#bubble.append(this.#mark, slot, this.#how);
  }

  /** Draw `words`. `newcomer` names the message's state in its part, and has the link. */
  draw(words: WelcomeWords, newcomer: boolean, { mark, how }: WelcomeLabels): void {
    this.#bubble.setAttribute(
      "part",
      newcomer
        ? "message message-assistant welcome-message welcome-newcomer"
        : "message message-assistant welcome-message",
    );
    this.#mark.textContent = mark;
    this.#how.textContent = how;
    this.#how.hidden = !newcomer;
    this.#slot.replaceChildren(...welcomeLines(words));
    const avatar = messageAvatar(this.#host, MESSAGE_ROLE.ASSISTANT);
    this.element.replaceChildren(...(avatar === null ? [] : [avatar]), this.#bubble);
  }
}
