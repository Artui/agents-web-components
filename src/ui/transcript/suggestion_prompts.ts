/**
 * Most prompts one push may draw.
 *
 * **Keep in step with the server's `MAX_SUGGESTIONS` (django-ag-ui: `agent/suggestions_activity.py`)**, which raises past it. Mirroring is the
 * whole point: this side silently draws no more than its limit and has no
 * channel to report the difference, so a producer that does not know the same
 * number ships suggestions that never appear. That is the hole the chart bounds
 * exist to close, and it was found there by shipping it.
 */
export const MAX_SUGGESTIONS = 4;

/** Longest one prompt may be. Mirrored for the same reason as the count. */
export const MAX_SUGGESTION_CHARS = 120;

/** The `prompts` a `suggestions` activity carries, or `null` when it carries none. */
export function suggestionPrompts(content: unknown): string[] | null {
  if (typeof content !== "object" || content === null) {
    return null;
  }
  const raw = (content as { prompts?: unknown }).prompts;
  if (!Array.isArray(raw)) {
    return null;
  }
  const prompts = raw
    .filter((prompt): prompt is string => typeof prompt === "string")
    .map((prompt) => prompt.trim())
    .filter((prompt) => prompt !== "" && prompt.length <= MAX_SUGGESTION_CHARS)
    .slice(0, MAX_SUGGESTIONS);
  return prompts.length === 0 ? null : prompts;
}
