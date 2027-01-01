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

  constructor() {
    const slot = document.createElement("slot");
    slot.name = "welcome";
    this.#slot = slot;
    this.element.className = "welcome";
    this.element.append(slot);
  }

  /** Draw `words`, each as text. `newcomer` names the card's state in its part. */
  draw(words: WelcomeWords, newcomer: boolean): void {
    // ::part() takes no attribute selector, so the state is a part name.
    this.element.setAttribute("part", newcomer ? "welcome welcome-newcomer" : "welcome");
    this.element.toggleAttribute(
      "data-hello-only",
      words.text === null && words.facts.length === 0,
    );
    const hello = line("div", "welcome-hello", words.hello);
    const text = words.text === null ? [] : [line("div", "welcome-text", words.text)];
    this.#slot.replaceChildren(hello, ...text, ...list(words.facts));
  }
}

function line(tag: string, name: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = name;
  el.setAttribute("part", name);
  el.textContent = text;
  return el;
}

function list(facts: readonly string[]): HTMLElement[] {
  if (facts.length === 0) {
    return [];
  }
  const el = line("ul", "welcome-facts", "");
  el.append(...facts.map((fact) => line("li", "welcome-fact", fact)));
  return [el];
}
