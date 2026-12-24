import { type FlashOptions, flashRing } from "./flash_ring.js";

/**
 * Focus `el` and flash a ring around it. Focus moves unless `options.focus`
 * says otherwise; use {@link flash} to leave focus where the user put it.
 */
export function focusWithFlash(el: HTMLElement, options: FlashOptions = {}): Promise<void> {
  return flashRing(el, options, true);
}
