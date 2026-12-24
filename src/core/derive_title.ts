import type { Message } from "@ag-ui/core";
import { threadTitleFrom } from "./thread_title_from.js";

const DEFAULT_TITLE = "New conversation";

/** The stored title: {@link threadTitleFrom}, or a placeholder for a thread with no user text. */
export function deriveTitle(messages: readonly Message[]): string {
  const title = threadTitleFrom(messages);
  return title === "" ? DEFAULT_TITLE : title;
}
