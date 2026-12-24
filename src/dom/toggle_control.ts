import type { RingOwnerOptions } from "./ring_color.js";
import { setNativeChecked } from "./set_native_checked.js";
import { dispatchInputAndChange, motionDelay, ringShadow } from "./utils.js";

export interface ToggleOptions extends RingOwnerOptions {
  /** Milliseconds to hold the flash. Default 200. */
  flashMs?: number;
}

/**
 * Flash a ring around a checkbox/radio, set its `checked` state, and fire
 * `input` + `change` so frameworks observe the flip.
 */
export async function toggleControl(
  el: HTMLInputElement,
  checked: boolean,
  options: ToggleOptions = {},
): Promise<void> {
  const flashMs = options.flashMs ?? 200;
  const previousShadow = el.style.boxShadow;
  el.style.boxShadow = ringShadow(el, options.chat);
  await motionDelay(flashMs);
  setNativeChecked(el, checked);
  dispatchInputAndChange(el);
  el.style.boxShadow = previousShadow;
}
