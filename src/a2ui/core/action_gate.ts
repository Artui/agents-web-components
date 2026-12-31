/**
 * Which events a surface may send now, by name: none of `refused`, ever, and
 * none at all while it is held. A surface reads it both to draw a control
 * disabled and to refuse the action itself.
 */
export class ActionGate {
  readonly #refused: ReadonlySet<string>;
  #held = false;
  #listeners: readonly (() => void)[] = [];

  constructor(refused: Iterable<string> = []) {
    this.#refused = new Set(refused);
  }

  /** Whether every event is held back. */
  get held(): boolean {
    return this.#held;
  }

  allows(name: string): boolean {
    return !this.#held && !this.#refused.has(name);
  }

  /** Hold every event back, or let them through again, and tell each surface. */
  hold(held: boolean): void {
    this.#held = held;
    for (const listener of this.#listeners) {
      listener();
    }
  }

  /** Call `listener` after every {@link hold}, until the function this returns is called. */
  subscribe(listener: () => void): () => void {
    this.#listeners = [...this.#listeners, listener];
    return () => {
      this.#listeners = this.#listeners.filter((each) => each !== listener);
    };
  }
}
