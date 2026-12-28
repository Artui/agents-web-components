/**
 * A button that reads a word, sized and drawn by `button_styles.ts`. `classes`
 * and `part` are its own; `skill-editor-btn--primary` among the classes makes
 * it the main action.
 */
export function textButton(classes: string, part: string, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `skill-editor-btn ${classes}`;
  button.setAttribute("part", part);
  button.textContent = label;
  return button;
}
