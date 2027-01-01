/** The longest delay `setTimeout` takes; a longer wait is timed in turns. */
const MAX_DELAY_MS = 2_147_483_647;

/**
 * When a widget may ask for a refresh, and when it will by itself.
 *
 * The floor is the time before which no refresh may be asked. A refresh
 * {@link plan}ned never comes before it, and a {@link retry} does not heed it.
 * Neither comes while the document is hidden: one whose time passed meanwhile
 * comes when the document is shown again.
 */
export class RefreshClock {
  readonly #due: () => void;
  #floor = 0;
  /** Whether the server set the floor, and not the element by its own count. */
  #told = false;
  #at: number | null = null;
  #retrying = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(due: () => void) {
    this.#due = due;
  }

  /** The milliseconds left before a refresh may be asked. */
  get wait(): number {
    return Math.max(0, this.#floor - performance.now());
  }

  /** Let no refresh be asked for `seconds` from now, `told` when the server said so; `0` lets one through at once. */
  hold(seconds: number, told = false): void {
    this.#floor = performance.now() + seconds * 1000;
    this.#told = told;
  }

  /** Let a refresh through at once, unless the server itself said how long to wait. */
  lift(): void {
    if (!this.#told) {
      this.#floor = 0;
    }
  }

  /** Ask in `seconds`, or as soon as the floor lets it, in place of what was planned; `null` plans none. */
  plan(seconds: number | null): void {
    this.#set(seconds, false);
  }

  /** Try what failed again in `seconds`, floor or not, in place of what was planned. */
  retry(seconds: number): void {
    this.#set(seconds, true);
  }

  /** Whether what is planned is a {@link retry}. */
  get retrying(): boolean {
    return this.#at !== null && this.#retrying;
  }

  /** Follow the document's visibility, until {@link stop}. */
  start(): void {
    document.addEventListener("visibilitychange", this.#arm);
  }

  stop(): void {
    document.removeEventListener("visibilitychange", this.#arm);
    this.plan(null);
  }

  #set(seconds: number | null, retrying: boolean): void {
    this.#at = seconds === null ? null : performance.now() + seconds * 1000;
    this.#retrying = retrying;
    this.#arm();
  }

  readonly #arm = (): void => {
    clearTimeout(this.#timer);
    if (this.#at === null || document.hidden) {
      return;
    }
    const from = this.#retrying ? this.#at : Math.max(this.#at, this.#floor);
    const left = from - performance.now();
    if (left > 0) {
      this.#timer = setTimeout(this.#arm, Math.min(left, MAX_DELAY_MS));
      return;
    }
    this.#at = null;
    this.#due();
  };
}
