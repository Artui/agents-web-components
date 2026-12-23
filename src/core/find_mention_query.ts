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
    const character = before.charAt(start);
    if (/\s/.test(character) || before.length - start > QUERY_MAX + 1) {
      return null;
    }
    const trigger = triggers.find((each) => each.trigger === character);
    if (trigger !== undefined && (start === 0 || OPENING.test(before.charAt(start - 1)))) {
      return { trigger, start, text: before.slice(start + 1) };
    }
  }
  return null;
}
