/** How often a row's time is written again. */
const TICK_MS = 60_000;

/**
 * The time parts a list draws on its rows, written again once a minute while
 * the list is on the page and the page shows, and once when it is shown again.
 * Only their text changes, so focus and an open field stay as they are.
 */
export class RowTimes {
  readonly #format: (timestamp: number) => string;
  readonly #drawn = new Map<HTMLElement, number>();
  #following = false;
  #timer: ReturnType<typeof setInterval> | undefined;

  constructor(format: (timestamp: number) => string) {
    this.#format = format;
  }

  /** Forget the parts of rows about to be replaced. */
  clear(): void {
    this.#drawn.clear();
  }

  /** A row's `row-time` part, saying how long ago `timestamp` was. */
  draw(timestamp: number): HTMLSpanElement {
    const time = document.createElement("span");
    time.className = "time";
    time.setAttribute("part", "row-time");
    this.write(time, timestamp);
    return time;
  }

  /** Write how long ago `timestamp` was into a part of the caller's own, and keep it current. */
  write(time: HTMLElement, timestamp: number): void {
    time.textContent = this.#format(timestamp);
    this.#drawn.set(time, timestamp);
  }

  /** Tick while the list is `shown` and holds a part; called after each draw. */
  follow(shown: boolean): void {
    const follow = shown && this.#drawn.size > 0;
    // A redraw must not restart the minute, or a busy list would never tick.
    if (follow === this.#following) {
      return;
    }
    this.#following = follow;
    if (follow) {
      document.addEventListener("visibilitychange", this.#onVisibility);
      this.#start();
    } else {
      document.removeEventListener("visibilitychange", this.#onVisibility);
      clearInterval(this.#timer);
    }
  }

  /** Writes at once too: a part may have been drawn long before, off the page or before it hid. */
  #start(): void {
    if (!document.hidden) {
      this.#write();
      this.#timer = setInterval(this.#write, TICK_MS);
    }
  }

  readonly #write = (): void => {
    for (const [time, timestamp] of this.#drawn) {
      time.textContent = this.#format(timestamp);
    }
  };

  readonly #onVisibility = (): void => {
    clearInterval(this.#timer);
    this.#start();
  };
}
