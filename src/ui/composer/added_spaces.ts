/** The field's text at one moment, and where in it the added spaces are. */
interface Written {
  readonly text: string;
  readonly spaces: readonly number[];
}

/** How many steps back are kept, which is as many as Chromium can undo. */
const STEPS_MAX = 1000;

/**
 * Which spaces in a field were added by a menu and not typed. The text cannot say: a space the person
 * typed in the place of an added one looks the same. So each text is kept with its added spaces, and
 * an undo or a redo goes to the nearest one in its direction that reads as the field does now.
 */
export class AddedSpaces {
  /** From the first added space on: what came before had none. */
  #steps: readonly Written[] = [];
  #at = -1;

  clear(): void {
    this.#steps = [];
    this.#at = -1;
  }

  /** The edit that made the field's text `text` put an added space at `index`. */
  add(text: string, index: number): void {
    const spaces = this.#steps[this.#at]?.spaces ?? [];
    this.#steps = [...this.#steps.slice(0, this.#at), { text, spaces: [...spaces, index] }];
    this.#at = this.#steps.length - 1;
  }

  /** `before` became `text` by an edit that began at or after `from` and left the caret at `caret`. */
  edited(before: string, text: string, from: number, caret: number): void {
    const last = this.#steps[this.#at];
    if (last?.text !== before) {
      this.clear();
      return;
    }
    const grown = text.length - before.length;
    const start = Math.min(from, caret);
    const spaces = last.spaces
      .filter((index) => index < start || index >= caret - grown)
      .map((index) => (index < start ? index : index + grown))
      .filter((index) => text[index] === " ");
    this.#steps = [...this.#steps.slice(0, this.#at + 1), { text, spaces }].slice(-STEPS_MAX);
    this.#at = this.#steps.length - 1;
  }

  /** The person typed the added space at `index` too: it is theirs from now on. */
  claim(index: number): void {
    this.#steps = this.#steps.map((step, at) =>
      at === this.#at ? { ...step, spaces: step.spaces.filter((space) => space !== index) } : step,
    );
  }

  undone(text: string): void {
    const earlier = this.#steps.slice(0, Math.max(0, this.#at)).map((step) => step.text);
    this.#at = earlier.lastIndexOf(text);
  }

  redone(text: string): void {
    const later = this.#steps.findIndex((step, at) => at > this.#at && step.text === text);
    this.#at = Math.max(this.#at, later);
  }

  /** Whether the character at `index` of `text`, the field's text now, is an added space. */
  has(text: string, index: number): boolean {
    const now = this.#steps[this.#at];
    return now?.text === text && now.spaces.includes(index);
  }
}
