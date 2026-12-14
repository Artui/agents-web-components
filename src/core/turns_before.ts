import type { Message } from "@ag-ui/core";

/**
 * The messages of `conversation` that come before `own`, a client's own part of it.
 *
 * All of them when the conversation does not hold that part yet, and none when `own` is already
 * the whole of it, so `[...turnsBefore(all, own), ...own]` never says a turn twice.
 */
export function turnsBefore(
  conversation: readonly Message[],
  own: readonly Message[],
): readonly Message[] {
  const start = conversation.findIndex((message) => message.id === own[0]?.id);
  return start === -1 ? conversation : conversation.slice(0, start);
}
