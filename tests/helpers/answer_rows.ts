import { expect } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";

/** Each answer on screen, with the buttons in the row under it. */
export function answerRows(el: AgUiChat): readonly string[] {
  const root = el.shadowRoot as ShadowRoot;
  const answers = [...root.querySelectorAll(".message--assistant")];
  const drawn = answers.map((answer) => {
    const next = answer.nextElementSibling;
    const buttons = next?.matches(".message-actions") === true ? [...next.children] : [];
    const names = buttons.map((button) => button.className.replace(/^.*message-action--/, ""));
    return `${answer.textContent}${names.map((name) => ` [${name}]`).join("")}`;
  });
  // None is anywhere but under the answer it is of.
  expect(root.querySelectorAll(".message-actions")).toHaveLength(
    drawn.filter((row) => row.includes(" [")).length,
  );
  return drawn;
}
