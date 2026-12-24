import { prototypeSetter } from "./utils.js";

type ValueSetter = (this: HTMLElement, value: string) => void;

const setInputValue = prototypeSetter(HTMLInputElement.prototype, "value") as ValueSetter;
const setTextareaValue = prototypeSetter(HTMLTextAreaElement.prototype, "value") as ValueSetter;
const setSelectValue = prototypeSetter(HTMLSelectElement.prototype, "value") as ValueSetter;

/** Set `el.value` via the element's native prototype setter. */
export function setNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
): void {
  if (el instanceof HTMLTextAreaElement) {
    setTextareaValue.call(el, value);
  } else if (el instanceof HTMLSelectElement) {
    setSelectValue.call(el, value);
  } else {
    setInputValue.call(el, value);
  }
}
