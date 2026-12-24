import { prototypeSetter } from "./utils.js";

type CheckedSetter = (this: HTMLElement, checked: boolean) => void;
const setInputChecked = prototypeSetter(HTMLInputElement.prototype, "checked") as CheckedSetter;

/** Set `el.checked` via the native prototype setter. */
export function setNativeChecked(el: HTMLInputElement, checked: boolean): void {
  setInputChecked.call(el, checked);
}
