import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Lexer, Marked, Parser, Tokenizer } from "marked";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readMarkdown } from "../src/ui/transcript/read_markdown.js";

const plain = new Marked({ gfm: true, breaks: true });

const lines = (count: number, line: (index: number) => string): string =>
  Array.from({ length: count }, (_, index) => line(index)).join("\n");

const SENTENCE = "The **quick** brown fox [jumps](https://example.com) over `the` lazy dog.";
const WORDS = "Check that the setting is on and that the worker restarts afterwards";
const LOG = "2026-01-01 12:00:00 INFO the worker finished job 7 in 12 ms";

/** A table of `columns` headings over `rows` lines, each `row`. */
const table = (columns: number, rows: number, row: string): string =>
  `|${"a|".repeat(columns)}\n|${"-|".repeat(columns)}\n${`${row}\n`.repeat(rows)}`;

const FULL_ROW = "|a|b|c|d|e|f|g|h|";
const PROSE = "word ".repeat(200);
const LONG_PROSE = "word ".repeat(12_000);

/** One section of a long answer: a list of three levels, steps with code, a table and a quote. */
const SECTION = `## Section

${SENTENCE}

- ${SENTENCE}
  - ${SENTENCE}
    continued here
    1. ${SENTENCE}
    2. [x] done
  - ${SENTENCE}

    A second paragraph.
- ${SENTENCE}

1. First

   \`\`\`python
   for item in items:
       print(item)
   \`\`\`
2. Second
   > quoted
   > - in a list

| a | b |
|---|---|
| 1 | ${SENTENCE} |

> ${SENTENCE}
lazy
>> deeper

---
`;

/** 64 KB of `text` repeated. */
const long = (text: string): string => text.repeat(65_536 / text.length);

/** 64 KB as base64 writes them, in the alphabet for URLs, where one character in 64 is a `_`. */
const BASE64_URL = Buffer.from(
  Uint32Array.from({ length: 12_288 }, (_, index) => Math.imul(index + 1, 0x9e3779b1)).buffer,
).toString("base64url");

/** Under the length at which marked itself takes long over a run of them. */
const SPACES = " ".repeat(2000);

const docs = (): string[] =>
  readdirSync("docs")
    .filter((name) => name.endsWith(".md"))
    .map((name) => join("docs", name));

