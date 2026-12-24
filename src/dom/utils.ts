/** Dispatch the `input` then `change` events frameworks listen for. */
export function dispatchInputAndChange(el: HTMLElement): void {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

/**
 * The original prototype setter for `prop` on `proto`.
 *
 * Set a control's `value` / `checked` through the native prototype setter, so
 * framework value-tracking sees the change. React (and Vue/Svelte) replace the
 * element's own setter with a tracked one, so `el.value = x` hits that override
 * and the following `input` event carries no change: the field looks filled
 * while the framework's state stays empty. Calling the original prototype
 * setter and then dispatching `input` avoids that.
 */
export function prototypeSetter(
  proto: object,
  prop: string,
): (this: HTMLElement, value: never) => void {
  // Captured at module load; DOM environments always define these, so the cast is safe.
  const setter = (Object.getOwnPropertyDescriptor(proto, prop) as PropertyDescriptor).set;
  return setter as unknown as (this: HTMLElement, value: never) => void;
}
