import { type FlashOptions, flashRing } from "./flash_ring.js";

/**
 * Flash a ring around `el` without touching focus.
 *
 * Prefer this over {@link focusWithFlash} when the point is to show the user
 * something: moving focus steals it from the composer, can fire blur validation
 * on whatever they were mid-edit in, and can close an open menu.
 */
export function flash(el: HTMLElement, options: FlashOptions = {}): Promise<void> {
  return flashRing(el, options, false);
}
