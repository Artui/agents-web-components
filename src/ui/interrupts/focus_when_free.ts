/**
 * Focus `target`, without scrolling to it, unless something on the page already
 * holds focus.
 *
 * A card that asks the user something is drawn by a run, not by the user, so
 * taking focus would hand it the next key they meant for something else. What
 * holds focus is not looked at, only that something does: the document names an
 * iframe or a shadow host whose field has focus, a closed one included, so a
 * test for a text field would miss those.
 *
 * An answered card is left with focus so that a keyboard keeps its place. That is
 * a record, not something in use, so the next card may take focus from it.
 *
 * A framed document that does not have focus says nothing of the page around
 * it, so something up there is taken to hold it.
 *
 * Scrolling is left to whoever drew the card: a reader who scrolled up stays.
 */
export function focusWhenFree(target: HTMLElement): void {
  const document = target.ownerDocument;
  const { activeElement, body, defaultView: view } = document;
  if (view !== null && view.parent !== view && !document.hasFocus()) {
    return;
  }
  if (activeElement === null || activeElement === body || onAnsweredCard(target)) {
    target.focus({ preventScroll: true });
  }
}

/** Whether focus rests on an answered approval beside `target`. */
function onAnsweredCard(target: HTMLElement): boolean {
  const { activeElement } = target.getRootNode() as Document | ShadowRoot;
  return activeElement?.matches(".approval[data-resolved]") === true;
}
