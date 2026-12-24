import { setNativeChecked } from "./set_native_checked.js";
import { setNativeValue } from "./set_native_value.js";
import { dispatchInputAndChange } from "./utils.js";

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
