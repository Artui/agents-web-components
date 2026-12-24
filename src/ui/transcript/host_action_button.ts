import DOMPurify from "dompurify";
import type { MessageAction } from "../../core/message_action.js";
import { messageActionButton } from "./message_action_button.js";
import { setLabel } from "./utils.js";

/**
 * Build the button for one of the host's own actions.
 *
 * With an icon that survives sanitising it is drawn like a built-in action:
 * icon-only, named by `label` on every channel. Without one the label is also
 * the button's visible text.
 *
 * `host` on the class marks it as the host's, so the element can tell its own
 * controls from these without reading ids a host chose.
 */
export function hostActionButton(action: MessageAction): HTMLButtonElement {
  const icon = action.icon === undefined ? null : sanitisedIcon(action.icon);
  if (icon !== null) {
    const button = messageActionButton(action.id, action.label, "");
    button.classList.add("message-action--host");
    button.querySelector(".message-action-icon")?.append(icon);
    return button;
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = `message-action message-action--${action.id} message-action--host`;
  button.setAttribute("part", `message-action message-action-${action.id}`);
  // Every channel, the drawn tooltip included: without its text it draws an empty pill on hover.
  setLabel(button, action.label);
  const text = document.createElement("span");
  text.className = "message-action-label";
  text.setAttribute("part", `message-action-label message-action-label-${action.id}`);
  text.textContent = action.label;
  button.appendChild(text);
  return button;
}

/**
 * The host's SVG icon, sanitised, or `null` when nothing of it is an `<svg>`.
 *
 * A fresh DOMPurify instance per icon rather than the markdown sanitiser: that
 * one's allow-list has no SVG tags and would strip every icon, and the package's
 * default export is a singleton a host page may have hooked. The SVG profile
 * keeps shapes and drops scripts, event handlers and foreign content.
 *
 * A fragment rather than a string, so what is inserted is the tree DOMPurify
 * approved, never a re-parse of its output.
 */
function sanitisedIcon(markup: string): SVGSVGElement | null {
  const fragment = DOMPurify().sanitize(markup, {
    USE_PROFILES: { svg: true },
    RETURN_DOM_FRAGMENT: true,
  });
  const svg = fragment?.querySelector("svg") ?? null;
  if (svg === null) {
    return null;
  }
  // The built-in glyphs' class, which sizes the icon to its holder.
  svg.setAttribute("class", "glyph");
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
