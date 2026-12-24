import { type HighlightClickOptions, highlightThenClick } from "./highlight_then_click.js";
import { scrollIntoCenterView } from "./scroll_into_center_view.js";

/** Scroll to, highlight, and click an element. */
export async function clickElement(
  el: HTMLElement,
  options: HighlightClickOptions = {},
): Promise<void> {
  await scrollIntoCenterView(el);
  await highlightThenClick(el, options);
}
