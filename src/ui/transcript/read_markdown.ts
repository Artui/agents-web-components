import { Lexer, type Token, Tokenizer, type Tokens, type TokensList } from "marked";

/** What going over a line costs beside its characters. All work here is in characters read once. */
const LINE = 50;

/** What looking for emphasis, links and code costs, for each character. */
const INLINE = 5;

/** The bullets a line starts with. */
const BULLETS = /^(?:[-*][ \t]+)+/;

/** What ends a paragraph, and the last line a quote can take in without a `>`. */
const BLANK_LINE = /\n[ \t]*\n/;

/** The start of a list. */
const LIST = /^ {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]/;

/** A line that is neither indented nor an item, and the same after a blank line, which ends a list. */
const BARE_LINE = /\n(?![\s*+-]|\d{1,9}[.)])/g;
const LIST_END = /\n[ \t]*\n(?![\s*+-]|\d{1,9}[.)])/;

/**
 * The most work a text may be to read. Of 3,551 markdown files, 52 MB in all, the most any took was
 * 6.2 million, for a changelog of 812 KB, and none took over 11 for each of its characters.
 *
 * Measured in Chromium, a text just under it is read within 0.35 s, and one over it is given up
 * as soon. Without it, 21 lines of 300 characters in all, each quoted one level less than the
 * line before, took over a second, and each further line doubles that.
 */
const MAX_WORK = 30_000_000;

/** Takes `work` from what is left, and throws once nothing is. */
type Spend = (work: number) => void;

/** The start of `src`, up to the first `end` in it. */
function upTo(end: RegExp, src: string): string {
  const at = src.search(end);
  return at === -1 ? src : src.slice(0, at);
}

/** The work of going once over `src`, line by line. */
function overLines(src: string): number {
  let lines = 1;
  for (let at = src.indexOf("\n"); at !== -1; at = src.indexOf("\n", at + 1)) {
    lines += 1;
  }
  return src.length + lines * LINE;
}

class MeteredTokenizer extends Tokenizer {
  readonly #spend: Spend;
  /** How many characters there are from the blank line after the text being read. */
  #after = 0;

  constructor(spend: Spend) {
    super();
    this.#spend = spend;
  }

  /**
   * A quote reads its lines once for each level, and twice for each line quoted less than the one
   * before: `>>> a`, `>> b`, `> c` is read four times, and every such line doubles it.
   */
  override blockquote(src: string): Tokens.Blockquote | undefined {
    if (/^ {0,3}>/.test(src)) {
      this.#spend(overLines(upTo(BLANK_LINE, src)));
    }
    return super.blockquote(src);
  }

  /**
   * Each bullet of `- - - a` is tried as the start of a rule, `- - -`, which reads to the line's end.
   * An item is copied whole for each line that belongs to it but is not indented under it.
   */
  override list(src: string): Tokens.List | undefined {
    const bullets = BULLETS.exec(src)?.[0].length ?? 0;
    this.#spend(bullets ** 2 / 8);
    if (LIST.test(src)) {
      const list = upTo(LIST_END, src);
      this.#spend(((list.match(BARE_LINE)?.length ?? 0) * list.length) / 256);
    }
    return super.list(src);
  }

  /** At each line of an item's text, the parser looks for a heading's underline up to the blank line. */
  override text(src: string): Tokens.Text | undefined {
    if (this.lexer.state.lastToken?.type !== "text") {
      this.#after = src.length - upTo(BLANK_LINE, src).length;
    }
    this.#spend((src.length - this.#after) / 3);
    return super.text(src);
  }
}

class MeteredLexer extends Lexer {
  readonly #spend: Spend;

  constructor(spend: Spend) {
    super({ gfm: true, breaks: true, tokenizer: new MeteredTokenizer(spend) });
    this.#spend = spend;
  }

  /** Called for the whole text, and for what each item and quote in it holds, before that is read. */
  override blockTokens(src: string, tokens?: Token[], lastParagraphClipped?: boolean): Token[];
  override blockTokens(
    src: string,
    tokens?: TokensList,
    lastParagraphClipped?: boolean,
  ): TokensList;
  override blockTokens(src: string, tokens?: Token[], lastParagraphClipped?: boolean): Token[] {
    this.#spend(overLines(src));
    return super.blockTokens(src, tokens, lastParagraphClipped);
  }

  override inline(src: string, tokens?: Token[]): Token[] {
    this.#spend(src.length * INLINE);
    return super.inline(src, tokens);
  }
}

/**
 * The tokens of a markdown text, as a message and a preview read it. Throws on one that nests past
 * the engine's stack, and on one that takes more than {@link MAX_WORK} to read.
 *
 * The parser reads a nested block again at every level, so its time grows with the depth times the
 * size, or doubles with each line. It counts as it reads because no limit on depth or size alone
 * tells such a text from an answer.
 */
export function readMarkdown(text: string): TokensList {
  let left = MAX_WORK;
  const spend = (work: number): void => {
    left -= work;
    if (left < 0) {
      throw new RangeError("The text takes too long to read");
    }
  };
  return new MeteredLexer(spend).lex(text);
}
