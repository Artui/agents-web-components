/**
 * The line that says to save first, hidden until the form holds changes, and what turns off a
 * button that acts on what is saved. `name` is the line's id and its own class and part.
 */
export class UnsavedLine {
  readonly element: HTMLParagraphElement = document.createElement("p");

  constructor(name: string, text: string) {
    this.element.id = name;
    this.element.setAttribute("part", `editor-hint ${name}`);
    this.element.className = `skill-field-hint ${name}`;
    this.element.textContent = text;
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
