import {
  Lexer,
  type MarkedOptions,
  type Token,
  Tokenizer,
  type Tokens,
  type TokensList,
} from "marked";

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

/** The bullets and quote marks a line starts with, and in them each stretch a rule may be read over. */
const MARKERS = /^(?:(?:[-*+>]|\d{1,9}[.)])[ \t]*)+/;
const RULE = /(?:[-*][ \t]*)+/g;

/**
 * Where the parser stops looking for the line of `===` or `---` that makes a heading of the text above
 * it: at one, or where another block starts. A bullet with a tab after it does not stop it, nor do
 * three backticks with another on their line, which are code in a sentence. It also stops at an HTML
 * tag, which is left out here, so lines before one are charged for more than they cost.
 */
const TITLE_END =
  /\n(?:[ \t]*\n| {0,3}(?:(?:[-*+]|\d{1,9}[.)]) |>|#{1,6}\s|`{3,}(?=[^`\n]*(?:\n|$))|~{3}|<!--|(?:(?:=+|-+)[ \t]*|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})(?:\n|$)))/;

/**
 * What the parser reads before a step over a bullet or quote mark, as it tries the rule for `- - -`
 * there, and what it costs for each character. Measured in Node, one takes about 5 nanoseconds.
 */
const RULE_AHEAD = /^ {0,3}(?:[-*][ \t]*)+/;
const STEP = 1 / 4;

/** Four columns of indentation, as spaces or up to a tab. */
const TAB_STOP = / {4}| {0,3}\t/g;

/**
 * What a look for the next mark that may close emphasis costs, and for each character it goes over: of
 * text, of `*` or `_`, and of anything after the first `~~`. Measured in Chromium and Node, a look takes
 * 60 to 100 nanoseconds, up to 150 beside an emoji, and a character of these about 1, 40 and 12.
 */
const CLOSER = 4;
const CLOSER_TEXT = 1 / 16;
const CLOSER_MARK = 2;
const CLOSER_TILDE = 1 / 2;

/** What a try at opening emphasis costs, for each character of the run of marks it starts at. */
const OPENER_MARK = 1 / 3;

/**
 * What a look for the backticks that close a code span costs, for each character it goes over: all that
 * is left of the text when none do. Measured in Chromium and Node, one takes about 1.7 nanoseconds.
 */
const CODE_CLOSER = 1 / 10;

/**
 * What trying the rule for HTML on a line of an item costs, for each character left in the item: the
 * parser copies them first. Measured in Node, one takes about 0.1 nanoseconds.
 */
const REST_COPIED = 1 / 128;

/**
 * What going back over the marks before one that may open emphasis costs, for each. The parser does so at
 * each such mark, to find where the run it is in starts.
 */
const RUN_BEHIND = 1 / 4;

/**
 * A run of spaces that is slow to read whole, and the length of the pieces it is cut into. The parser's
 * rule for text looks for a line's end from each space of a run, over the rest of it. A run before a
 * line's end is left whole: it is read fast, and is no text.
 */
const LONG_RUN = /(?<! ) {1000,}(?![ \n])/g;
const PIECE = 1000;

/**
 * What a cut in a run costs, for each character the run has after it: the parser's other rules are tried
 * there too, and read those spaces again. Measured in Chromium, 1 MB of spaces takes about 0.4 s.
 */
const CUT = 1 / 20;

/**
 * The most work a text may be to read. Of 9,078 markdown files, 92 MB in all, the most any took was
 * 6.8 million, for one of 911 KB.
 *
 * Measured in Chromium, nested blocks, lines under a bullet, emphasis and code spans left open are
 * read, or given up on, within about half a second, strikes beside emoji within a second and a half, a
 * run of spaces within half a second, and a table is drawn within about a second. Nothing else is
 * bounded.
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

/** Where a run of one mark starts and ends in the text being read. */
interface Run {
  readonly start: number;
  readonly end: number;
}

/** Before the first run in a text. */
const NO_RUN: Run = { start: 0, end: 0 };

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

/**
 * One of the parser's rules, which tells `seen` what it was tried on and what it found there, and for a
 * rule that goes on from its last match, how many characters it read to find it.
 */
function watched(rule: RegExp, seen: (src: string, found: string, read: number) => void): RegExp {
  const watching = new RegExp(rule);
  const { exec } = watching;
  watching.exec = (src) => {
    const from = watching.lastIndex;
    const found = exec.call(watching, src);
    seen(src, found?.[0] ?? "", (found === null ? src.length : watching.lastIndex) - from);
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

/**
 * Charges for the cuts, and gives an extension of the parser that ends a text at every {@link PIECE} of
 * each {@link LONG_RUN} in `src`, and joins it to the next. Null when there is no such run. It finds no
 * syntax of its own, since the parser reads `_a@b.c` otherwise beside an extension that does, or a rule
 * for text of ours.
 */
function cutLongRuns(src: string, spend: Spend): NonNullable<MarkedOptions["extensions"]> | null {
  /** How many characters there are after each cut, in order. */
  const cuts = [...src.matchAll(LONG_RUN)].flatMap(({ 0: run, index }) => {
    spend((run.length ** 2 / PIECE / 2) * CUT);
    return Array.from(
      { length: run.length / PIECE },
      (_, piece) => src.length - index - piece * PIECE,
    );
  });
  let at = 0;
  const start = (rest: string): number => {
    while ((cuts[at] ?? 0) > rest.length) {
      at += 1;
    }
    const cut = cuts[at];
    return cut === undefined ? -1 : rest.length - cut;
  };
  return cuts.length === 0 ? null : { renderers: {}, childTokens: {}, startInline: [start] };
}

class MeteredTokenizer extends Tokenizer {
  readonly spend: Spend;
  /** The work of going once over the lines that the rule for the quote being read matched. */
  quote = 0;
  /** The size so far of the item being read. The parser copies all of it at each bare line. */
  #item = 0;
  /** The last look for a heading's underline in the text being read. */
  look = NO_LOOK;
  /** The text now read for its emphasis, links and code, and the last run of marks looked at in it. */
  source = "";
  run = NO_RUN;
  /** Whether the rule for HTML is tried where a block starts, and not on an item's line. */
  #inHtml = false;
  /** What each text now taken for its emphasis, links and code costs beside its characters. */
  cell = 0;

  constructor(spend: Spend) {
    super();
    this.spend = spend;
  }

  /**
   * Charges for the lines the parser takes into a quote or an item as its own rules take them. A
   * scan of ours for where those end would go over the same lines again for each list.
   *
   * Emphasis is charged by its rules too: for each mark that may open some, the parser goes over the
   * marks after it until one closes it. An `emStrong` or `del` of ours would make the parser prepare
   * every text for them, one without a mark included.
   *
   * Addresses are not charged for: the parser links `_a@b.c` otherwise once `url` or `inlineText` is
   * ours, the method or the rule.
   *
   * Where a line with less indent follows one of an item, the parser steps over the marks that line
   * starts with. It does so as it collects a list's items, before any of them is read, so
   * {@link MeteredTokenizer.list} is too late for it. A line of dashes for a table there has it read
   * the HTML of the item's lines again, from each that opens some.
   */
  watchRules(): void {
    const { block, inline, other } = this.rules;
    const closer = (rule: RegExp, mark: string, cost: number): RegExp =>
      watched(rule, (_src, found, read) => {
        const text = found.endsWith(mark) ? 0 : found.length;
        this.spend(CLOSER + text * CLOSER_TEXT + (read - text) * cost);
      });
    // Goes over a text that has emphasis once, and looks for the end of a code span at each run of
    // backticks. A run that opens none is found alone.
    const outsideCode = watched(inline.anyPunctuationOutsideCode, (src, found) => {
      if (/^`+$/.test(found)) {
        this.spend((src.length - outsideCode.lastIndex) * CODE_CLOSER);
      }
    });
    this.rules = {
      ...this.rules,
      block: {
        ...block,
        blockquote: watched(block.blockquote, (_src, found) => {
          this.quote = overLines(found);
          this.spend(this.quote / 16);
        }),
        html: watched(block.html, (src, found) => {
          this.spend(found.length / 16 + (this.#inHtml ? 0 : src.length * REST_COPIED));
        }),
      },
      inline: {
        ...inline,
        anyPunctuationOutsideCode: outsideCode,
        // Tried at each run of backticks, those left after an escaped one included.
        code: watched(inline.code, (src, found) => {
          this.spend((found.length || src.length) * CODE_CLOSER);
        }),
        // Tried at each mark of a run in turn, and reads to the run's end every time.
        emStrongLDelim: watched(inline.emStrongLDelim, (src, found) => {
          this.spend(found.length * OPENER_MARK);
          this.#goBehind(src);
        }),
        emStrongRDelimAst: closer(inline.emStrongRDelimAst, "*", CLOSER_MARK),
        emStrongRDelimUnd: closer(inline.emStrongRDelimUnd, "_", CLOSER_MARK),
        delRDelim: closer(inline.delRDelim, "~", CLOSER_TILDE),
      },
      other: {
        ...other,
        // Tried at each of those steps.
        nestedBlockMarker: watched(other.nestedBlockMarker, (src) => {
          this.spend((RULE_AHEAD.exec(src)?.[0].length ?? 0) * STEP);
        }),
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
   * Charges for the marks before the one `src` starts with, in the same run. Each run is gone over once
   * here, and remembered for the marks after it.
   */
  #goBehind(src: string): void {
    const { source } = this;
    const at = source.length - src.length;
    if (at >= this.run.end) {
      let end = at + 1;
      while (source[end] === source[at]) {
        end += 1;
      }
      let start = at;
      while (start > 0 && source[start - 1] === source[at]) {
        start -= 1;
      }
      this.run = { start, end };
    }
    this.spend((at - this.run.start) * RUN_BEHIND);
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
   * `- - - a` it comes to, behind other marks too, is tried as the start of a rule, `- - -`, which
   * reads up to the `a`, spaces included.
   */
  override list(src: string): Tokens.List | undefined {
    const markers = MARKERS.exec(src)?.[0] ?? "";
    this.spend(markers.length * 2);
    for (const [rule] of markers.matchAll(RULE)) {
      const bullets = rule.split(/[-*][ \t]/).length - 1;
      this.spend((bullets * rule.length) / 4);
    }
    return super.list(src);
  }

  override html(src: string): Tokens.HTML | undefined {
    this.#inHtml = true;
    const read = super.html(src);
    this.#inHtml = false;
    return read;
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
    this.#tokenizer.spend(this.#tokenizer.cell);
    return super.inline(src, tokens);
  }

  /** Called for each text once its blocks are read, and again for what each emphasis or link in it holds. */
  override inlineTokens(src: string, tokens?: Token[]): Token[] {
    this.#tokenizer.spend(src.length * INLINE);
    const { source, run } = this.#tokenizer;
    this.#tokenizer.source = src;
    this.#tokenizer.run = NO_RUN;
    const { extensions = null } = this.options;
    this.options.extensions = cutLongRuns(src, this.#tokenizer.spend);
    const read = super.inlineTokens(src, tokens);
    this.options.extensions = extensions;
    this.#tokenizer.source = source;
    this.#tokenizer.run = run;
    return read;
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
