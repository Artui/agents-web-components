import { scrollIntoCenterView } from "./scroll_into_center_view.js";
import { type ToggleOptions, toggleControl } from "./toggle_control.js";

/** Scroll to a checkbox/radio, flash it, and set its checked state (animated). */
export async function toggleCheckbox(
  el: HTMLInputElement,
  checked: boolean,
  options: ToggleOptions = {},
): Promise<void> {
  await scrollIntoCenterView(el);
  await toggleControl(el, checked, options);
}
