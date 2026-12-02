import { ANSWER_TAG } from "../constants.js";
import { AgUiAnswer } from "./ag_ui_answer.js";

/**
 * Register the `<ag-ui-answer>` Custom Element.
 *
 * Idempotent, and throws naming the tag when another class holds it, as
 * `defineInbox` does and for the same reason: two copies on one page.
 */
export function defineAnswer(): void {
  const existing = customElements.get(ANSWER_TAG);
  if (existing === undefined) {
    customElements.define(ANSWER_TAG, AgUiAnswer);
  } else if (existing !== AgUiAnswer) {
    throw new Error(
      `<${ANSWER_TAG}> is already defined by another class: ` +
        "a second copy of this package, or another package, is on the page",
    );
  }
}
