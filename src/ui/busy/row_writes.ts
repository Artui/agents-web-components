import { BusyButton } from "./busy_button.js";
import type { WriteButton } from "./write_button.js";

/**
 * What is being written of each row of a list, one write at a time, and the buttons that show it.
 * A row is known by its address on the server, and one still to be created by its form. Kept while
 * the view is closed, so that a write on its way is not sent again by coming back.
 */
export class RowWrites<K extends string> {
  readonly #sending = new Map<unknown, K>();
  readonly #shown = new Map<unknown, (now: K | undefined) => void>();

  /** What is being written of `row`. */
  now(row: unknown): K | undefined {
    return this.#sending.get(row);
  }

  /**
   * Draw what is written of `row` on `buttons` from now on, in place of those shown before: the one
   * that sent it is busy, and the others wait. `hold` does the same for the rest of a form, and
   * then the busy button takes the focus, unless `focused` is false, as where no field sends.
   */
  show(
    row: unknown,
    buttons: readonly WriteButton<K>[],
    hold?: (now: K | undefined) => void,
    focused: boolean = hold !== undefined,
  ): void {
    const drawn = buttons.map((one) => ({ ...one, busy: new BusyButton(one.button) }));
    const draw = (now: K | undefined): void => {
      for (const { button, busy, sends, waitsFor } of drawn) {
        busy.busy = sends === now;
        busy.waiting = now !== undefined && (waitsFor?.includes(now) ?? true);
        if (busy.busy && focused) {
          // Enter in a field sends the form too, and a held field would drop the focus.
          button.focus();
        }
      }
      hold?.(now);
    };
    this.#shown.set(row, draw);
    draw(this.now(row));
  }

  /** Show that `what` is written of `row` until `answer` comes. */
  async send<T>(row: unknown, what: K, answer: Promise<T>): Promise<T> {
    this.#sending.set(row, what);
    this.#shown.get(row)?.(what);
    try {
      return await answer;
    } finally {
      this.#sending.delete(row);
      this.#shown.get(row)?.(undefined);
    }
  }

  /** The writes after the view was closed: these, which nothing shows now, or none for `another` person. */
  left(another: boolean): RowWrites<K> {
    this.#shown.clear();
    return another ? new RowWrites() : this;
  }
}
