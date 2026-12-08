// The build-time CSS shrink for the `*_styles.ts` modules, kept apart from
// esbuild.config.mjs so it can be tested without a build.
//
// Every stylesheet is a template literal. Its comments are the stylesheet's
// documentation and stay in the source; the build drops them, and collapses
// each run of whitespace to one space, inside every template literal of the
// module. Nothing is ever deleted outright: a run becomes one space rather
// than nothing, because whitespace is a descendant combinator and ends a CSS
// hex escape, and a comment counts as part of the run, so `a/**/b` cannot
// become `ab`. Quoted CSS strings are copied untouched, so a `content:` value
// or a font name keeps its spacing.

/** One `${...}` hole stands in as this, numbered, while the literal is rewritten. */
const MASK_OPEN = "\uE000";
const MASK_CLOSE = "\uE001";
const MASK = /\uE000(\d+)\uE001/g;

/**
 * Drop the comments from CSS text and collapse each whitespace run to one
 * space, leaving quoted strings and escapes as they are. Undefined when a
 * comment opens without closing or closes without opening: the sheet is
 * joined from several literals, so such a comment spans a join, and only the
 * joined text says where it ends. Undefined too when a backslash outside a
 * string is followed, past any hex digits, by whitespace: the text is
 * TypeScript source, where a doubled backslash is one, and a CSS escape eats a
 * single whitespace character, so collapsing the run could eat a combinator.
 *
 * @param {string} css
 * @returns {string | undefined}
 */
function shrinkCss(css) {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      const end = endOfCssString(css, i);
      out += css.slice(i, end);
      i = end;
    } else if (ch === "\\") {
      let end = i + 2;
      while (/[0-9a-f]/i.test(css[end] ?? "")) {
        end += 1;
      }
      if (isSpace(css[end])) {
        return undefined;
      }
      out += css.slice(i, i + 2);
      i += 2;
    } else if (css.startsWith("*/", i)) {
      return undefined;
    } else if (isSpace(ch) || css.startsWith("/*", i)) {
      i = endOfGap(css, i);
      if (i === -1) {
        return undefined;
      }
      out += " ";
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/**
 * The index just past the quoted CSS string opening at `start`: its closing
 * quote, or the newline or end of text that ends an unterminated one.
 *
 * @param {string} css
 * @param {number} start
 * @returns {number}
 */
function endOfCssString(css, start) {
  const quote = css[start];
  let i = start + 1;
  while (i < css.length && css[i] !== quote && css[i] !== "\n") {
    i += css[i] === "\\" ? 2 : 1;
  }
  return Math.min(i + 1, css.length);
}

/**
 * The index just past the run of whitespace and comments starting at `start`,
 * or -1 when a comment in it never closes.
 *
 * @param {string} css
 * @param {number} start
 * @returns {number}
 */
function endOfGap(css, start) {
  let i = start;
  for (;;) {
    if (isSpace(css[i])) {
      i += 1;
    } else if (css.startsWith("/*", i)) {
      const close = css.indexOf("*/", i + 2);
      if (close === -1) {
        return -1;
      }
      i = close + 2;
    } else {
      return i;
    }
  }
}

/**
 * @param {string | undefined} ch
 * @returns {boolean}
 */
function isSpace(ch) {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

/**
 * Shrink the CSS in one template literal's body (the text between its
 * backticks), keeping every `${...}` hole verbatim. `holes` are the holes'
 * `[start, end)` spans within `body`, in order. The holes are masked while the
 * text is rewritten and restored after. Only a comment can drop a mask, so
 * if any is missing, a comment swallowed that hole and the body is returned
 * as it was; so is a body with a comment left open or closed from elsewhere.
 *
 * @param {string} body
 * @param {[number, number][]} [holes]
 * @returns {string}
 */
export function stripCssLiteral(body, holes = []) {
  if (body.includes(MASK_OPEN) || body.includes(MASK_CLOSE)) {
    return body;
  }
  let masked = "";
  let from = 0;
  holes.forEach(([start, end], n) => {
    masked += `${body.slice(from, start)}${MASK_OPEN}${n}${MASK_CLOSE}`;
    from = end;
  });
  masked += body.slice(from);
  const shrunk = shrinkCss(masked);
  if (shrunk === undefined || shrunk.split(MASK_OPEN).length - 1 !== holes.length) {
    return body;
  }
  return shrunk.replace(MASK, (_, n) => {
    const [start, end] = holes[Number(n)] ?? [0, 0];
    return body.slice(start, end);
  });
}

/**
 * Rewrite every template literal in a module's source with
 * `stripCssLiteral`, leaving the code around them, its comments and its other
 * strings untouched. A literal nested inside another's hole is part of that
 * hole and is kept verbatim. Throws on a literal, string or hole that never
 * closes, so a source this scanner misreads fails the build rather than
 * shipping a mangled sheet.
 *
 * @param {string} source
 * @returns {string}
 */
export function stripCssLiterals(source) {
  let out = "";
  let from = 0;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "`") {
      const { end, holes } = scanTemplate(source, i);
      const body = source.slice(i + 1, end - 1);
      const local = holes.map(([start, stop]) => [start - i - 1, stop - i - 1]);
      out += `${source.slice(from, i + 1)}${stripCssLiteral(body, /** @type {[number, number][]} */ (local))}\``;
      from = end;
      i = end;
    } else {
      i = skipToken(source, i);
    }
  }
  return out + source.slice(from);
}

