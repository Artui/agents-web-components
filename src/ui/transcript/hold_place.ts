/** How far off the foot, in CSS pixels, counts as reading further up; zoom leaves fractions. */
const AWAY_PX = 4;
const CONTROLS = "a[href], button, summary, input, select, textarea, [tabindex]";

/**
 * Remember where the reader is in a transcript about to be drawn again with
 * more at its end: how far down, and which of its controls has focus. The
 * function returned puts both back, and says whether it moved the scroll. A
 * reader at the foot is left there, since a transcript follows its own foot.
 *
 * A redraw replaces every node, so the control is found again by its place
 * among the others, and focused only if one of the same kind is there and
 * nothing else has taken focus since.
 */
export function holdPlace(viewport: HTMLElement): () => boolean {
  const { scrollTop } = viewport;
  const away = viewport.scrollHeight - scrollTop - viewport.clientHeight > AWAY_PX;
  const controls = (): HTMLElement[] => [...viewport.querySelectorAll<HTMLElement>(CONTROLS)];
  const focused = (viewport.getRootNode() as Document | ShadowRoot).activeElement;
  const at = controls().indexOf(focused as HTMLElement);
  return () => {
    const control = controls()[at];
    const { activeElement, body } = viewport.ownerDocument;
    if (
      control !== undefined &&
      control.className === focused?.className &&
      activeElement === body
    ) {
      control.focus({ preventScroll: true });
    }
    if (away) {
      viewport.scrollTop = scrollTop;
    }
    return away;
  };
}
