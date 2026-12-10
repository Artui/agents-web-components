const FOCUSABLE = "button, input, textarea, select, a[href], [tabindex]";

/** What has focus as a dialog opens: in its own root, else through every shadow root. */
function openerElement(root: Document | ShadowRoot): Element | null {
  const inside = root.activeElement;
  if (inside !== null) {
    return inside;
  }
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active === document.body ? null : active;
}

/**
 * Keyboard focus for a dialog: Tab wraps inside `container`, and focus goes back
 * to whatever had it before. Escape is the owner's to handle.
 */
export class FocusTrap {
  readonly #container: HTMLElement;
  #opener: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.#container = container;
  }

  /** Remember the focused element. Call before moving focus into the container. */
  capture(): void {
    this.#opener = openerElement(this.#root()) as HTMLElement | null;
  }

  /** Focus what {@link capture} remembered, once. */
  restore(): void {
    this.#opener?.focus();
    this.#opener = null;
  }

  /** The controls Tab can reach inside the container, in document order. */
  focusables(): HTMLElement[] {
    // No client rects means `display: none` here or above; `visibility: hidden`, the closed
    // drawer's, keeps its rects. `focus()` does nothing on either.
    return Array.from(this.#container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) =>
        !el.hidden &&
        !el.matches('[disabled], [tabindex="-1"]') &&
        el.getClientRects().length > 0 &&
        getComputedStyle(el).visibility !== "hidden",
    );
  }

  /** Wrap Tab and Shift+Tab at the container's edges; other keys pass. */
  onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Tab") {
      return;
    }
    const focusables = this.focusables();
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = this.#root().activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  /** Read each time: the container may not be in its shadow root yet when built. */
  #root(): Document | ShadowRoot {
    return this.#container.getRootNode() as Document | ShadowRoot;
  }
}
