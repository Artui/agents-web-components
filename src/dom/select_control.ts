import { scrollIntoCenterView } from "./scroll_into_center_view.js";
import { type SelectOptions, selectOption } from "./select_option.js";

/** Scroll to a `<select>`, highlight it, and pick the matching option (animated). */
export async function selectControl(
  el: HTMLSelectElement,
  value: string,
  options: SelectOptions = {},
): Promise<void> {
  await scrollIntoCenterView(el);
  await selectOption(el, value, options);
}
