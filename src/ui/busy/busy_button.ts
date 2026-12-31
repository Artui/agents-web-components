import { spinner } from "./spinner.js";

/**
 * Makes `button` one that can be busy, whichever module draws it. While {@link busy} is true a press
 * does nothing, the spinner stands before the label at the same width, and the focus stays: the
 * button is `aria-disabled`, since a `disabled` one drops it. The label is the owner's, and a new one
 * is set before `busy`, as it would take the spinner away. The styles expect the inline padding of
 * `BUTTON_BOX`: a button with another sets its own for `.busy-button`.
 */
export class BusyButton {
  readonly #button: HTMLButtonElement;
  readonly #spinner = spinner();
  #busy = false;

  constructor(button: HTMLButtonElement) {
    this.#button = button;
    // Captured, so it runs ahead of the owner's own listeners; Enter in a form's field comes here too.
    button.addEventListener(
      "click",
      (event) => {
        if (this.#busy) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },
      { capture: true },
    );
  }

  get busy(): boolean {
    return this.#busy;
  }

  set busy(busy: boolean) {
    this.#busy = busy;
    this.#button.setAttribute("aria-busy", String(busy));
    this.#button.setAttribute("aria-disabled", String(busy));
    this.#button.classList.toggle("busy-button", busy);
    if (busy) {
      this.#button.prepend(this.#spinner);
    } else {
      this.#spinner.remove();
    }
  }
}
