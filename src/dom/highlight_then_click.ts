import type { RingOwnerOptions } from "./ring_color.js";
import { activate, delay, outlineElement } from "./utils.js";

export interface HighlightClickOptions extends RingOwnerOptions {
  /** Milliseconds to hold the highlight before clicking. Default 280. */
  highlightMs?: number;
}

/** Outline `el`, pause so the user sees it, then click and restore. */
export async function highlightThenClick(
  el: HTMLElement,
  options: HighlightClickOptions = {},
): Promise<void> {
  const restore = outlineElement(el, options.chat);
  await delay(options.highlightMs ?? 280);
  restore();
  activate(el);
}
