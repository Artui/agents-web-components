import type { Message } from "@ag-ui/core";
import { prettifyToolName } from "../ui/progress/prettify_tool_name.js";
import { truncate } from "./utils.js";

const TITLE_LIMIT = 60;
// A message that is one skill's name and nothing else, as a server-resolved skill sends.
const SKILL_TOKEN = /^\/([A-Za-z0-9][\w.-]*)$/;

/**
 * A thread's title from its first user message, collapsed and truncated, or `""`
 * when no user message has text.
 *
 * A first message that is exactly a skill's `/token` is named rather than
 * quoted: `skillTitle(token)` when it knows the skill, else the token in words
 * (`/summarize_draw` reads "Summarize draw").
 */
export function threadTitleFrom(
  messages: readonly Message[],
  skillTitle: (name: string) => string | undefined = () => undefined,
): string {
  for (const message of messages) {
    if (message.role === "user") {
      const text = cleanText(message.content);
      if (text !== "") {
        const token = SKILL_TOKEN.exec(text)?.[1];
        const named = token === undefined ? text : (skillTitle(token) ?? prettifyToolName(token));
        return truncate(named, TITLE_LIMIT);
      }
    }
  }
  return "";
}

/** Whitespace-collapsed message text, or `""` for non-string content. */
function cleanText(content: unknown): string {
  return typeof content === "string" ? content.replace(/\s+/g, " ").trim() : "";
}
