import type { UiStrings } from "../ui_strings.js";
import { existingBar } from "./utils.js";

/**
 * The empty action row on `bubble`, created if it has none yet.
 *
 * Shared so a bubble that wants *only* Retry -- a failed run, which has nothing
 * worth copying and nothing to rate -- gets the same row, the same part name
 * and the same accessible grouping as every other message, rather than a
 * second thing that looks like one.
 */
export function messageActionBar(bubble: HTMLElement, strings: UiStrings): HTMLElement {
  const existing = existingBar(bubble);
  if (existing !== null) {
    return existing;
  }
  const bar = document.createElement("div");
  bar.className = "message-actions";
  bar.setAttribute("part", "message-actions");
  // A group rather than a toolbar: these are independent actions on the message
  // above, not a set the user arrows between.
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", strings.messageActions);
  // A **sibling**, never a child. Inside the bubble the buttons join its
  // `textContent`, which is what Copy reads, what history persists and what
  // every existing assertion about a message's text compares against -- so an
  // answer would be copied back with the glyphs of the buttons that copied it.
  // The bubble must therefore already be in the tree when this is called.
  bubble.after(bar);
  return bar;
}
