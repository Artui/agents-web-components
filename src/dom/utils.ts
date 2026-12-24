import { prefersReducedMotion } from "./prefers_reduced_motion.js";
import { ringColor } from "./ring_color.js";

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

/**
 * A pause of `ms`, for the visible-action animation primitives.
 *
 * Those run against the **host page** DOM (not the element's shadow root) so a
 * user watches the agent type, highlight, and click at human-readable speed.
 * Each is configurable; pass small/zero durations in tests (or use fake timers).
 */
export function delay(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Like {@link delay}, but resolves immediately under reduced motion. */
export function motionDelay(ms: number): Promise<void> {
  if (ms <= 0 || prefersReducedMotion()) {
    return Promise.resolve();
  }
  return delay(ms);
}

/** The soft halo of the press and toggle rings: the ring colour at 40%. */
export function ringShadow(el: HTMLElement, chat: HTMLElement | undefined): string {
  return `0 0 0 3px color-mix(in srgb, ${ringColor(el, chat)} 40%, transparent)`;
}

/** Outline `el` in the ring colour and return the function that restores its own outline. */
export function outlineElement(el: HTMLElement, chat: HTMLElement | undefined): () => void {
  const previousOutline = el.style.outline;
  const previousOffset = el.style.outlineOffset;
  el.style.outline = `2px solid ${ringColor(el, chat)}`;
  el.style.outlineOffset = "2px";
  return () => {
    el.style.outline = previousOutline;
    el.style.outlineOffset = previousOffset;
  };
}

/** `click()` is HTMLElement's alone: an SVG element is sent the click event itself. */
export function activate(el: HTMLElement): void {
  if (typeof el.click === "function") {
    el.click();
    return;
  }
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
}
