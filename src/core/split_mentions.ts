import type { MentionRef } from "./mention.js";

/**
 * `content` cut at every place a mention's text stands in it: the even entries
 * are the plain text between, the odd ones the mentions, and joined they are
 * `content` again.
 *
 * The longest text wins where several start at one place, so `@Ana` is not
 * found inside `@Ana Silva` when both were chosen.
 */
export function splitMentions(content: string, mentions: readonly MentionRef[]): string[] {
  const texts = mentions.map(({ text }) => text).filter((text) => text !== "");
  if (texts.length === 0) {
    return [content];
  }
  const pattern = texts
    .sort((a, b) => b.length - a.length)
    .map((text) => text.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"))
    .join("|");
  return content.split(new RegExp(`(${pattern})`));
}
