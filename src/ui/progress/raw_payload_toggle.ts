import { markPayload } from "./mark_payload.js";
import type { PayloadStrings } from "./payload_strings.js";
import { rawToggle } from "./raw_toggle.js";

/**
 * Return the View raw control for `body`, which already holds the payload as it is
 * to be read: it swaps that for `raw`, the exact text, and back. The caller places
 * the control. `part` names it a second time, for the card that asks about a call.
 */
export function rawPayloadToggle(
  body: HTMLElement,
  raw: string,
  strings: PayloadStrings,
  part?: string,
): HTMLButtonElement {
  // Kept as nodes, since a host may have drawn them from a fragment, which is empty once placed.
  let read: Node[] = [];
  markPayload(body, true);
  return rawToggle(strings, part, (showRaw) => {
    if (showRaw) {
      read = [...body.childNodes];
      body.textContent = raw;
    } else {
      body.replaceChildren(...read);
    }
    markPayload(body, !showRaw);
  });
}
