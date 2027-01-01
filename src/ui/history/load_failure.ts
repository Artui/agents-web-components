import { BusyButton } from "../busy/busy_button.js";
import { textButton } from "../shell/text_button.js";

/** The line that says a conversation or a list could not be loaded, with the button that asks again. */
export class LoadFailure {
  readonly element: HTMLDivElement = document.createElement("div");
  readonly text: string;
  readonly #retry: HTMLButtonElement;
  readonly #busy: BusyButton;

  /** `again` loads it once more, and never rejects. */
  constructor(text: string, label: string, again: () => Promise<void>) {
    this.text = text;
    const words = document.createElement("span");
    words.className = "load-failure-text";
    words.setAttribute("part", "load-failure-text");
    words.textContent = text;
    this.#retry = textButton("load-failure-retry", "load-failure-retry", label);
    this.#busy = new BusyButton(this.#retry);
    this.#retry.addEventListener("click", () => {
      this.#busy.busy = true;
      void again().then(() => {
        this.#busy.busy = false;
      });
    });
    this.element.className = "load-failure";
    this.element.setAttribute("part", "load-failure");
    this.element.append(words, this.#retry);
  }

  /** Whether a press of the button is still to be answered. */
  get busy(): boolean {
    return this.#busy.busy;
  }

  /** Put focus on the button. */
  focus(): void {
    this.#retry.focus();
  }

  /** Whether a keyboard's focus is on the button, which it loses when this goes. */
  get focused(): boolean {
    return this.#retry.matches(":focus-visible");
  }
}
