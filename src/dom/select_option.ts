import type { RingOwnerOptions } from "./ring_color.js";
import { setNativeValue } from "./set_native_value.js";
import { dispatchInputAndChange, motionDelay, outlineElement } from "./utils.js";

export interface SelectOptions extends RingOwnerOptions {
  /** Milliseconds to hold the highlight before committing. Default 220. */
  highlightMs?: number;
}

/** Find an option in `el` whose value or visible text equals `value`. */
function findOption(el: HTMLSelectElement, value: string): HTMLOptionElement | null {
  for (const option of Array.from(el.options)) {
    if (option.value === value || option.text === value) {
      return option;
    }
  }
  return null;
}

/**
 * Outline a `<select>`, pause so the user sees the pick, then set it to the
 * option matching `value` (by value or visible text) and fire `input` +
 * `change`. Throws when no option matches.
 */
export async function selectOption(
  el: HTMLSelectElement,
  value: string,
  options: SelectOptions = {},
): Promise<void> {
  const option = findOption(el, value);
  if (option === null) {
    throw new Error(`no <option> matching "${value}"`);
  }
  const restore = outlineElement(el, options.chat);
  await motionDelay(options.highlightMs ?? 220);
  setNativeValue(el, option.value);
  dispatchInputAndChange(el);
  restore();
}
