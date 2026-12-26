/** How a button looks: the rules are in `shell/control_styles.ts`. */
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
  const button = document.createElement("button");
  button.type = "button";
  button.className = `skill-editor-btn skill-editor-btn--${look}`;
  button.setAttribute("part", `editor-button ${part}`);
  button.textContent = text;
  return button;
}