/**
 * The index just past the code token at `start` when it is a comment or a
 * quoted string, or `start + 1` for any other character.
 *
 * @param {string} source
 * @param {number} start
 * @returns {number}
 */
function skipToken(source, start) {
  const ch = source[start];
  if (source.startsWith("//", start)) {
    const newline = source.indexOf("\n", start);
    return newline === -1 ? source.length : newline + 1;
  }
  if (source.startsWith("/*", start)) {
    const close = source.indexOf("*/", start + 2);
    return close === -1 ? unterminated("comment") : close + 2;
  }
  if (ch === '"' || ch === "'") {
    let i = start + 1;
    while (i < source.length && source[i] !== ch && source[i] !== "\n") {
      i += source[i] === "\\" ? 2 : 1;
    }
    return source[i] === ch ? i + 1 : unterminated("string");
  }
  return start + 1;
}

/**
 * The template literal opening at `start`: the index just past its closing
 * backtick, and the `[start, end)` span of each of its holes, in `source`.
 *
 * @param {string} source
 * @param {number} start
 * @returns {{ end: number, holes: [number, number][] }}
 */
function scanTemplate(source, start) {
  /** @type {[number, number][]} */
  const holes = [];
  let i = start + 1;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\") {
      i += 2;
    } else if (ch === "`") {
      return { end: i + 1, holes };
    } else if (source.startsWith("${", i)) {
      const end = scanHole(source, i + 2);
      holes.push([i, end]);
      i = end;
    } else {
      i += 1;
    }
  }
  return unterminated("template literal");
}

/**
 * The index just past the brace that closes a hole whose code starts at
 * `start`, reading nested braces, strings, comments and literals as code.
 *
 * @param {string} source
 * @param {number} start
 * @returns {number}
 */
function scanHole(source, start) {
  let depth = 0;
  let i = start;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "`") {
      i = scanTemplate(source, i).end;
    } else if (ch === "{") {
      depth += 1;
      i += 1;
    } else if (ch === "}") {
      if (depth === 0) {
        return i + 1;
      }
      depth -= 1;
      i += 1;
    } else {
      i = skipToken(source, i);
    }
  }
  return unterminated("template hole");
}

/**
 * @param {string} what
 * @returns {never}
 */
function unterminated(what) {
  throw new Error(`unterminated ${what} in a stylesheet module`);
}
