import type { ToolPayload, ToolPayloadFormatter } from "./tool_call_card.js";

/**
 * Let the host's formatter fill `body`, and say whether it did; `null` declines.
 *
 * A formatter that throws on arguments is logged and counts as declining. A tool card draws
 * them before anyone is asked, so a throw there would leave no card to read the call on or
 * to ask from. On a result it throws on.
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
    if (payload.kind !== "arguments") {
      throw error;
    }
    console.error("ag-ui-chat: formatToolPayload failed on the arguments of a call", error);
    return false;
  }
}
