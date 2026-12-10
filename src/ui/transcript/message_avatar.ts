import type { MessageRole } from "../../core/message_role.js";

/**
 * A copy of the host's `user-avatar` or `assistant-avatar` node, to stand
 * beside one message, or `null` when the host slotted none -- so a host that
 * sets no avatar gets no element and no layout change.
 *
 * Cloned per message, never moved: the host's node stays where it was (no
 * slot projects it, so it is never drawn itself). The copy loses its `slot`
 * and every `id`, which would otherwise repeat once per message.
 */
export function messageAvatar(host: HTMLElement, role: MessageRole): HTMLElement | null {
  const source = host.querySelector(`:scope > [slot="${role}-avatar"]`);
  if (source === null) {
    return null;
  }
  const copy = source.cloneNode(true) as Element;
  copy.removeAttribute("slot");
  for (const node of [copy, ...copy.querySelectorAll("[id]")]) {
    node.removeAttribute("id");
  }
  const avatar = document.createElement("div");
  avatar.className = `message-avatar message-avatar--${role}`;
  avatar.setAttribute("part", `avatar avatar-${role}`);
  // The same picture beside every message says nothing new to a screen reader.
  avatar.setAttribute("aria-hidden", "true");
  avatar.append(copy);
  return avatar;
}
