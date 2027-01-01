import { showLate } from "../busy/show_late.js";

/**
 * Say `text` in the chat's empty region once its conversation has taken a moment to load. In that
 * region, so that whatever is drawn takes its place, and nothing that counts what the transcript
 * holds counts it. Call what it returns when the load ends.
 */
export function showRestoring(chat: HTMLElement, text: string): () => void {
  const place = document.createElement("div");
  place.className = "conversation-loading";
  place.setAttribute("part", "conversation-loading");
  place.setAttribute("role", "status");
  (chat.shadowRoot as ShadowRoot).querySelector(".messages > .empty")?.append(place);
  const loaded = showLate(place, text);
  return () => {
    loaded();
    place.remove();
  };
}
