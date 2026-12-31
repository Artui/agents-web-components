/**
 * The reads of one list, of which only the newest is taken: an answer that a later read or a
 * {@link drop} overtook is thrown away. The promise of an overtaken read settles with the read that
 * took its place, so whoever waits for it finds the list drawn.
 */
export class ListReads<T> {
  readonly #ask: () => Promise<T>;
  readonly #take: (answer: T) => void;
  /** The newest read while it is out. */
  #out: symbol | null = null;
  #newest: Promise<void> = Promise.resolve();

  constructor(ask: () => Promise<T>, take: (answer: T) => void) {
    this.#ask = ask;
    this.#take = take;
  }

  /** Read the list. It settles once an answer was taken, or the reads were dropped. */
  read(): Promise<void> {
    const read = Symbol("read");
    this.#out = read;
    this.#newest = this.#ask().then((answer) => {
      if (this.#out !== read) {
        return this.#newest;
      }
      this.#out = null;
      this.#take(answer);
      return undefined;
    });
    return this.#newest;
  }

  /** The server kept a write: a read that is out may be from before it, so it is made again. */
  written(): void {
    if (this.#out !== null) {
      void this.read();
    }
  }

  /** Take no answer of the reads that are out. */
  drop(): void {
    this.#out = null;
    this.#newest = Promise.resolve();
  }
}
