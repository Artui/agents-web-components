import type { MentionRef } from "./mention.js";
import { splitMentions } from "./split_mentions.js";

/**
 * The `mentions` whose text still stands in `content`, which are the ones a
 * message carries: one that was edited or removed is plain text again.
 */
export function standingMentions(
  content: string,
  mentions: readonly MentionRef[],
): readonly MentionRef[] {
  const standing = new Set(splitMentions(content, mentions).filter((_, index) => index % 2 === 1));
  return mentions.filter(({ text }) => standing.has(text));
}
