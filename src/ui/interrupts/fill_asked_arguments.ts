import { drawHostPayload } from "../progress/draw_host_payload.js";
import { markPayload } from "../progress/mark_payload.js";
import type { PayloadStrings } from "../progress/payload_strings.js";
import { rawPayloadToggle } from "../progress/raw_payload_toggle.js";
import { type PayloadDisplay, renderReadablePayload } from "../progress/readable_payload.js";
import type { ToolPayloadFormatter, ToolPayloadSource } from "../progress/tool_call_card.js";
import { escapeControls } from "./escape_controls.js";

/** The call a card asks about, and how that card draws it. */
export interface AskedArguments {
  readonly toolName: string;
  readonly args: Readonly<Record<string, unknown>>;
  /** Who makes the call, when that is not the agent. */
  readonly source?: ToolPayloadSource;
  /** The View raw control's own part on this card, beside the tool card's. */
  readonly rawPart: string;
  readonly display?: PayloadDisplay | undefined;
  /** The host's formatter, asked before the list is drawn. */
  readonly format?: ToolPayloadFormatter | undefined;
  /** Applied to each key and string of the call, to the exact text and to a string the host returns. */
  readonly written?: (text: string) => string;
}

/**
 * Draw in `body` the arguments a card asks about, as the host's formatter does or
 * else as a list with nested values opened and numbers and empty values exact, and
 * return the View raw control for the card to place above it.
 *
 * Either may leave something out, so the control shows the whole call. Null when
 * `body` holds the exact text itself: with no arguments, which the host is not asked
 * about, or with every one hidden. `written` spells out control characters by default.
 */
export function fillAskedArguments(
  body: HTMLElement,
  strings: PayloadStrings,
  asked: AskedArguments,
): HTMLButtonElement | null {
  const { toolName, source, format, rawPart, written = escapeControls } = asked;
  const json = JSON.stringify(asked.args, null, 2);
  const raw = written(json);
  // From the JSON that is sent: a view can post a Date or a boxed number, which has no keys to
  // list. A copy too, so that a formatter which changes it does not change the call.
  const args = (): Record<string, unknown> => JSON.parse(json);
  const payload = {
    kind: "arguments" as const,
    toolName,
    args: args(),
    asked: true as const,
    ...(source === undefined ? {} : { source }),
  };
  const hostDrew =
    format !== undefined &&
    Object.keys(payload.args).length > 0 &&
    drawHostPayload(body, format, payload, written);
  if (!hostDrew) {
    const display: PayloadDisplay = { ...asked.display, nested: "expand", exact: true };
    const list = renderReadablePayload(args(), strings, display, written);
    if (list === null || list.childElementCount === 0) {
      body.textContent = raw;
      markPayload(body, false);
      return null;
    }
    body.replaceChildren(list);
  }
  return rawPayloadToggle(body, raw, strings, rawPart);
}
