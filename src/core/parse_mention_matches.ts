import type { MentionMatch } from "./mention_match.js";

/** The matches in an untrusted answer, without the malformed ones, or `null` when it is no list. */
export function parseMentionMatches(value: unknown): readonly MentionMatch[] | null {
  return Array.isArray(value) ? value.filter(isMentionMatch) : null;
}

/** Whether `value` is a match with a label to put in the text. */
function isMentionMatch(value: unknown): value is MentionMatch {
  const match = Object(value) as Record<string, unknown>;
  return (
    typeof match["id"] === "string" &&
    typeof match["kind"] === "string" &&
    typeof match["label"] === "string" &&
    match["label"].trim() !== "" &&
    ["string", "undefined"].includes(typeof match["description"])
  );
}
