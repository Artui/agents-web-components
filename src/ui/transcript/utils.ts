/** The action row belonging to `bubble`, if it has one. */
export function existingBar(bubble: HTMLElement): HTMLElement | null {
  const next = bubble.nextElementSibling;
  return next?.classList.contains("message-actions") === true ? (next as HTMLElement) : null;
}

/** Put `label` on every channel that names this button. */
export function setLabel(button: HTMLButtonElement, label: string): void {
  button.title = label;
  button.setAttribute("aria-label", label);
  button.dataset["tooltip"] = label;
}
