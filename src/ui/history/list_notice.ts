import { showLate } from "../busy/show_late.js";
import { LoadFailure } from "./load_failure.js";

/**
 * What a list says beside its rows while it is not known to be whole: that it is being read, or that
 * it could not be, with the button that reads it again. Empty once the list has come.
 */
export class ListNotice {
  /** Put beside the rows rather than among them, so that drawing those again leaves the button its focus. */
  readonly element: HTMLDivElement = document.createElement("div");
  #loaded: (() => void) | null = null;
  #failure: LoadFailure | null = null;

  constructor() {
    this.element.className = "list-notice";
    this.element.setAttribute("part", "list-notice");
    this.element.setAttribute("role", "status");
  }

  /** Whether the list is still to come, so that having no rows does not mean there are none. */
  get pending(): boolean {
    return this.#loaded !== null || this.#failure !== null;
  }

  /** Say `text` once the wait is worth saying. A failure on view stays until an answer comes. */
  loading(text: string): void {
    if (!this.pending) {
      this.#loaded = showLate(this.element, text);
    }
  }

  /** Say that the list could not be read, over a button that calls `again`, which never rejects. */
  failed(text: string, label: string, again: () => Promise<void>): void {
    this.#endLoading();
    const shown = this.#failure;
    // Only an answer to a press is said again.
    if (shown?.text === text && !shown.busy) {
      return;
    }
    const focused = this.#focused;
    const failure = new LoadFailure(text, label, again);
    this.#failure = failure;
    this.element.replaceChildren(failure.element);
    if (focused) {
      failure.focus();
    }
  }

  /** The list came: say nothing. Focus that was on the button goes to `next`. */
  clear(next: HTMLElement): void {
    this.#endLoading();
    const focused = this.#focused;
    this.#failure = null;
    this.element.replaceChildren();
    if (focused) {
      next.focus();
    }
  }

  get #focused(): boolean {
    return this.element.querySelector(":focus") !== null;
  }

  #endLoading(): void {
    this.#loaded?.();
    this.#loaded = null;
  }
}
