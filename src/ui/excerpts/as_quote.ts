/**
 * Reading a text selection out of the shadow tree, and shaping it for the
 * composer.
 *
 * Selection is the one DOM API shadow encapsulation genuinely broke, and it
 * broke it in two different directions. WebKit rescopes a selection made inside
 * a shadow tree to the **host** element, so `document.getSelection()` reports
 * the whole widget and none of the words; Chromium exposes the shadow nodes
 * directly, so the same call reports exactly the words. `getComposedRanges` is
 * the settled answer to both -- it hands back real endpoints for each shadow
 * root it is *given permission to see* -- but it is recent enough that the
 * direct read has to stay behind it.
 */

/**
 * The longest quotation put into the composer, in characters.
 *
 * A cap rather than no cap because the point of a quotation is to say *which*
 * part of an answer the next question is about. Select-all-then-quote is a
 * gesture the transcript already answers -- it is the whole conversation, which
 * the model has -- and pasting it back costs the user tokens to say nothing.
 */
export const MAX_QUOTE_CHARS = 500;

/**
 * Wrap `text` as a markdown blockquote, ready to be followed by a question.
 *
 * Markdown rather than a bespoke fence because the transcript renders markdown
 * and the server reads markdown: a quotation that survives both ends without a
 * convention to agree on first. The trailing blank line is what leaves the
 * caret on a fresh paragraph, which is the whole point of quoting into a
 * composer rather than sending straight away.
 */
export function asQuote(text: string): string {
  const lines = tidy(text);
  if (lines.length === 0) {
    return "";
  }
  const capped = cap(lines.join("\n"));
  const quoted = capped
    .split("\n")
    // `trimEnd` so a blank line inside the selection becomes a bare ">" rather
    // than "> " -- trailing whitespace markdown treats as a line break.
    .map((line) => `> ${line}`.trimEnd())
    .join("\n");
  return `${quoted}\n\n`;
}

/**
 * The selection's lines, with the *markup's* whitespace taken back out.
 *
 * A selection crossing block elements carries the source's own layout with it:
 * every newline and every run of indentation between one element and the next
 * is a text node like any other. Quoting a form as marked up produced twenty-
 * four lines of which twelve were a bare ">", the rest indented by wherever
 * they happened to sit in the HTML. That is not a quotation of anything.
 *
 * Two rules, and deliberately only two. Runs of blank lines collapse to one,
 * because the gap between two blocks is one gap however it was written. And the
 * indentation every line shares is removed, not each line's own -- a quotation
 * from a code block keeps its shape, which trimming each line would flatten.
 */
function tidy(text: string): readonly string[] {
  const lines = text.split(/\r\n?|\n/).map((line) => line.trimEnd());
  const indents = lines.filter((line) => line !== "").map(indentOf);
  const shared = indents.length === 0 ? 0 : Math.min(...indents);
  const kept: string[] = [];
  for (const line of lines) {
    const dedented = line.slice(shared);
    // No leading blank lines, and never two in a row.
    if (dedented === "" && (kept.length === 0 || kept[kept.length - 1] === "")) {
      continue;
    }
    kept.push(dedented);
  }
  while (kept[kept.length - 1] === "") {
    kept.pop();
  }
  return kept;
}

/** How many spaces of indentation `line` opens with. */
function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/** `text`, cut to {@link MAX_QUOTE_CHARS} if it runs past it. */
function cap(text: string): string {
  return text.length > MAX_QUOTE_CHARS ? `${text.slice(0, MAX_QUOTE_CHARS).trimEnd()}...` : text;
}
