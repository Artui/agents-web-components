import type { Message } from "@ag-ui/core";
import { markdownToText } from "../ui/history/markdown_to_text.js";
import { userTurnText } from "./user_turn_text.js";
import { truncate } from "./utils.js";

// Raw text kept for a preview: the drawer strips it first, then cuts to what it draws.
const PREVIEW_SOURCE_LIMIT = 1000;

/** A preview source: the latest person or agent message with text, as typed, so the drawer strips it once. */
export function derivePreview(messages: readonly Message[]): string {
  for (const message of [...messages].reverse()) {
    // A tool's raw answer or a system note is not something either side said.
    if (message.role !== "user" && message.role !== "assistant") {
      continue;
    }
    // Trimmed only: collapsing the newlines first would lose the block syntax.
    const text = userTurnText(message).trim();
    if (markdownToText(text) !== "") {
      return truncate(text, PREVIEW_SOURCE_LIMIT);
    }
  }
  return "";
}
