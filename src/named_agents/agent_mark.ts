import type { NamedAgent } from "./types.js";

/**
 * The place of the page's own mark or picture of an agent: a child of the element in the slot
 * `named-agent-mark-<agent id>`. Empty, it takes no room.
 */
export function agentMark({ id }: NamedAgent): HTMLElement {
  const slot = document.createElement("slot");
  slot.name = `named-agent-mark-${id}`;
  slot.className = "named-agent-mark";
  return slot;
}
