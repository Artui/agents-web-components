/** A comment or CDATA section's two ends, a tag with all up to its `>`, or markup that opens nothing. */
const MARKUP =
  /<!--|-->|<!\[CDATA\[|\]\]>|<(\/?)([A-Za-z][^\t\n\f\r />]*)([^>]*)|<(?:[!?]|\/(?![A-Za-z]))[^>]*/g;

/** Attributes whose quotes are all closed, so the `>` after them does end the tag. */
const WHOLE_ATTRIBUTES =
  /^(?:[\t\n\f\r ]+[^\t\n\f\r "'>/=]+(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\t\n\f\r "'=<>`]+))?)*[\t\n\f\r ]*\/?$/;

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

/** What a browser reads as text, by its first characters, and the characters that end it. */
const SECTION_ENDS: Readonly<Record<string, string>> = { "<!--": "-->", "<![CDATA[": "]]>" };

/** An entry on the stack that no closing tag names. */
const NEVER_CLOSED = "";

/**
 * Whether a browser could hold more than `limit` elements open at once while it reads `html`.
 *
 * It reads the string once and errs towards more: a closing tag counts only when it names the
 * innermost open element, and one inside a comment, an attribute or a `<style>` never does. A
 * `<template>` counts for good, closed or not, because the sanitiser's walk is quadratic in them.
 */
export function nestsDeeperThan(html: string, limit: number): boolean {
  const open: string[] = [];
  let foreign = false;
  for (const [markup, slash, tag, attributes = ""] of html.matchAll(MARKUP)) {
    const top = open.at(-1);
    // HTML folds the case of ASCII letters alone, and `toLowerCase` also folds the Kelvin sign.
    const name = tag?.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
    foreign ||= name === "svg" || name === "math";
    if (name === undefined) {
      if (markup in SECTION_ENDS) {
        open.push(markup);
      } else if (top !== undefined && SECTION_ENDS[top] === markup) {
        open.pop();
      }
    } else if (!WHOLE_ATTRIBUTES.test(attributes)) {
      // The tag may go on past its first `>`, and what follows be inside a quote.
      open.push(NEVER_CLOSED);
    } else if (slash === "/") {
      if (name === top) {
        open.pop();
      }
    } else if (
      !EMPTY.has(name) &&
      (foreign || !EMPTY_OUTSIDE_SVG.has(name)) &&
      !(name === top && CLOSED_BY_NEXT.has(name))
    ) {
      open.push(name === "template" ? NEVER_CLOSED : name);
    }
    if (open.length > limit) {
      return true;
    }
  }
  return false;
}
