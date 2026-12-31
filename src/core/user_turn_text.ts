import { prettifyToolName } from "../ui/progress/prettify_tool_name.js";
import { pressedLabel } from "../ui/transcript/pressed_label.js";
import { surfaceActionOf } from "./surface_action_turn.js";

/**
 * A user turn's text as a person reads it, or `""` when it has none: what was
 * typed, and of an action on an A2UI surface its message, else the label of what
 * was pressed, else its name in words, never the JSON sent with it.
 *
 * The label is read off the surfaces in `drawn`, so only a caller with the
 * transcript at hand has it.
 */
export function userTurnText(
  message: { readonly id?: unknown; readonly name?: unknown; readonly content?: unknown },
  drawn?: ParentNode,
): string {
  if (typeof message.content !== "string") {
    return "";
  }
  const action = surfaceActionOf(message);
  if (action === null) {
    return message.content;
  }
  if (action.userMessage.trim() !== "") {
    return action.userMessage;
  }
  return (drawn && pressedLabel(action, drawn)) || prettifyToolName(action.name);
}
