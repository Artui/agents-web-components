import type { AgUiWidget } from "./ag_ui_widget.js";
import type { WidgetRow, WidgetStrings } from "./types.js";
import { part, write } from "./utils.js";

/** The word beside the title of a card of the list whose widget others see too. */
export class SharedMark {
  readonly #mark = part("span", "shared-mark");

  constructor(card: AgUiWidget) {
    const root = card.shadowRoot as ShadowRoot;
    this.#mark.hidden = true;
    root.querySelector(".widget > .header > .title")?.after(this.#mark);
  }

  /** Draw it for what the list says of the widget now. */
  draw(row: WidgetRow, strings: WidgetStrings): void {
    write(this.#mark, strings.sharedMark);
    this.#mark.hidden = !row.shared;
  }
}
