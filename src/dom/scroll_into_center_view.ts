import { prefersReducedMotion } from "./prefers_reduced_motion.js";

export interface ScrollOptions {
  /**
   * How long to wait for a moving scroll to settle before giving up.
   * Default 600.
   */
  settleMs?: number;
}

const SCROLL_SETTLE_MS = 600;

/** How long to give a smooth scroll to start moving before assuming it will not. */
const SCROLL_START_MS = 100;

/**
 * Scroll `el` to the vertical centre of the viewport.
 *
 * Resolves once the scroll settles, so a ring is not drawn mid-glide. Awaiting is
 * optional; the scroll is requested synchronously.
 */
export function scrollIntoCenterView(el: HTMLElement, options: ScrollOptions = {}): Promise<void> {
  const reduced = prefersReducedMotion();
  el.scrollIntoView({
    block: "center",
    inline: "nearest",
    behavior: reduced ? "auto" : "smooth",
  });
  if (reduced) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const settle = (): void => {
      clearTimeout(timer);
      document.removeEventListener("scroll", started, true);
      document.removeEventListener("scrollend", settle, true);
      resolve();
    };
    const started = (): void => {
      document.removeEventListener("scroll", started, true);
      clearTimeout(timer);
      timer = setTimeout(settle, options.settleMs ?? SCROLL_SETTLE_MS);
    };
    // Neither event bubbles, so listen on the document in the capture phase. Two timeouts:
    // an element already in view never fires scrollend (the short probe), and once moving,
    // the longer budget covers browsers without scrollend.
    timer = setTimeout(settle, SCROLL_START_MS);
    document.addEventListener("scroll", started, true);
    document.addEventListener("scrollend", settle, true);
  });
}
