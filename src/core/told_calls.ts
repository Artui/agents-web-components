/** How many calls are remembered: more than one turn makes, and a small write. */
const KEPT = 200;

/**
 * The calls the page was told of that had run by then, by thread and id, kept in the tab: a
 * thread opened again, or reloaded, while its run waits or goes on names none of them twice.
 * One listed while still open is not kept, so it is listed again once it ran.
 */
export class ToldCalls {
  readonly #read: () => string | null;
  #write: (value: string) => void;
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
    const added = callIds.map((callId) => JSON.stringify([threadId, callId]));
    this.#keep([...this.#loaded(), ...added]);
  }

  /** The person's key became known: `stored`, kept without it, joins what that key holds. */
  adopt(stored: string | null): void {
    this.#keep([...stringsOf(this.#read()), ...stringsOf(stored), ...(this.#calls ?? [])]);
  }

  /** The next principal keeps calls of their own, so nothing a late run adds here is written. */
  close(): void {
    this.#write = () => undefined;
  }

  #keep(calls: readonly string[]): void {
    this.#calls = new Set([...new Set(calls)].slice(-KEPT));
    if (this.#calls.size > 0) {
      this.#write(JSON.stringify([...this.#calls]));
    }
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
