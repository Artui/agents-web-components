import { howLink } from "./how_link.js";
import { welcomeLines } from "./welcome_lines.js";
import type { WelcomeWords } from "./welcome_words.js";

/**
 * The start card: what the welcome says, as the fallback content of `slot="welcome"`, so that a
 * host replaces the words and keeps the card.
 *
 * Neither a heading nor a landmark, since it sits in somebody else's page, which owns its outline.
 */
export class WelcomeCard {
  readonly element: HTMLElement = document.createElement("div");
  readonly #slot: HTMLSlotElement;
  readonly #how: HTMLButtonElement;

  constructor(how: () => void) {
    const slot = document.createElement("slot");
    slot.name = "welcome";
    this.#slot = slot;
    this.element.className = "welcome";
    this.#how = howLink(how);
    this.element.append(slot, this.#how);
  }

  /** Draw `words`, each as text, over the link `how`. `newcomer` names the card's state in its part. */
  draw(words: WelcomeWords, newcomer: boolean, how: string): void {
    // ::part() takes no attribute selector, so the state is a part name.
    this.element.setAttribute("part", newcomer ? "welcome welcome-newcomer" : "welcome");
    this.element.toggleAttribute(
      "data-hello-only",
      words.text === null && words.facts.length === 0,
    );
    this.#how.textContent = how;
    this.#slot.replaceChildren(...welcomeLines(words));
  }
}
