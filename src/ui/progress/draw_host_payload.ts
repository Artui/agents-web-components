import type { ToolPayload, ToolPayloadFormatter } from "./tool_call_card.js";

/**
 * Let the host's formatter fill `body`, and say whether it did; `null` declines.
 *
 * On a call a person is asked about, a formatter that throws is logged and counts as
 * declining, so that they can still read the call and answer. Elsewhere it throws on.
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
    if (payload.kind !== "arguments" || payload.asked !== true) {
      throw error;
    }
    console.error("ag-ui-chat: formatToolPayload failed on a call to be approved", error);
    return false;
  }
}
