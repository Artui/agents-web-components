import type { SkillEditorStrings } from "./skill_editor_strings.js";

/**
 * The line that says to save first, hidden until the form holds changes, and what turns off a
 * button that acts on the skill as it is saved.
 */
export class UnsavedLine {
  readonly element: HTMLParagraphElement = document.createElement("p");

  constructor(strings: SkillEditorStrings) {
    this.element.id = "skill-share-unsaved";
    this.element.setAttribute("part", "editor-hint skill-share-unsaved");
    this.element.className = "skill-field-hint skill-share-unsaved";
    this.element.textContent = strings.skillMoveUnsaved;
    this.element.hidden = true;
  }

  mark(button: HTMLButtonElement, unsaved: boolean): void {
    button.disabled = unsaved;
    this.element.hidden = !unsaved;
    if (unsaved) {
      button.setAttribute("aria-describedby", this.element.id);
    } else {
      // A hidden line would still describe the button.
      button.removeAttribute("aria-describedby");
    }
  }
}
