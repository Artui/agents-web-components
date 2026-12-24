import type { MentionQuery } from "./mention_query.js";
import type { MentionTrigger } from "./mention_trigger.js";

/** The longest text searched for: a pasted address or token is no name being typed. */
const QUERY_MAX = 100;

/** What a trigger may follow, beside the start of the text: whitespace or an opening bracket. */
const OPENING = /[\s\p{Ps}]/u;

/**
 * The mention being typed at the end of `before`, the text up to the caret, or
 * `null` when there is none. It runs from the last trigger that starts a word,
 * and whitespace ends it: `a@b.com` and `# Heading` are no mentions.
 */
export function findMentionQuery(
  before: string,
  triggers: readonly MentionTrigger[],
): MentionQuery | null {
  for (let start = before.length - 1; start >= 0; start -= 1) {
    if (/\s/.test(before.charAt(start))) {
      return null;
    }
    // A trigger is one code point, which for an emoji is two units of the string.
    const trigger = triggers.find((each) => before.startsWith(each.trigger, start));
    const from = start + (trigger?.trigger.length ?? 1);
    if (before.length - from > QUERY_MAX) {
      return null;
    }
    if (trigger !== undefined && (start === 0 || OPENING.test(before.charAt(start - 1)))) {
      return { trigger, start, text: before.slice(from) };
    }
  }
  return null;
}
