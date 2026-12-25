import { readPollMs } from "./read_poll_ms.js";

const DEFAULT_MS = 5000;

/**
 * Calls `run` once, when the wait between two checks is over; the function returned cancels it,
 * and may be called after `run` has been.
 */
export type PollWait = (run: () => void) => () => void;

/**
 * The wait between two checks, for every timer of one element that asks the
 * server again: as long as its `data-poll-interval` says, else five seconds.
 */
export class PollClock {
  readonly #interval: () => string | null;
  /** Sets each wait still running again, for what is left of it. */
  readonly #running = new Set<() => void>();

  constructor(interval: () => string | null = () => null) {
    this.#interval = interval;
  }

  readonly wait: PollWait = (run) => {
    const began = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const set = (): void => {
      clearTimeout(timer);
      const left = (readPollMs(this.#interval()) ?? DEFAULT_MS) - (performance.now() - began);
      timer = setTimeout(() => {
        this.#running.delete(set);
        run();
      }, left);
    };
    this.#running.add(set);
    set();
    return () => {
      clearTimeout(timer);
      this.#running.delete(set);
    };
  };

  /** The interval changed: a wait still running ends at the new one, counted from when it began. */
  changed(): void {
    for (const set of this.#running) {
      set();
    }
  }
}
