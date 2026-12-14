import { WIDGETS_TAG } from "../constants.js";
import { AgUiWidgets } from "./ag_ui_widgets.js";
import { defineWidget } from "./define_widget.js";

/**
 * Register the `<ag-ui-widgets>` Custom Element, and the `<ag-ui-widget>` each
 * of its cards is.
 *
 * Idempotent, and throws naming the tag when another class holds either, as
 * {@link defineWidget} does.
 */
export function defineWidgets(): void {
  defineWidget();
  const existing = customElements.get(WIDGETS_TAG);
  if (existing === undefined) {
    customElements.define(WIDGETS_TAG, AgUiWidgets);
  } else if (existing !== AgUiWidgets) {
    throw new Error(
      `<${WIDGETS_TAG}> is already defined by another class: ` +
        "a second copy of this package, or another package, is on the page",
    );
  }
}
