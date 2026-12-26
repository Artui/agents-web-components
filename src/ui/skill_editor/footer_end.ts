/** The end of a footer: buttons that take a second line together, so the primary one is never alone on it. */
export function footerEnd(...buttons: readonly Node[]): HTMLElement {
  const end = document.createElement("span");
  end.className = "skill-editor-grow";
  end.append(...buttons);
  return end;
}
