import type { PayloadStrings } from "./payload_strings.js";

/**
 * Put `list`, a readable payload, in `body` and return the View raw control that
 * swaps it for `raw`, the exact text, and back. The caller places the control.
 *
 * `data-formatted` on `body` says the list is shown, which the shadow CSS reads
 * to relax the preformatted whitespace raw text needs.
 */
export function rawPayloadToggle(
  body: HTMLElement,
  list: HTMLElement,
  raw: string,
  strings: PayloadStrings,
): HTMLButtonElement {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "tool-call-raw-toggle";
  toggle.setAttribute("part", "tool-card-raw-toggle");
  const show = (showRaw: boolean): void => {
    toggle.setAttribute("aria-pressed", String(showRaw));
    toggle.textContent = showRaw ? strings.toolPayloadHideRaw : strings.toolPayloadViewRaw;
    if (showRaw) {
      body.removeAttribute("data-formatted");
      body.textContent = raw;
      return;
    }
    body.setAttribute("data-formatted", "true");
    body.replaceChildren(list);
  };
  show(false);
  toggle.addEventListener("click", () => show(toggle.getAttribute("aria-pressed") !== "true"));
  return toggle;
}
