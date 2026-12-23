/**
 * Focus `target`, unless something on the page already holds focus.
 *
 * A card that asks the user something is drawn by a run, not by the user, so
 * taking focus would hand it the next key they meant for something else. What
 * holds focus is not looked at, only that something does: the document names an
 * iframe or a shadow host whose field has focus, a closed one included, so a
 * test for a text field would miss those.
 */
export function focusWhenFree(target: HTMLElement): void {
  const { activeElement, body } = target.ownerDocument;
  if (activeElement === null || activeElement === body) {
    target.focus();
  }
}
