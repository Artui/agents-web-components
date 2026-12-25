/** How many calls are remembered: more than one turn makes, and a small write. */
const KEPT = 200;

/**
 * The calls the page was told of, by thread and id, kept in the tab: a thread opened
 * again, or reloaded, while its run waits or goes on names none of them twice.
 */
export class ToldCalls {
  readonly #read: () => string | null;
  readonly #write: (value: string) => void;
  #calls: Set<string> | null = null;

  constructor(read: () => string | null, write: (value: string) => void) {
    this.#read = read;
    this.#write = write;
  }

  has(threadId: string, callId: string): boolean {
    return this.#loaded().has(JSON.stringify([threadId, callId]));
  }

  add(threadId: string, callIds: readonly string[]): void {
    if (callIds.length === 0) {
      return;
    }
    const calls = this.#loaded();
    for (const callId of callIds) {
      calls.add(JSON.stringify([threadId, callId]));
    }
    this.#calls = new Set([...calls].slice(-KEPT));
    this.#write(JSON.stringify([...this.#calls]));
  }

  /** Another principal took over: the threads were not theirs. */
  forget(): void {
    this.#calls = new Set();
    this.#write("[]");
  }

  #loaded(): Set<string> {
    this.#calls ??= new Set(stringsOf(this.#read()));
    return this.#calls;
  }
}

/** The strings of a stored list; none when it is missing or not one this class wrote. */
function stringsOf(raw: string | null): readonly string[] {
  try {
    const stored: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(stored) ? stored.filter((entry) => typeof entry === "string") : [];
  } catch {
    return [];
  }
}