// The texts are sized to the limit, and a CI runner under coverage takes over 5 seconds for some. How
// long the page may take is tested in render_markdown_hang.test.ts.
describe("readMarkdown", { timeout: 20_000 }, () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["_a@b.c", "__a@b.c", "x_ _a@b.c", "(_a@b.c)", "_a@b.c_", "a_b@c.d", "éwww.a.b@"])(
    "reads the address in %s as marked does",
    (text) => {
      expect(Parser.parse(readMarkdown(text))).toBe(plain.parse(text));
    },
  );

  // marked links `éwww.a.b@`, and `_a@b.c` whole, once one of these is not its own.
  it("leaves marked its own rules and methods for an address", () => {
    const reading = vi.spyOn(Lexer.prototype, "inlineTokens");
    readMarkdown("a");
    const { tokenizer } = reading.mock.contexts[0] as unknown as { tokenizer: Tokenizer };
    const own = new Tokenizer();
    new Lexer({ gfm: true, breaks: true, tokenizer: own });
    expect(tokenizer.url).toBe(own.url);
    expect(tokenizer.inlineText).toBe(own.inlineText);
    expect(tokenizer.rules.inline.url).toBe(own.rules.inline.url);
    expect(tokenizer.rules.inline.text).toBe(own.rules.inline.text);
  });

  // marked links `_a@b.c` whole beside an extension that finds syntax, too.
  it("has marked cut a long run of spaces, and only there, with no syntax of its own", () => {
    const seen: (string[] | null)[] = [];
    vi.spyOn(Lexer.prototype, "inlineTokens").mockImplementation(function (this: Lexer) {
      const { extensions } = this.options;
      seen.push(extensions ? Object.keys(extensions) : null);
      return [];
    });
    readMarkdown(`a${SPACES}b\n\na b\n\na${SPACES}\nb`);
    expect(seen).toEqual([["renderers", "childTokens", "startInline"], null, null]);
  });

  it.each([
    ["a long answer with nested lists", SECTION.repeat(150)],
    ["a list 100 levels deep", lines(100, (index) => `${"  ".repeat(index)}- ${SENTENCE}`)],
    ["a mail quoted 10 times over", lines(10, (index) => `${">".repeat(10 - index)} ${SENTENCE}`)],
    ["500 lines of a log under a bullet", `- the log\n${lines(500, () => LOG)}`],
    [
      "2,000 lines of code in a step",
      `1. Run\n\n   \`\`\`\n${"   run(a, b);\n".repeat(2000)}   \`\`\``,
    ],
    ["5,000 paragraphs", `${SENTENCE}\n\n`.repeat(5000)],
    ["3,000 paragraphs under a bullet", `- a\n${`\n  ${SENTENCE}\n  more\n`.repeat(3000)}`],
    ["20,000 lines of a log", lines(20_000, () => LOG)],
    ["the same after a list", `- a\n\n${lines(20_000, () => LOG)}`],
    ["10,000 numbered items", lines(10_000, (index) => `${index + 1}. ${SENTENCE}`)],
    // Most of the work a text may take, so that a lower limit fails here.
    ["1,800 lines of a log under a bullet", `- the log\n${lines(1800, () => LOG)}`],
    ["10,000 lists of one item, each with another bullet", "- a\n+ b\n".repeat(10_000)],
    ["5,000 steps with bullets", "1. Step\n\n- one\n- two\n\n".repeat(5000)],
    ["bullets and code", "- Step\n```\ncode here\nmore code\n```\n".repeat(2000)],
    ["headings and short bullets", "### Part\n- one\n- two\n".repeat(4000)],
    ["headings and long bullets", `### Section\n- ${SENTENCE}\n- ${SENTENCE}\n`.repeat(2000)],
    ["steps, a line and bullets", `1. Step\n${WORDS}\n- ${WORDS}\n- ${WORDS}\n`.repeat(1500)],
    ["an empty quote", ">\n\na"],
    ["quotes and headings", "> a note\n### Part\n".repeat(3000)],
    ["quotes and bullets", "> a note\n- one\n- two\n".repeat(3000)],
    ["20,000 lines of code indented by tabs", `- a\n${`\n\t\t${LOG}`.repeat(20_000)}`],
    ["bullets with a tab, each after a line", "b\n-\t<div>\n".repeat(2200)],
    ["3,000 paragraphs, each before a bullet", `${SENTENCE}\n\n- ${SENTENCE}\n\n`.repeat(3000)],
    ["2,000 quoted lines, each before a line", `> ${SENTENCE}\n${SENTENCE}\n`.repeat(2000)],
    ["20,000 blank lines under a bullet", `- ${WORDS.repeat(3000)}\n${"\n  b\n".repeat(20_000)}`],
    ["a table of 50 columns by 200 rows", table(50, 200, `|${"b|".repeat(50)}`)],
    ["a table of 50 columns by 200 rows left empty", table(50, 200, "|")],
    ["a table of 380 columns by 380 rows left empty", table(380, 380, "|")],
    ["a table of 8 columns by 15,000 rows", table(8, 15_000, FULL_ROW)],
    ["100,000 paragraphs after a table", `${table(2, 1, "|")}\n${"a\n\n".repeat(100_000)}`],
    ["900 unclosed emphases, each with another in it", "**a *b* ".repeat(900)],
    ["900 of those in underscores", "__a _b_ ".repeat(900)],
    ["1,700 unclosed strikes, each with another in it", "~~a ~b~ ".repeat(1700)],
    ["emphasis opened twice and closed once, over prose", `**a ${PROSE}b* `.repeat(300)],
    ["600 lines whose bold closes nothing", "**Name:**value and more text here\n".repeat(600)],
    ["a run of 6,000 marks", `${"*".repeat(6000)}a*`],
    ["a message around 64 KB of base64", `**Key:** ${long("QUJD+/8=")}\n\n- ${SENTENCE}`],
    ["a message around 64 KB of base64 for a URL", `**Key:** ${BASE64_URL}\n\n- ${SENTENCE}`],
    [
      "a message around a link of 64 KB",
      `${SENTENCE} See https://example.com/a?${long("key_1=v&")}\n\n- ${SENTENCE}`,
    ],
    ["an address of 64 KB that ends in marks", `See https://example.com/a?${long("key_1=v&")}_*).`],
    [
      "addresses that end in marks",
      "(https://a.b/c_(d)), www.a.b/c**. ftp://a.b/?c=d&amp; ".repeat(5000),
    ],
    ["an address before 20,000 marks", `**a** https://example.com/a${"_".repeat(20_000)}`],
    ["15,000 letters before an @ that makes no address", `${"a".repeat(15_000)}!@`],
    ["20,000 addresses", "Write to some.one_else@example.com, or a!b@c_d. ".repeat(10_000)],
    [
      "columns aligned with spaces",
      "name    size      state\na.txt   12 KB     done\n".repeat(500),
    ],
    [
      "columns aligned in a table",
      "| a      | b          |\n|--------|------------|\n| **x**  | y          |",
    ],
    ["a run of spaces in a line", `**a**${SPACES}*b*`],
    [
      "a run of spaces in emphasis, a link and code",
      `**a${SPACES}b** [c${SPACES}d](e) \`f${SPACES}g\``,
    ],
    ["a run of spaces before a line's end", `a${SPACES}\nb  \nc \nd`],
    ["a run of spaces before the text's end", `- a${SPACES}`],
    ["a space before a line's end after a mark", "**a** \n_b_   \n`c`  \n d"],
    [
      "runs about as long as a piece",
      [999, 1000, 1001, 2500].map((count) => `*a*${" ".repeat(count)}`).join("b"),
    ],
    ["runs before a line's end and after it", `a${SPACES}\n${SPACES}b${SPACES}c \nd`],
    ["an address after a run of spaces", `a${SPACES}_a@b.c éwww.a.b@${SPACES}https://a.b`],
    ["emphasis with a run in it and one after", `**a${SPACES}_b${SPACES}c_ d** ~~e~~${SPACES}_f_`],
    ["runs of spaces and tabs in turn", "a  \t  \t \nb \t  c".repeat(200)],
    [
      "code spans, a code block and escaped backticks",
      "Run `a` or ``b ` c``, not \\`d\\` or \\```e```.\n\n```js\nf(`g`);\n```\n\nA lone ` and `` too.\n\n",
    ],
    ["5,000 code spans in a paragraph", "Call `run(a, b)` and ``x ` y`` next. ".repeat(5000)],
    ["2,000 escaped code fences in a paragraph", "Write \\```js to start it. ".repeat(2000)],
    ["1,000 of those beside emphasis", "Write \\```js to *start* it. ".repeat(1000)],
    ["a paragraph of 8,000 emphases", `${SENTENCE} It was *not* asleep. `.repeat(8000)],
    ["a bullet before 64 KB of spaces", `- ${long(" ")}a`],
    ["a bullet before 64 KB of tabs", `*${long("\t")}a`],
    ["10 bullets before 64 KB of spaces, and a line", `${"- ".repeat(10)}${long(" ")}a\nb`],
    ["200 bullets four spaces apart, and a line", `${"-    ".repeat(200)}a\nb`],
    ["a bullet before 64 KB of dashes", `- ${long("-")}a`],
    ["bullets behind other marks", "1. - one\n+ - two\n> - * three\n".repeat(1500)],
    ["items of three bullets, each before a line", "- - - a\nb\n".repeat(2000)],
    [
      "items with a nested list, each before a line",
      `- ${WORDS}\n  - - ${WORDS}\n${WORDS}\n`.repeat(1000),
    ],
    ["20 bullets on a later item, and a line", `- a\n${"- ".repeat(20)}a\nb`],
    ["a bullet behind other marks before 64 KB of spaces", `+ 1. > - ${long(" ")}a`],
    ["quoted bullets, each before a line", "> - a\nb\n".repeat(5000)],
    ["64 KB of letters before an @ that makes no address", `${long("a")}!@`],
    ["64 KB of http", long("http")],
    [
      "6,000 tags in items, before a line of dashes",
      `- x\n${"  - <span>x\n".repeat(6000)}\n  b\n|-|\n`,
    ],
    ["40,000 blocks of HTML, one after another", "<div>\n\n".repeat(40_000)],
    // Each was once slow enough to be given up on. marked now reads it in under 0.1 s.
    ["64 KB of emphasis in one word", long("_ab_")],
    ["a long domain that makes no address", `${"_a".repeat(4000)}@b.${"a".repeat(56_000)}-`],
    ["a long domain after another address", `a@${"_a".repeat(4000)}@b.${"a".repeat(56_000)}-`],
    ["a run of 16,000 marks", `${"*".repeat(16_000)}a*`],
    ["an address before 64 KB of underscores", `https://example.com/a${long("_")}`],
    ["an address with no protocol before 64 KB of brackets", `www.example.com/a${long(")")}`],
    ["a chat address before 64 KB of dots", `xmpp:a@example.com/a${long(".")}`],
    ["an address before 64 KB of entities", `https://example.com/a${long("&lt;")}`],
    ["128 KB of addresses in brackets left open", long("(https://a.b/cde").repeat(2)],
  ])("reads %s as marked does", (_name, text) => {
    expect(Parser.parse(readMarkdown(text))).toBe(plain.parse(text));
  });

  // Only the whole text is read as blocks, so it is given up on before any item is.
  it.each([
    ["first line", "- "],
    ["second line", "- c\n  - "],
  ])(
    "gives up on many bullets on a later item's %s as the parser steps over them",
    (_name, start) => {
      const reading = vi.spyOn(Lexer.prototype, "blockTokens");
      const text = `- a\n${`${start}${"- ".repeat(10_000)}a\nb\n`.repeat(5)}`;
      expect(() => readMarkdown(text)).toThrow(new RangeError("The text takes too long to read"));
      expect(reading).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["alone", "\\```"],
    // The parser goes over these before it reads any emphasis.
    ["in emphasis", "*\\```* "],
  ])("gives up on escaped backticks, %s, each leaving a code span open", (_name, text) => {
    expect(() => readMarkdown(long(text).repeat(2))).toThrow(
      new RangeError("The text takes too long to read"),
    );
  });

  it.each([
    ["a short one", "https://example.com/a_b?c=d&e"],
    ["one of 64 KB", `https://example.com/a?${long("key_1=v&")}e`],
  ])("links a web address, %s, without the marks after it", (_name, url) => {
    const href = url.replaceAll("&", "&amp;");
    expect(Parser.parse(readMarkdown(`${url}_).`))).toBe(
      `<p><a href="${href}">${href}</a>_).</p>\n`,
    );
  });

  // marked itself takes minutes for this one.
  it("reads 800 KB of spaces in one line, and formats what is around them", () => {
    const run = " ".repeat(800 * 1024);
    expect(Parser.parse(readMarkdown(`**a**${run}*b*`))).toBe(
      `<p><strong>a</strong>${run}<em>b</em></p>\n`,
    );
  });

  it.each([
    ["bullets", "- # b", 5000],
    ["steps", "1. # b", 5000],
    ["quotes", "> # b", 2000],
    ["headings", "# b", 5000],
    ["code", "```\n  b\n  ```", 5000],
    ["code in tildes", "~~~\n  b\n  ~~~", 5000],
    ["lines under it", "===", 5000],
    ["rules", "***", 5000],
    ["rules of underscores", "_ _ _", 5000],
    ["comments", "<!-- c -->", 5000],
  ])("reads text and %s in turn under one bullet as marked does", (_name, block, count) => {
    const text = `- a\n${`  text\n  ${block}\n`.repeat(count)}`;
    expect(Parser.parse(readMarkdown(text))).toBe(plain.parse(text));
  });

  it.each(["README.md", "CHANGELOG.md", ...docs()])("reads %s as marked does", (path) => {
    const text = readFileSync(path, "utf8");
    expect(Parser.parse(readMarkdown(text))).toBe(plain.parse(text));
  });

  it.each([
    ["a list 500 levels deep", lines(500, (index) => `${"  ".repeat(index)}- a`)],
    ["a numbered list 500 levels deep", lines(500, (index) => `${"   ".repeat(index)}1. a`)],
    ["a deep list in a quote", lines(500, (index) => `> ${"  ".repeat(index)}- a`)],
    ["quotes one level less on each line", lines(25, (index) => `${">".repeat(25 - index)} a`)],
    [
      "long quotes one level less on each line",
      lines(11, (index) => `${">".repeat(11 - index)} ${SENTENCE.repeat(30)}`),
    ],
    ["lines after a deep quote", `${">".repeat(300)} a\n${"b\n".repeat(3000)}`],
    ["a line after many bullets", `${"- ".repeat(700)}a\nb`],
    ["text under one bullet", `- a\n${lines(3000, () => LOG)}`],
    ["text under 40 bullets", `${"- ".repeat(40)}a\n${lines(1300, () => LOG)}`],
    ["2,200 lines of a log under a bullet", `- the log\n${lines(2200, () => LOG)}`],
    ["short lines after a long one", `- ${"a ".repeat(500_000)}\n${"b\n".repeat(2500)}`],
    ["a line after 500 bullets four spaces apart", `${"-    ".repeat(500)}a\nb`],
    ["a line after 700 bullets a tab apart", `${"-\t".repeat(700)}a\nb`],
    ["a line after many bullets of two kinds", `${"- + ".repeat(5000)}a\nb`],
    ["more bullets with a tab, each after a line", "b\n-\t<div>\n".repeat(5000)],
    [
      "lines under a bullet, each before code in three backticks",
      `- a\n${"  b\n  ```c```\n".repeat(6000)}`,
    ],
    ["quoted headings, each before a line", "> # b\na\n".repeat(6000)],
    ["double quotes, each before a line", "> > a\nb\n> # h\n".repeat(5000)],
    ["quoted lines, each before a line", "> a\nb\n".repeat(20_000)],
    ["a table of 400 columns by 400 rows left empty", table(400, 400, "|")],
    ["two tables of 300 columns by 300 rows left empty", `${table(300, 300, "|")}\n`.repeat(2)],
    ["a table of 8 columns by 20,000 rows", table(8, 20_000, FULL_ROW)],
    ["2,000 unclosed emphases, each with another in it", "**a *b* ".repeat(2000)],
    ["2,000 of those in underscores", "__a _b_ ".repeat(2000)],
    ["3,000 unclosed strikes, each with another in it", "~~a ~b~ ".repeat(3000)],
    ["emphases opened twice and closed once, over long prose", `**a ${PROSE}b* `.repeat(1200)],
    ["800 lines whose bold closes nothing", "**Name:**value and more text here\n".repeat(800)],
    ["unclosed emphases before a run that opens", `${"**a ".repeat(1000)}${"*".repeat(8000)}b a*`],
    ["the same in underscores", `${"__a ".repeat(1000)}${"_".repeat(8000)}b a_`],
    [
      "unclosed emphases before a run in spaces",
      `${"**a ".repeat(1000)}${"*".repeat(20_000)} b a*`,
    ],
    ["unclosed strikes, prose and a closing mark", `${"~~a ".repeat(1200)}${LONG_PROSE}a~~`],
    ["unclosed strikes, a closing mark and prose", `${"~~a ".repeat(1200)}a~~ ${LONG_PROSE}`],
    ["HTML in items, before a line of dashes", `- x\n${"  - <div>\n".repeat(26_000)}\n  b\n|-|\n`],
    [
      "tags in items, each with text, before one",
      `- x\n${"  - <span>x\n".repeat(90_000)}\n  b\n|-|\n`,
    ],
    ["comments in items, before one", `- x\n${"  - <!-- a\n".repeat(24_000)}\n  b\n|-|\n`],
    ["a run of marks before a shorter one", `a${"_".repeat(250_000)}b!${"_".repeat(12_000)}`],
    ["1 MB of spaces in one line", `a${" ".repeat(1024 * 1024)}b`],
    [
      "prose in 500 emphases, one in another",
      `${"*a _b ".repeat(250)}${LONG_PROSE}${"b_ a* ".repeat(250)}`,
    ],
  ])("gives up on %s", (_name, text) => {
    expect(() => readMarkdown(text)).toThrow(new RangeError("The text takes too long to read"));
  });
});
