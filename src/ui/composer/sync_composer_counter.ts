import { fillUiString } from "../fill_ui_string.js";
import { nameState } from "../name_state.js";
import type { UiStrings } from "../ui_strings.js";

/** The share of the limit at which the counter appears. */
const NEAR_LIMIT = 0.8;

/**
 * Redraw the composer's length counter for `length` characters against `limit`
 * (-1 for none): hidden below four fifths of the limit, `data-state="near"` up
 * to it and `"over"` past it, which only text placed by script can reach, since
 * the field's own `maxlength` stops typing and paste. Past it the counter is also
 * the part `composer-counter-over`; near it, its own part is enough, since it is
 * shown in no other state. While shown it describes the field, so a screen reader
 * hears it on focus rather than on every keystroke.
 */
export function syncComposerCounter(
  counter: HTMLElement,
  input: HTMLTextAreaElement,
  limit: number,
  strings: Pick<UiStrings, "composerCount">,
): void {
  const length = input.value.length;
  const shown = limit >= 0 && length >= Math.ceil(limit * NEAR_LIMIT);
  const over = shown && length > limit;
  counter.hidden = !shown;
  nameState(counter, "composer-counter-over", over);
  if (!shown) {
    input.removeAttribute("aria-describedby");
    delete counter.dataset["state"];
    return;
  }
  counter.textContent = fillUiString(strings.composerCount, { count: length, max: limit });
  counter.dataset["state"] = over ? "over" : "near";
  input.setAttribute("aria-describedby", counter.id);
}
