import { type PressOptions, pressThenClick } from "./press_then_click.js";
import { scrollIntoCenterView } from "./scroll_into_center_view.js";

/** Scroll to a button/control and click it with a visible "press" animation. */
export async function pressButton(el: HTMLElement, options: PressOptions = {}): Promise<void> {
  await scrollIntoCenterView(el);
  await pressThenClick(el, options);
}
