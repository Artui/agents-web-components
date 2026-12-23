import type { RefreshClock } from "./refresh_clock.js";

/** How often a read that got no answer is sent again by itself. */
const TRIES = 4;
/** The seconds before the first of them; each later wait is twice the one before. */
const FIRST_TRY_SECONDS = 2;
/** The most a wait grows at random, so the elements of a page do not all ask at once. */
const SPREAD = 0.5;

/**
 * The tries an element makes by itself at a read that got no answer, planned on its
 * {@link RefreshClock}: when each comes, and when there are no more. A widget and the
 * list of them share these rules.
 */
export class ReadTries {
  readonly #clock: RefreshClock;
  #planned = 0;

  constructor(clock: RefreshClock) {
    this.#clock = clock;
  }

  /** Whether a read came to nothing for a reason that may pass: no answer, or a gateway's or a server's that is starting. */
  static isPassing(status: number | null): boolean {
    return status === null || status === 502 || status === 503 || status === 504;
  }

  /** Whether any was planned since {@link startOver}. */
  get begun(): boolean {
    return this.#planned > 0;
  }

  /** Plan one more try at a read that got no answer, unless it had them all or got one. */
  plan(status: number | null): boolean {
    if (!ReadTries.isPassing(status) || this.#planned === TRIES) {
      return false;
    }
    this.#clock.retry(FIRST_TRY_SECONDS * 2 ** this.#planned * (1 + Math.random() * SPREAD));
    this.#planned += 1;
    return true;
  }

  /** Let the next read that fails have all its tries. What is planned stays. */
  startOver(): void {
    this.#planned = 0;
  }
}
