import type { RingOwnerOptions } from "./ring_color.js";
import { activate, motionDelay, ringShadow } from "./utils.js";

export interface PressOptions extends RingOwnerOptions {
  /** Milliseconds to hold the pressed state before clicking. Default 140. */
  pressMs?: number;
}

/**
 * Show a brief pressed affordance on a control — a slight scale-down plus
 * accent ring — then click it and restore. Reads as a press rather than the
 * plain outline {@link highlightThenClick} draws.
 */
export async function pressThenClick(el: HTMLElement, options: PressOptions = {}): Promise<void> {
  const pressMs = options.pressMs ?? 140;
  const previousTransform = el.style.transform;
  const previousTransition = el.style.transition;
  const previousShadow = el.style.boxShadow;
  el.style.transition = "transform 80ms ease";
  el.style.transform = "scale(0.96)";
  el.style.boxShadow = ringShadow(el, options.chat);
  await motionDelay(pressMs);
  el.style.transform = previousTransform;
  el.style.transition = previousTransition;
  el.style.boxShadow = previousShadow;
  activate(el);
}
