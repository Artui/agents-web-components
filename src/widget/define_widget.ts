import { WIDGET_TAG } from "../constants.js";
import { AgUiWidget } from "./ag_ui_widget.js";

/**
 * Register the `<ag-ui-widget>` Custom Element.
 *
 * Idempotent, and throws naming the tag when another class holds it, as
 * `defineAnswer` does and for the same reason: two copies on one page.
 */
export function defineWidget(): void {
  const existing = customElements.get(WIDGET_TAG);
  if (existing === undefined) {
    customElements.define(WIDGET_TAG, AgUiWidget);
  } else if (existing !== AgUiWidget) {
    throw new Error(
      `<${WIDGET_TAG}> is already defined by another class: ` +
        "a second copy of this package, or another package, is on the page",
    );
  }
}
