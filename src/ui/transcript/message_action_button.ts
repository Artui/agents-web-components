import { setLabel } from "./utils.js";

/**
 * Build one action button, labelled for screen readers rather than by glyph.
 *
 * `icon` is icon markup rather than a text glyph: the copy mark in particular
 * has no font behind it on most systems.
 *
 * The label is carried three ways, and each has a reader the others miss:
 * `aria-label` for assistive technology, `title` for the browser's own
 * tooltip, and `data-tooltip` for the one this component draws. The last is
 * not redundant with the second -- a `title` never appears on keyboard focus,
 * so without it a keyboard user has no way to see what the control does.
 *
 * The icon sits in its own part, so a host can restyle or replace it. A slot
 * would be the better channel and cannot be used here: these repeat once per
 * message, and a named slot can only be filled once.
 */
export function messageActionButton(
  modifier: string,
  label: string,
  icon: string,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `message-action message-action--${modifier}`;
  button.setAttribute("part", `message-action message-action-${modifier}`);
  setLabel(button, label);
  const holder = document.createElement("span");
  holder.className = "message-action-icon";
  holder.setAttribute("part", `message-action-icon message-action-icon-${modifier}`);
  holder.setAttribute("aria-hidden", "true");
  // Author-written markup from constants, never message content.
  holder.innerHTML = icon;
  button.appendChild(holder);
  return button;
}
