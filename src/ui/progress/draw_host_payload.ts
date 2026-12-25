import type { ToolPayload, ToolPayloadFormatter } from "./tool_call_card.js";

/**
 * Let the host's formatter fill `body`, and say whether it did; `null` declines.
 *
 * A formatter that throws is logged and counts as declining, so the built-in drawing follows:
 * a throw would leave a person no card to read or answer the call on, or hide its result.
 * `written` is applied to a returned string, never to what is in a returned node.
 */
export function drawHostPayload(
  body: HTMLElement,
  format: ToolPayloadFormatter,
  payload: ToolPayload,
  written: (text: string) => string = (text) => text,
): boolean {
  try {
    const drawn = format(payload) ?? null;
    if (drawn === null) {
      return false;
    }
    body.replaceChildren(typeof drawn === "string" ? written(drawn) : drawn);
    return true;
  } catch (error) {
    console.error(`ag-ui-chat: formatToolPayload failed on the ${payload.kind} of a call`, error);
    return false;
  }
}
