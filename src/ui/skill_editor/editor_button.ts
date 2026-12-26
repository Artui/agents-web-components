import { textButton } from "../shell/text_button.js";

/** How a button looks: the rules are in `shell/button_styles.ts` and `shell/control_styles.ts`. */
export type EditorButtonLook = "primary" | "agree" | "secondary" | "ghost" | "danger" | "block";

/**
 * A button of the editors that reads a word, with `part` as its own part beside
 * the one they share. With no look it is the secondary one.
 */
export function editorButton(
  part: string,
  text: string,
  look: EditorButtonLook = "secondary",
): HTMLButtonElement {
  return textButton(`skill-editor-btn--${look}`, `editor-button ${part}`, text);
}
