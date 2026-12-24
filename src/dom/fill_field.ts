import type { FlashOptions } from "./flash_ring.js";
import { focusWithFlash } from "./focus_with_flash.js";
import { scrollIntoCenterView } from "./scroll_into_center_view.js";
import { type TextLikeElement, type TypeOptions, typeInto } from "./type_into.js";

/**
 * Every flash option except `focus`, which is not on offer: a field has to hold
 * focus to be typed into.
 */
export interface FillFieldOptions extends TypeOptions, Omit<FlashOptions, "focus"> {}

/**
 * Scroll to, focus (with a flash), and type `value` into a text field.
 *
 * The scroll is awaited — typing into an element still gliding past shows the
 * user nothing.
 */
export async function fillField(
  el: TextLikeElement,
  value: string,
  options: FillFieldOptions = {},
): Promise<void> {
  await scrollIntoCenterView(el);
  await focusWithFlash(el, { ...options, flashMs: options.flashMs ?? 0 });
  await typeInto(el, value, options);
}
