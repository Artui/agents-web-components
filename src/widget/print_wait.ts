import { BusyButton } from "../ui/busy/busy_button.js";
import { StatusLine } from "../ui/busy/status_line.js";
import { part } from "./utils.js";

/**
 * A print button, and the line that says a print waits for what it is to show. The button is busy
 * at once; the line comes late, since most waits are over before it could be read.
 */
export class PrintWait {
  /** The line, for the element to place. */
  readonly line: HTMLElement;
  readonly #button: HTMLButtonElement;
  readonly #busy: BusyButton;
  readonly #status: StatusLine;
  #text = "";

  /** `name` is the part of the line. */
  constructor(button: HTMLButtonElement, name: string) {
    this.#button = button;
    this.#busy = new BusyButton(button);
    this.line = part("p", name);
    this.line.classList.add("question-status", "print-wait");
    this.line.setAttribute("role", "status");
    this.#status = new StatusLine(this.line);
  }

  /** Draw it in the element's words now: what the button says, and what the line does. */
  draw(label: string, text: string): void {
    this.#text = text;
    if (this.#button.textContent !== label) {
      this.#button.textContent = label;
    }
    if (this.#busy.busy) {
      // A new label took the spinner away.
      this.wait(true);
    }
  }

  /** Whether a print waits. */
  wait(on: boolean): void {
    this.#busy.busy = on;
    this.#status.say(on ? this.#text : "", "late");
  }
}
