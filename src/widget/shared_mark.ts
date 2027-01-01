import type { AgUiWidget } from "./ag_ui_widget.js";
import { passSlot } from "./pass_slot.js";
import type { WidgetRow, WidgetStrings } from "./types.js";
import { part, write } from "./utils.js";

/** The slot of each card, and what the list's own slots for a page's content start with. */
const SLOT = "shared-mark";

/**
 * What stands beside the title of a card of the list whose widget others see too: the
 * page's own content for that widget, or the word where it gives none and there is one.
 *
 * The page's content is a child of the list, in the slot `shared-mark-<widget id>`
 * ({@link passSlot}).
 */
export class SharedMark {
  readonly #slot = document.createElement("slot");
  readonly #word = part("span", "shared-mark");

  constructor(card: AgUiWidget, id: string) {
    this.#slot.name = SLOT;
    this.#slot.className = "mark-slot";
    this.#slot.hidden = true;
    passSlot(card, SLOT, id);
    const root = card.shadowRoot as ShadowRoot;
    root.querySelector(".widget > .header > .title")?.after(this.#slot);
  }

  /** Whether the focus is in the page's content. */
  get focused(): boolean {
    return this.#slot.matches(":focus-within");
  }

  /** Draw it for what the list says of the widget now. */
  draw(row: WidgetRow, strings: WidgetStrings): void {
    write(this.#word, strings.sharedMark);
    // Taken out and not hidden: a host's `::part()` could lay a hidden one out as an empty pill.
    if (this.#word.textContent?.trim() === "") {
      this.#word.remove();
    } else if (!this.#slot.contains(this.#word)) {
      this.#slot.append(this.#word);
    }
    this.#slot.hidden = !row.shared;
  }
}
