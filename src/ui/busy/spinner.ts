/**
 * A ring that turns beside the words that say what is under way, which is why a screen reader hears
 * nothing of it. `BUSY_STYLES` draws it: a sheet that shows one joins them.
 */
export function spinner(): HTMLElement {
  const ring = document.createElement("span");
  ring.className = "busy-spinner";
  ring.setAttribute("part", "spinner");
  ring.setAttribute("aria-hidden", "true");
  return ring;
}
