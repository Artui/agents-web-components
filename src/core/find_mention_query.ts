import type { MentionQuery } from "./mention_query.js";
import type { MentionTrigger } from "./mention_trigger.js";

/** The longest text searched for: a pasted address or token is no name being typed. */
const QUERY_MAX = 100;

/** What a trigger may follow, beside the start of the text: whitespace or an opening bracket. */
const OPENING = /[\s\p{Ps}]/u;

/** A variation selector or a skin tone, which an emoji picker may add after the emoji it inserts. */
const PICKER_ADDED = /^[\uFE0E\uFE0F\u{1F3FB}-\u{1F3FF}]/u;

/** The most UTF-16 units before the text: two of a trigger and two of what a picker added. */
const PREFIX_MAX = 4;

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
    if (/\s/.test(before.charAt(start)) || before.length - start > PREFIX_MAX + QUERY_MAX) {
      return null;
    }
    // A trigger is one code point, which for an emoji is two units of the string.
    const trigger = triggers.find((each) => before.startsWith(each.trigger, start));
    if (trigger !== undefined && (start === 0 || OPENING.test(before.charAt(start - 1)))) {
      const text = before.slice(start + trigger.trigger.length).replace(PICKER_ADDED, "");
      return text.length > QUERY_MAX ? null : { trigger, start, text };
    }
  }
  return null;
}
