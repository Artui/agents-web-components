import { markPayload } from "./mark_payload.js";
import type { PayloadStrings } from "./payload_strings.js";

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
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "tool-call-raw-toggle";
  toggle.setAttribute("part", "tool-card-raw-toggle");
  if (part !== undefined) {
    toggle.setAttribute("part", `tool-card-raw-toggle ${part}`);
  }
  const label = (showsRaw: boolean): void => {
    toggle.setAttribute("aria-pressed", String(showsRaw));
    toggle.textContent = showsRaw ? strings.toolPayloadHideRaw : strings.toolPayloadViewRaw;
    markPayload(body, !showsRaw);
  };
  // Kept as nodes, since a host may have drawn them from a fragment, which is empty once placed.
  let read: Node[] = [];
  label(false);
  toggle.addEventListener("click", () => {
    const showRaw = toggle.getAttribute("aria-pressed") !== "true";
    if (showRaw) {
      read = [...body.childNodes];
      body.textContent = raw;
    } else {
      body.replaceChildren(...read);
    }
    label(showRaw);
  });
  return toggle;
}
