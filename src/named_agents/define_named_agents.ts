import { NAMED_AGENTS_TAG } from "../constants.js";
import { AgUiNamedAgents } from "./ag_ui_named_agents.js";

/**
 * Register the `<ag-ui-named-agents>` Custom Element.
 *
 * Idempotent, and throws naming the tag when another class holds it, as
 * `defineChat` does and for the same reason: two copies on one page.
 */
export function defineNamedAgents(): void {
  const existing = customElements.get(NAMED_AGENTS_TAG);
  if (existing === undefined) {
    customElements.define(NAMED_AGENTS_TAG, AgUiNamedAgents);
  } else if (existing !== AgUiNamedAgents) {
    throw new Error(
      `<${NAMED_AGENTS_TAG}> is already defined by another class: ` +
        "a second copy of this package, or another package, is on the page",
    );
  }
}
