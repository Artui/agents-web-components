import type { MentionRef } from "../../core/mention.js";
import { splitMentions } from "../../core/split_mentions.js";

/**
 * Mark every mention in a user bubble that holds `content` as text.
 *
 * Built from text nodes and elements, never markup: a label is user text. The
 * bubble's text stays `content`, which is what a copy or a quote reads.
 */
export function markMentions(
  bubble: HTMLElement,
  content: string,
  mentions: readonly MentionRef[],
): void {
  const pieces = splitMentions(content, mentions);
  if (pieces.length === 1) {
    return;
  }
  bubble.replaceChildren(
    ...pieces.map((piece, index) => {
      if (index % 2 === 0) {
        return piece;
      }
      const mention = document.createElement("span");
      mention.className = "mention";
      mention.setAttribute("part", "mention");
      // Its own direction, so the trigger character stays before a name that
      // reads the other way from the text around it.
      mention.dir = "auto";
      mention.textContent = piece;
      return mention;
    }),
  );
}
