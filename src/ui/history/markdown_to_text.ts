import { Marked, type Token, type Tokens } from "marked";

// The transcript's options, so a preview reads what the message draws.
const parser = new Marked({ gfm: true, breaks: true });

/**
 * One line of plain text from markdown, for a thread preview: links keep their
 * text, code keeps its content, images drop, and raw HTML stays as typed since
 * the caller draws it as text. A text nested too deeply to read comes back as typed.
 */
export function markdownToText(markdown: string): string {
  return read(markdown).replace(/\s+/g, " ").trim();
}

/** The parser and {@link textOf} both recurse once per nesting level, and overflow on a deep text. */
function read(markdown: string): string {
  try {
    return blocks(parser.lexer(markdown));
  } catch {
    return markdown;
  }
}

// Siblings that are blocks need a space between them; inline ones must not get one.
function blocks(tokens: readonly Token[]): string {
  return tokens.map(textOf).join(" ");
}

function inline(tokens: readonly Token[]): string {
  return tokens.map(textOf).join("");
}

function textOf(token: Token): string {
  switch (token.type) {
    case "image":
    case "checkbox":
    case "def":
    case "hr":
      return "";
    case "br":
    case "space":
      return " ";
    case "list":
      return blocks((token as Tokens.List).items);
    case "list_item":
    case "blockquote":
      return blocks((token as Tokens.Blockquote).tokens);
    case "table": {
      const { header, rows } = token as Tokens.Table;
      return [header, ...rows]
        .flat()
        .map((cell) => inline(cell.tokens))
        .join(" ");
    }
    default: {
      const { tokens, text } = token as Tokens.Generic;
      return tokens === undefined ? String(text) : inline(tokens);
    }
  }
}
