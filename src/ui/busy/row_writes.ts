/** What is written of each row of a list, one write at a time, and what shows that: its row, or its form. */
export class RowWrites<K extends string> {
  readonly #sending = new Map<unknown, K>();
  readonly #shown = new Map<unknown, (now: K | undefined) => void>();

  /** What is being written of `row`. */
  now(row: unknown): K | undefined {
    return this.#sending.get(row);
  }

  /** Have `show` draw what is written of `row` from now on, in the place of whatever did. */
  show(row: unknown, show: (now: K | undefined) => void): void {
    this.#shown.set(row, show);
    const now = this.now(row);
    if (now !== undefined) {
      show(now);
    }
  }

  /** Show that `what` is written of `row` until `answer` comes. */
  async send<T>(row: unknown, what: K, answer: Promise<T>): Promise<T> {
    this.#sending.set(row, what);
    this.#shown.get(row)?.(what);
    const result = await answer;
    this.#sending.delete(row);
    this.#shown.get(row)?.(undefined);
    return result;
  }
}
