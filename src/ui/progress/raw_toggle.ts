import type { PayloadStrings } from "./payload_strings.js";

/**
 * The View raw control: a press asks `show` for the exact text, and the next for what was read.
 * `part` names it a second time, for the card that asks about a call.
 */
export function rawToggle(
  strings: Pick<PayloadStrings, "toolPayloadViewRaw" | "toolPayloadHideRaw">,
  part: string | undefined,
  show: (raw: boolean) => void,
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
  };
  label(false);
  toggle.addEventListener("click", () => {
    const raw = toggle.getAttribute("aria-pressed") !== "true";
    show(raw);
    label(raw);
  });
  return toggle;
}
