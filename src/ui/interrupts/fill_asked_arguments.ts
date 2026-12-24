import type { PayloadStrings } from "../progress/payload_strings.js";
import { rawPayloadToggle } from "../progress/raw_payload_toggle.js";
import { type PayloadDisplay, renderReadablePayload } from "../progress/readable_payload.js";
import { escapeControls } from "./escape_controls.js";

/**
 * Draw in `body` the arguments a card asks about, nested values opened and
 * numbers and empty values exact, and return the View raw control for the card
 * to place above it.
 *
 * The list leaves out hidden arguments, so the control shows the whole call. Null
 * when no list was drawn: with no arguments, or with every one hidden, `body`
 * holds the exact text itself. `written` is applied to each key and string of the
 * call, and to the exact text; by default it spells out control characters.
 */
export function fillAskedArguments(
  body: HTMLElement,
  args: Readonly<Record<string, unknown>>,
  strings: PayloadStrings,
  display: PayloadDisplay = {},
  written: (text: string) => string = escapeControls,
): HTMLButtonElement | null {
  const json = JSON.stringify(args, null, 2);
  const raw = written(json);
  const asked: PayloadDisplay = { ...display, nested: "expand", exact: true };
  // From the JSON that is sent: a view can post a Date or a boxed number, which has no keys to list.
  const list = renderReadablePayload(JSON.parse(json), strings, asked, written);
  if (list === null || list.childElementCount === 0) {
    body.textContent = raw;
    return null;
  }
  return rawPayloadToggle(body, list, raw, strings);
}
