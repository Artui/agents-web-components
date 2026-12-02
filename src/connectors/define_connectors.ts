import { CONNECTORS_TAG } from "../constants.js";
import { AgUiConnectors } from "./ag_ui_connectors.js";

/**
 * Register the `<ag-ui-connectors>` Custom Element.
 *
 * Idempotent, and throws naming the tag when another class holds it, as
 * `defineChat` does and for the same reason: two copies on one page.
 */
export function defineConnectors(): void {
  const existing = customElements.get(CONNECTORS_TAG);
  if (existing === undefined) {
    customElements.define(CONNECTORS_TAG, AgUiConnectors);
  } else if (existing !== AgUiConnectors) {
    throw new Error(
      `<${CONNECTORS_TAG}> is already defined by another class: ` +
        "a second copy of this package, or another package, is on the page",
    );
  }
}
