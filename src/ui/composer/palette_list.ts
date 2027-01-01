/** One row of a palette, already drawn, and what choosing it does. */
export interface PaletteRow {
  readonly item: HTMLButtonElement;
  readonly choose: () => void;
}

/** What the composer says of itself while a menu over it has an active row. */
const OPEN_ATTRIBUTES = ["aria-autocomplete", "aria-controls", "aria-activedescendant"];

/**
 * The rows of a menu over the composer, and its keys: the arrows move, Escape
 * closes, and a pick key chooses the active row. Focus stays in the composer,
 * which names the active row to a screen reader. The `/` palette and the
 * mentions menu are both one of these.
 */
export class PaletteList {
  readonly #element: HTMLElement;
  readonly #pickKeys: readonly string[];
  readonly #input: HTMLElement;
  #rows: readonly PaletteRow[] = [];
  /** The active row, or -1 while none is: the keys then pass it by. */
  #active = -1;

  /** `element` needs an id of its own in the shadow root: `input` and the rows' ids name it. */
  constructor(element: HTMLElement, pickKeys: readonly string[], input: HTMLElement) {
    this.#element = element;
    this.#pickKeys = pickKeys;
    this.#input = input;
  }

  /** A row's button, for the caller to fill. */
  static item(className: string): HTMLButtonElement {
    const item = document.createElement("button");
    item.type = "button";
    item.className = className;
    item.setAttribute("role", "option");
    return item;
  }

  isOpen(): boolean {
    return !this.#element.hidden;
  }

  /** Whether there are rows to choose from, and not a note or nothing. */
  hasRows(): boolean {
    return this.#rows.length > 0;
  }

  /** Open on `rows`, with the first one active. */
  show(rows: readonly PaletteRow[]): void {
    this.#rows = rows;
    rows.forEach((row, at) => {
      row.item.id = `${this.#element.id}-item-${at}`;
      row.item.addEventListener("click", () => this.#choose(row));
    });
    this.#element.replaceChildren(...rows.map(({ item }) => item));
    this.#element.hidden = false;
    this.#element.scrollTop = 0;
    this.#activate(0);
  }

  /** Open on `note` alone, which no key chooses. */
  showNote(note: HTMLElement): void {
    this.rest();
    this.#rows = [];
    this.#element.replaceChildren(note);
    this.#element.hidden = false;
  }

  /** Keep what is drawn with no row active, so that only Escape is still the menu's. */
  rest(): void {
    this.#activate(-1);
  }

  close(): void {
    this.rest();
    this.#rows = [];
    this.#element.hidden = true;
    this.#element.replaceChildren();
  }

  /** Handle a keydown while open. Returns `true` when consumed. */
  onKeydown({ key }: KeyboardEvent): boolean {
    if (!this.isOpen()) {
      return false;
    }
    if (key === "Escape") {
      this.close();
      return true;
    }
    const row = this.#rows[this.#active];
    if (row === undefined) {
      return false;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      const count = this.#rows.length;
      this.#activate((this.#active + (key === "ArrowDown" ? 1 : -1) + count) % count);
      return true;
    }
    if (this.#pickKeys.includes(key)) {
      this.#choose(row);
      return true;
    }
    return false;
  }

  #choose(row: PaletteRow): void {
    this.close();
    row.choose();
  }

  #activate(index: number): void {
    this.#active = index;
    this.#rows.forEach(({ item }, at) => {
      item.setAttribute("aria-selected", at === index ? "true" : "false");
      const own = (item.getAttribute("part") ?? "").replace(" skill-item-active", "");
      if (at === index) {
        item.setAttribute("part", `${own} skill-item-active`);
      } else {
        item.setAttribute("part", own);
      }
    });
    const item = this.#rows[index]?.item ?? null;
    if (item !== null) {
      this.#reveal(item);
    }
    this.#describe(item);
  }

  /** Name the active row from the composer, or take back what this menu said there. */
  #describe(item: HTMLElement | null): void {
    if (item !== null) {
      this.#input.setAttribute("aria-autocomplete", "list");
      this.#input.setAttribute("aria-controls", this.#element.id);
      this.#input.setAttribute("aria-activedescendant", item.id);
    } else if (this.#input.getAttribute("aria-controls") === this.#element.id) {
      // Every keystroke closes the menu it is not for, after the other one may have opened.
      for (const name of OPEN_ATTRIBUTES) {
        this.#input.removeAttribute(name);
      }
    }
  }

  /** Scroll the list, and nothing around it, until `item` is in view. */
  #reveal(item: HTMLElement): void {
    const list = this.#element.getBoundingClientRect();
    const { top, bottom } = item.getBoundingClientRect();
    this.#element.scrollTop += Math.min(0, top - list.top) + Math.max(0, bottom - list.bottom);
  }
}
