import type { FlashOptions } from "./flash_ring.js";
import { focusWithFlash } from "./focus_with_flash.js";
import { type HighlightClickOptions, highlightThenClick } from "./highlight_then_click.js";
import { type PressOptions, pressThenClick } from "./press_then_click.js";
import { scrollIntoCenterView } from "./scroll_into_center_view.js";
import { type SelectOptions, selectOption } from "./select_option.js";
import { setNativeChecked } from "./set_native_checked.js";
import { setNativeValue } from "./set_native_value.js";
import { type ToggleOptions, toggleControl } from "./toggle_control.js";
import { type TextLikeElement, type TypeOptions, typeInto } from "./type_into.js";
import { dispatchInputAndChange } from "./utils.js";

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

/** Scroll to, highlight, and click an element. */
export async function clickElement(
  el: HTMLElement,
  options: HighlightClickOptions = {},
): Promise<void> {
  await scrollIntoCenterView(el);
  await highlightThenClick(el, options);
}

/** Scroll to a button/control and click it with a visible "press" animation. */
export async function pressButton(el: HTMLElement, options: PressOptions = {}): Promise<void> {
  await scrollIntoCenterView(el);
  await pressThenClick(el, options);
}

/** Scroll to a `<select>`, highlight it, and pick the matching option (animated). */
export async function selectControl(
  el: HTMLSelectElement,
  value: string,
  options: SelectOptions = {},
): Promise<void> {
  await scrollIntoCenterView(el);
  await selectOption(el, value, options);
}

/** Scroll to a checkbox/radio, flash it, and set its checked state (animated). */
export async function toggleCheckbox(
  el: HTMLInputElement,
  checked: boolean,
  options: ToggleOptions = {},
): Promise<void> {
  await scrollIntoCenterView(el);
  await toggleControl(el, checked, options);
}

/**
 * Set a `<select>` or checkbox value without animation, dispatching the `input`
 * and `change` events frameworks listen for.
 */
export function setControlValue(
  el: HTMLInputElement | HTMLSelectElement,
  value: string | boolean,
): void {
  if (el instanceof HTMLInputElement && el.type === "checkbox") {
    setNativeChecked(el, Boolean(value));
  } else {
    setNativeValue(el, String(value));
  }
  dispatchInputAndChange(el);
}
