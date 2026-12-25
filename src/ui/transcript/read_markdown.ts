import { Lexer, type Token, Tokenizer, type Tokens, type TokensList } from "marked";

/** What going over a line costs beside its characters. All work here is in characters read once. */
const LINE = 50;

/** What looking for emphasis, links and code costs, for each character. */
const INLINE = 5;

/**
 * What a table's cell costs beside its text, one that a row leaves out included: the parser adds it, so
 * a header of 1,500 columns over 1,500 lines of `|` is 2 million cells. Most of it is the page's work.
 * Measured in Chromium, a cell takes 3.4 to 7 microseconds to write out, sanitise and lay out.
 */
const CELL = 200;

/** The bullets and quote marks a line starts with, and of those the bullets a rule is made of. */
const MARKERS = /^(?:(?:[-*+>]|\d{1,9}[.)])[ \t]*)+/;
const BULLETS = /^(?:[-*][ \t]+)+/;

/**
 * Where the parser stops looking for the line of `===` or `---` that makes a heading of the text above
 * it: at one, or where another block starts. A bullet with a tab after it does not stop it, nor do
 * three backticks with another on their line, which are code in a sentence. It also stops at a table
 * and at an HTML tag. Those are left out here, so lines before one are charged for more than they cost.
 */
const TITLE_END =
  /\n(?:[ \t]*\n| {0,3}(?:(?:[-*+]|\d{1,9}[.)]) |>|#{1,6}\s|`{3,}(?=[^`\n]*(?:\n|$))|~{3}|<!--|(?:(?:=+|-+)[ \t]*|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})(?:\n|$)))/;

/** Four columns of indentation, as spaces or up to a tab. */
const TAB_STOP = / {4}| {0,3}\t/g;

/**
 * The most work a text may be to read. Of 3,580 markdown files, 52 MB in all, the most any took was
 * 6.3 million, for a changelog of 812 KB.
 *
 * Measured in Chromium, nested blocks and lines under a bullet are read, or given up on, within
 * about half a second, and a table is drawn within about a second. Nothing else is bounded: matching
 * a long run of overlapping emphasis is quadratic and not counted.
 */
const MAX_WORK = 30_000_000;

/** How far a look for a heading's underline goes. */
interface Look {
  /** How many characters there are after where it stops. */
  readonly after: number;
  /** How many lines there are up to there. */
  readonly lines: number;
}

/** Before the first look in a text: it stops before any place in it, so the next has to be measured. */
const NO_LOOK: Look = { after: Number.POSITIVE_INFINITY, lines: 0 };

/** Takes `work` from what is left, and throws once nothing is. */
type Spend = (work: number) => void;

/** How many lines `src` has. */
function countLines(src: string): number {
  let lines = 1;
  for (let at = src.indexOf("\n"); at !== -1; at = src.indexOf("\n", at + 1)) {
    lines += 1;
  }
  return lines;
}

/** The work of going once over `src`, line by line. */
function overLines(src: string): number {
  return src.length + countLines(src) * LINE;
}

/** One of the parser's rules, which tells `seen` what it was tried on and what it found there. */
function watched(rule: RegExp, seen: (src: string, found: string) => void): RegExp {
  const watching = new RegExp(rule);
  watching.exec = (src) => {
    const found = rule.exec(src);
    seen(src, found?.[0] ?? "");
    return found;
  };
  return watching;
}

/** Whether a line of an item is not indented under it, so that it only continues a paragraph. */
function isBare(line: string, indent: number): boolean {
  // The first check answers for most lines, and is the quickest.
  return (
    line.search(/[^ ]/) < indent &&
    line.trim() !== "" &&
    line.replace(TAB_STOP, "    ").search(/[^ ]/) < indent
  );
}

class MeteredTokenizer extends Tokenizer {
  readonly spend: Spend;
  /** The work of going once over the lines that the rule for the quote being read matched. */
  quote = 0;
  /** The size so far of the item being read. The parser copies all of it at each bare line. */
  #item = 0;
  /** The last look for a heading's underline in the text being read. */
  look = NO_LOOK;
  /** What each text now taken for its emphasis, links and code costs beside its characters. */
  cell = 0;

  constructor(spend: Spend) {
    super();
    this.spend = spend;
  }

  /**
   * Charges for the lines the parser takes into a quote or an item as its own rules take them. A
   * scan of ours for where those end would go over the same lines again for each list.
   */
  watchRules(): void {
    const { block, other } = this.rules;
    this.rules = {
      ...this.rules,
      block: {
        ...block,
        blockquote: watched(block.blockquote, (_src, found) => {
          this.quote = overLines(found);
          this.spend(this.quote / 16);
        }),
      },
      other: {
        ...other,
        // Tried at the start of each item.
        listItemRegex: (bullet) =>
          watched(other.listItemRegex(bullet), (_src, found) => {
            this.#item = found.length;
          }),
        // Tried on each line after an item's first, until one ends the item.
        nextBulletRegex: (indent) =>
          watched(other.nextBulletRegex(indent), (line) => {
            this.#item += line.length;
            if (isBare(line, indent)) {
              this.spend(this.#item / 128);
            }
          }),
      },
    };
  }

  /**
   * The rule for a quote matches further than the quote goes, at each quote up to the same line. The
   * lines the quote does take are also split, stripped of their marks and joined.
   */
  override blockquote(src: string): Tokens.Blockquote | undefined {
    const outer = this.quote;
    const read = super.blockquote(src);
    this.quote = outer;
    this.spend(overLines(read?.raw ?? ""));
    return read;
  }

  /**
   * Under `- + > a`, a line that is not indented makes the parser step over each mark. Each bullet of
   * `- - - a` is tried as the start of a rule, `- - -`, which reads to the line's end.
   */
  override list(src: string): Tokens.List | undefined {
    const markers = MARKERS.exec(src)?.[0].length ?? 0;
    const bullets = BULLETS.exec(src)?.[0].length ?? 0;
    this.spend(markers * 2 + bullets ** 2 / 8);
    return super.list(src);
  }

  /** The parser has each cell read by {@link MeteredLexer.inline}, which charges for it there. */
  override table(src: string): Tokens.Table | undefined {
    this.cell = CELL;
    const read = super.table(src);
    this.cell = 0;
    return read;
  }

  /**
   * Tried at the start of each paragraph, and in an item at each line of one. Every try reads on for
   * the underline, so the lines of a paragraph in an item are each read again for every one above.
   */
  override lheading(src: string): Tokens.Heading | undefined {
    let { after, lines } = this.look;
    if (src.length <= after) {
      const end = src.search(TITLE_END);
      after = end === -1 ? 0 : src.length - end;
      lines = countLines(src.slice(0, src.length - after));
    }
    this.spend((src.length - after) / 5 + lines * 3);
    this.look = { after, lines: lines - 1 };
    return super.lheading(src);
  }
}

class MeteredLexer extends Lexer {
  readonly #tokenizer: MeteredTokenizer;

  constructor(spend: Spend) {
    const tokenizer = new MeteredTokenizer(spend);
    super({ gfm: true, breaks: true, tokenizer });
    tokenizer.watchRules();
    this.#tokenizer = tokenizer;
  }

  /**
   * Called for the whole text, and for what each item and quote in it holds, before that is read. A
   * quote calls it, `clipped`, for each run of its lines up to one quoted less. After a list or a
   * quote it then reads that again, with every line the outer quote has left.
   */
  override blockTokens(src: string, tokens?: Token[], clipped?: boolean): Token[];
  override blockTokens(src: string, tokens?: TokensList, clipped?: boolean): TokensList;
  override blockTokens(src: string, tokens?: Token[], clipped?: boolean): Token[] {
    this.#tokenizer.spend(overLines(src));
    const outer = this.#tokenizer.look;
    this.#tokenizer.look = NO_LOOK;
    const read = super.blockTokens(src, tokens, clipped);
    this.#tokenizer.look = outer;
    if (clipped) {
      const again = /^(?:list|blockquote)$/.test(read.at(-1)?.type ?? "");
      this.#tokenizer.spend(this.#tokenizer.quote / (again ? 16 : 512));
    }
    return read;
  }

  override inline(src: string, tokens?: Token[]): Token[] {
    this.#tokenizer.spend(src.length * INLINE + this.#tokenizer.cell);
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
