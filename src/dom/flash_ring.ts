import { showHighlightOverlay } from "./highlight_overlay.js";
import { prefersReducedMotion } from "./prefers_reduced_motion.js";
import { type RingOwnerOptions, ringColor } from "./ring_color.js";
import { delay } from "./utils.js";

/** Total on-screen life of the flash ring, hold plus fade. */
const FLASH_MS = 1200;

/** Share of {@link FLASH_MS} spent fading out rather than holding. */
const FLASH_FADE_RATIO = 1 / 3;

export interface FlashOptions extends RingOwnerOptions {
  /** Total milliseconds the ring is on screen, hold plus fade. Default 1200. */
  flashMs?: number;
  /**
   * Ring colour. Defaults to `--ag-ui-highlight-ring-color` (on the target,
   * then on the chat), then the target's `--ag-ui-accent`, then the chat's
   * accent.
   */
  color?: string;
  /**
   * Dim everything except the target. Draws an overlay outside the element instead of an
   * outline (see {@link showHighlightOverlay}); it takes no pointer event, so the page
   * stays usable.
   */
  scrim?: boolean;
  /** Draw the ring as a moving gradient. Also an overlay, for the same reason. */
  gradient?: boolean;
  /** Gap between the target's box and an overlay ring. Default 4. */
  ringPadding?: number;
  /**
   * Move keyboard focus to the element as well. Defaults to false for
   * {@link flash} and true for {@link focusWithFlash}.
   */
  focus?: boolean;
}

export async function flashRing(
  el: HTMLElement,
  options: FlashOptions,
  focusByDefault: boolean,
): Promise<void> {
  if (options.focus ?? focusByDefault) {
    // preventScroll: focus()'s instant scroll would fight a smooth scroll still in flight.
    el.focus({ preventScroll: true });
  }
  const flashMs = options.flashMs ?? FLASH_MS;
  if (flashMs <= 0) {
    return;
  }
  // A scrim or gradient cannot be an outline (a colour only, and clipped with the target).
  if (options.scrim === true || options.gradient === true) {
    const dismiss = showHighlightOverlay(el, {
      scrim: options.scrim === true,
      gradient: options.gradient === true,
      ...(options.color === undefined ? {} : { color: options.color }),
      ...(options.ringPadding === undefined ? {} : { padding: options.ringPadding }),
      ...(options.chat === undefined ? {} : { chat: options.chat }),
    });
    await delay(flashMs);
    dismiss();
    return;
  }
  const previousOutline = el.style.outline;
  const previousOffset = el.style.outlineOffset;
  const previousTransition = el.style.transition;
  const color = options.color ?? ringColor(el, options.chat);
  // outline, not box-shadow: an overflow:hidden ancestor sharing the target's box clips a shadow away.
  el.style.outline = `3px solid ${color}`;
  el.style.outlineOffset = "2px";
  const fadeMs = prefersReducedMotion() ? 0 : Math.round(flashMs * FLASH_FADE_RATIO);
  await delay(flashMs - fadeMs);
  if (fadeMs > 0) {
    // Setting the transition and the new colour in one task is fine: transitions start from the after-change style.
    el.style.transition = `outline-color ${fadeMs}ms ease-out`;
    el.style.outline = "3px solid transparent";
    await delay(fadeMs);
  }
  el.style.outline = previousOutline;
  el.style.outlineOffset = previousOffset;
  el.style.transition = previousTransition;
}
