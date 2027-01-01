import { showLate } from "../ui/busy/show_late.js";
import { spinner } from "../ui/busy/spinner.js";

/** How a line says its text: as it is, after the spinner, or so once a load has taken a moment. */
type Manner = "plain" | "busy" | "late";

/**
 * What one status line says. It is written only when that changes, since a live region reads out
 * every write. While a late text is waited for the line has the class `waiting`, by which the
 * styles keep its room, and it is empty until the text comes.
 */
export class StatusLine {
  readonly #line: HTMLElement;
  #text = "";
  #manner: Manner = "plain";
  #drop: (() => void) | null = null;

  constructor(line: HTMLElement) {
    this.#line = line;
  }

  say(text: string, manner: Manner = "plain"): void {
    // No spinner turns beside nothing, where a host emptied the text.
    const as = text === "" ? "plain" : manner;
    if (text === this.#text && as === this.#manner) {
      return;
    }
    this.#text = text;
    this.#manner = as;
    this.#drop?.();
    this.#drop = null;
    this.#line.classList.toggle("waiting", as === "late");
    if (as === "late") {
      this.#line.replaceChildren();
      this.#drop = showLate(this.#line, text);
    } else {
      this.#line.textContent = text;
      if (as === "busy") {
        this.#line.prepend(spinner());
      }
    }
  }
}
