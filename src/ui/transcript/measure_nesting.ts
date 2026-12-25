/** A comment or CDATA section's two ends, a tag with all up to its `>`, or markup that opens nothing. */
const MARKUP =
  /<!--|-->|<!\[CDATA\[|\]\]>|<(\/?)([A-Za-z][^\t\n\f\r />]*)([^>]*)|<(?:[!?]|\/(?![A-Za-z]))[^>]*/g;

/** What may stand between a tag's name and its `>`, every quote closed. */
const ATTRIBUTES =
  /(?:[\t\n\f\r ]+[^\t\n\f\r "'>/=]+(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\t\n\f\r "'=<>`]+))?)*[\t\n\f\r ]*\/?/
    .source;
const WHOLE_ATTRIBUTES = new RegExp(`^${ATTRIBUTES}$`);

/** Elements whose content a browser reads as text, where a `<` starts no tag. */
const TEXT_ONLY: ReadonlySet<string> = new Set([
  "iframe",
  "noembed",
  "noframes",
  "noscript",
  "plaintext",
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
]);

/** Elements with no content that also end an `<svg>`; the other such elements nest inside one. */
const EMPTY: ReadonlySet<string> = new Set(["br", "embed", "hr", "img", "meta"]);
const EMPTY_OUTSIDE_SVG: ReadonlySet<string> = new Set([
  "area",
  "base",
  "col",
  "input",
  "link",
  "param",
  "source",
  "track",
  "wbr",
]);

/** Elements that the next one of their kind closes. */
const CLOSED_BY_NEXT: ReadonlySet<string> = new Set(["dd", "dt", "li", "p"]);

/**
 * Formatting elements. One still open when its paragraph or item ends is opened again, attributes
 * and all, in each block after it: the HTML standard's "reconstruct the active formatting elements".
 */
const FORMATTING: ReadonlySet<string> = new Set([
  "a",
  "b",
  "big",
  "code",
  "em",
  "font",
  "i",
  "nobr",
  "s",
  "small",
  "strike",
  "strong",
  "tt",
  "u",
]);

/** The most tags alike in name and attributes that a browser opens again. */
const REOPENED_ALIKE = 3;

/** How many characters of a tag cost about as much to copy as one more element. */
const CHARACTERS_PER_ELEMENT = 1_000;

/** What a browser reads as text, by its first characters, and the characters that end it. */
const SECTION_ENDS: Readonly<Record<string, string>> = { "<!--": "-->", "<![CDATA[": "]]>" };

/** The entry for an element that no closing tag is taken to close. */
const NEVER_CLOSED = { name: "", markup: "" } as const;

/** Where a tag ends whose attributes, from `from` on, hold a `>` in quotes; else `null`. */
function quotedTagEnd(html: string, from: number): number | null {
  const attributes = new RegExp(`${ATTRIBUTES}(?=>)`, "y");
  attributes.lastIndex = from;
  return attributes.test(html) ? attributes.lastIndex : null;
}

/** What a browser may have to do to nest some HTML, at the most. */
export interface Nesting {
  /** The most elements open at once. */
  readonly open: number;
  /**
   * For each tag, the square of how many formatting elements it could make the browser open again,
   * added up. The square, because each is looked for among all that are open.
   */
  readonly reopening: number;
}

/** What opening a tag of `length` characters again costs, in elements. */
function weight(length: number): number {
  return 1 + Math.floor(length / CHARACTERS_PER_ELEMENT);
}

/**
 * How deep a browser could nest `html`, and how much it could reopen on the way.
 *
 * It reads the string once and errs towards more: a closing tag counts only when it names the
 * innermost open element, and one inside a comment, an attribute or a `<style>` never does. A
 * `<template>` counts for good, closed or not, because the sanitiser's walk is quadratic in them.
 */
export function measureNesting(html: string): Nesting {
  const stack: { readonly name: string; readonly markup: string }[] = [];
  const alike = new Map<string, number>();
  let foreign = false;
  let unfinished = false;
  let formatting = 0;
  let open = 0;
  let reopening = 0;
  // Whether a browser surely reads the next `<` as markup. A quote is followed past a `>` only
  // then, so that no tag is passed over, and once in doubt this stays so.
  let sure = true;
  const scan = new RegExp(MARKUP);
  for (let found = scan.exec(html); found !== null; found = scan.exec(html)) {
    const { 1: slash, 2: tag, 3: attributes = "", index } = found;
    let { 0: markup } = found;
    let whole = WHOLE_ATTRIBUTES.test(attributes);
    if (sure && !whole) {
      const end = quotedTagEnd(html, scan.lastIndex - attributes.length);
      if (end !== null) {
        markup = html.slice(index, end);
        scan.lastIndex = end;
        whole = true;
      }
    }
    const top = stack.at(-1);
    // HTML folds the case of ASCII letters alone, and `toLowerCase` also folds the Kelvin sign.
    const name = tag?.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
    foreign ||= name === "svg" || name === "math";
    if (name === undefined) {
      if (markup in SECTION_ENDS) {
        sure = false;
        stack.push({ name: markup, markup });
      } else if (top !== undefined && SECTION_ENDS[top.name] === markup) {
        stack.pop();
      }
    } else if (!whole) {
      // The tag may go on past its first `>`, and what follows be inside a quote.
      sure = false;
      stack.push(NEVER_CLOSED);
      if (FORMATTING.has(name)) {
        // Such tags do not overlap, so the text after the first is all they can hold together.
        formatting += unfinished ? 1 : weight(html.length - index);
        unfinished = true;
      }
    } else if (slash === "/") {
      if (name === top?.name) {
        stack.pop();
        const count = alike.get(top.markup);
        if (count !== undefined) {
          alike.set(top.markup, count - 1);
          formatting -= count > REOPENED_ALIKE ? 0 : weight(top.markup.length);
        }
      }
    } else if (
      !EMPTY.has(name) &&
      (foreign || !EMPTY_OUTSIDE_SVG.has(name)) &&
      !(name === top?.name && CLOSED_BY_NEXT.has(name))
    ) {
      stack.push(name === "template" ? NEVER_CLOSED : { name, markup });
      if (FORMATTING.has(name)) {
        const count = (alike.get(markup) ?? 0) + 1;
        alike.set(markup, count);
        formatting += count > REOPENED_ALIKE ? 0 : weight(markup.length);
      }
    }
    sure &&= !TEXT_ONLY.has(name ?? "");
    open = Math.max(open, stack.length);
    reopening += formatting ** 2;
  }
  return { open, reopening };
}
