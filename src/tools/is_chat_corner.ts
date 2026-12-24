/** Every corner the panel can be sent to, in the order the schema states them. */
export const CHAT_CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;

/** A corner the panel can be sent to. */
export type ChatCorner = (typeof CHAT_CORNERS)[number];

/** Whether a string names one of the four corners. */
export function isChatCorner(value: string): value is ChatCorner {
  return (CHAT_CORNERS as readonly string[]).includes(value);
}
