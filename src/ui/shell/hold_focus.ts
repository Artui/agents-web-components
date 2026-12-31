/**
 * Remember which control has focus before the element holding shadow `root` is
 * taken out of the page and put back, which drops it. The function returned
 * gives it back: to the same node, or in a header built again to the same
 * button, before the header folds that one into its menu again. `focused` is what has focus on the page, looking through
 * shadow roots; outside the element that never changes, and nothing is touched.
 */
export function holdFocus(root: ShadowRoot, focused: () => Element | null): () => void {
  const held = focused();
  return () => {
    if (held === null || focused() === held) {
      return;
    }
    if (held.isConnected) {
      focus(held);
      return;
    }
    focus(root.querySelector(`.header-btn[class="${held.className}"]`));
  };
}

function focus(control: Element | null): void {
  (control as HTMLElement | null)?.focus({ preventScroll: true });
}
