// @vitest-environment node
import { build } from "esbuild";
import { type Browser, chromium, type Page } from "playwright";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * A message of very many nested or unclosed tags, drawn in Chromium.
 *
 * It runs in Node with a browser of its own, since the defect hangs or crashes the tab: in the
 * `chromium` project that tab is the one the suite runs in. Here it is closed, and the test fails.
 */

/** How long the page may take to draw the message and answer again. A hung one takes far longer. */
const ANSWERS_WITHIN_MS = 5_000;

/** How long a browser may take to start or to close, which on a busy machine passes the default 10 seconds. */
const BROWSER_WITHIN_MS = 60_000;

const DEPTH = 100_000;

let script: string;
let browser: Browser;
let page: Page;

beforeAll(async () => {
  const built = await build({
    stdin: {
      contents: `
        export { renderMarkdown } from "./src/ui/transcript/render_markdown.js";
        export { markdownToText } from "./src/ui/history/markdown_to_text.js";`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: "iife",
    globalName: "lib",
    write: false,
  });
  script = built.outputFiles[0]?.text ?? "";
});

beforeEach(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.addScriptTag({ content: script });
}, BROWSER_WITHIN_MS);

afterEach(async () => {
  await browser.close();
}, BROWSER_WITHIN_MS);

/** What the page answers to `expression`, or how it failed to. */
async function answer(expression: string): Promise<unknown> {
  let timer: NodeJS.Timeout | undefined;
  const failed = new Promise<string>((resolve) => {
    page.on("crash", () => resolve("the tab crashed"));
    timer = setTimeout(() => resolve("the page did not answer in time"), ANSWERS_WITHIN_MS);
  });
  // A crash rejects the evaluation too; the event above says which it was.
  const answered = page.evaluate(expression).catch(() => failed);
  const first = await Promise.race([answered, failed]);
  clearTimeout(timer);
  return first;
}

/** Draws `text` as a bubble does, and says whether it is on screen as characters. */
const drawn = (text: string): string => `(() => {
  const text = ${text};
  const bubble = document.createElement("div");
  bubble.innerHTML = lib.renderMarkdown(text);
  document.body.append(bubble);
  return {
    asTyped: bubble.innerText === text,
    tags: [...new Set([...bubble.querySelectorAll("*")].map((element) => element.localName))],
  };
})()`;

/** `count` formatting tags left open, no two alike: a browser reopens each in every later block. */
const unclosed = (count: number): string =>
  `Array.from({ length: ${count} }, (_, index) => "<b id=" + index + ">").join("")`;

describe("a message of very many nested tags", () => {
  it.each([
    ["templates", `"<template>".repeat(${DEPTH})`],
    ["closed templates", `"<template>".repeat(${DEPTH}) + "</template>".repeat(${DEPTH})`],
    [
      "templates in small groups",
      `"<template><template></template></template>".repeat(${DEPTH / 2})`,
    ],
    ["divs", `"<div>".repeat(${DEPTH})`],
    ["bold", `"<b>".repeat(${DEPTH})`],
    // Each tag reads on to the end if its quotes are followed: once per tag would be quadratic.
    ["tags whose quotes reach the end", `"<div>" + '<b a=">" '.repeat(11000) + '"'`],
    ["four times as many of those", `"<div>" + '<b a=">" '.repeat(44000) + '"'`],
  ])(
    "draws %s as characters, and the page still answers",
    async (_name, text) => {
      expect(await answer(drawn(text))).toEqual({ asTyped: true, tags: ["p"] });
    },
    20_000,
  );

  it.each([
    ["250 tags over 1,000 paragraphs", `${unclosed(250)} + "<p>x</p>".repeat(1000)`],
    ["500 tags over 1,000 paragraphs", `${unclosed(500)} + "<p>x</p>".repeat(1000)`],
    ["250 tags over 1,000 items", `${unclosed(250)} + "<li>x".repeat(1000)`],
    ["900 tags over 50 paragraphs", `${unclosed(900)} + "<p>x</p>".repeat(50)`],
    [
      "one tag of 100,000 characters over 25,000 paragraphs",
      `"<a title=" + "y".repeat(100000) + ">" + "<p>x</p>".repeat(25000)`,
    ],
  ])(
    "draws unclosed formatting, %s, as characters, and the page still answers",
    async (_name, text) => {
      expect(await answer(drawn(text))).toEqual({ asTyped: true, tags: ["p"] });
    },
    20_000,
  );

  it("reads as typed in the thread preview, and the page still answers", async () => {
    const preview = `(() => {
      const text = "<template>".repeat(${DEPTH});
      return lib.markdownToText(text) === text;
    })()`;
    expect(await answer(preview)).toBe(true);
  }, 20_000);
});

/** `count` lines, the text of each from `line`, a function of its index. */
const lines = (count: number, line: string): string =>
  `Array.from({ length: ${count} }, (_, index) => ${line}).join("\\n")`;

/** A line after `before`, 1,000 bullets and 20,000 dashes. */
const behind = (before: string): string =>
  `${before} + "- ".repeat(1000) + "-".repeat(20000) + "a\\nb"`;

/** 64 KB or more of `text` repeated. */
const long = (text: string): string => `"${text}".repeat(${Math.ceil(65_536 / text.length)})`;

/** Given up on, and long. */
const BULLET_LOG = [
  "a log under a bullet",
  `"- the log\\n" + "INFO the worker finished a job\\n".repeat(20000)`,
] as const;

/** Given up on, and short, so a limit on a text's size alone would let it through. */
const MANY_BULLETS = [
  "lines after many bullets",
  `("- ".repeat(500) + "a\\nb\\n\\n").repeat(100)`,
] as const;

/** Read to its end within the limit. */
const LONG_WORD = ["a long word before an @", `${long("a")} + "!@"`] as const;

// The parser reads a nested block again at every level, the marks after each unclosed emphasis and
// before each that may open some, the text after each code span left open, and the HTML in a list's
// items at a line of dashes. It also fills in the cells a row leaves out. Read to the end and drawn,
// most take over 5 s.
const SLOW = [
  ["30 lines, each quoted one level less", lines(30, `">".repeat(30 - index) + " a"`)],
  ["a list 1,500 levels deep", lines(1_500, `"  ".repeat(index) + "- a"`)],
  BULLET_LOG,
  ["100,000 lines of it", `"- the log\\n" + "INFO the worker finished a job\\n".repeat(100000)`],
  MANY_BULLETS,
  ["lines after bullets four spaces apart", `("-    ".repeat(400) + "a\\nb\\n\\n").repeat(100)`],
  ["a line after bullets and dashes", `"- ".repeat(200) + ${long("-")} + "a\\nb"`],
  [
    "a line after bullets and dashes before more bullets",
    `"- ".repeat(1000) + "-".repeat(20000) + "+ - a\\nb"`,
  ],
  ["lines after 500 stars each", `("* ".repeat(500) + "a\\nb\\n\\n").repeat(100)`],
  // The parser steps over these as it collects the first list's items, before it reads any of them.
  ["later items of many bullets", `"- a\\n" + ("- ".repeat(10001) + "a\\nb\\n").repeat(5)`],
  ["a line after bullets behind pluses", behind(`"+ ".repeat(150)`)],
  ["a line after bullets behind numbers", behind(`"1. 1) ".repeat(75)`)],
  ["a line after bullets behind dashes and pluses", behind(`"- + ".repeat(75)`)],
  ["a line after bullets behind pluses and a quote", behind(`"+ ".repeat(150) + "> "`)],
  [
    "a table of 1,500 columns by 1,500 rows left empty",
    `"|" + "a|".repeat(1500) + "\\n|" + "-|".repeat(1500) + "\\n" + "|\\n".repeat(1500)`,
  ],
  ["unclosed emphasis", long("**a *b* ")],
  ["unclosed emphasis in underscores", long("__a _b_ ")],
  ["unclosed strikes", `${long("~~a ~b~ ")}.repeat(2)`],
  LONG_WORD,
  [
    "HTML in items, before a line of dashes",
    `"- x\\n" + "  - <div>\\n".repeat(52000) + "\\n  b\\n|-|\\n"`,
  ],
  ["escaped backticks", `"\\\\\`\`\`".repeat(${64 * 1024})`],
  ["escaped backticks in emphasis", `"*\\\\\`\`\`* ".repeat(${40 * 1024})`],
  ["a run of marks before a shorter one", `"a" + "_".repeat(1000000) + "b!" + "_".repeat(12000)`],
] as const;

/** Once given up on, and now read at once: each text, and how many tags formatting it draws. */
const AT_ONCE = [
  ["a run of marks", `${long("*")} + "a*"`, "em", 1],
  ["emphasis in one long word", long("_ab_"), "em", 1],
  ["an address before underscores", `"https://example.com/a" + ${long("_")}.repeat(2)`, "a", 1],
  ["an address before stars", `"https://example.com/a" + ${long("*")}.repeat(2)`, "a", 1],
  ["an address before brackets", `"https://example.com/a" + ${long(")")}.repeat(2)`, "a", 1],
  ["an address before entities", `"www.example.com/a" + ${long("&a;")}.repeat(2)`, "a", 1],
] as const;

describe("a message the parser is slow to read", () => {
  it.each(SLOW)(
    "draws %s, as typed, and the page still answers",
    async (_name, text) => {
      const kept = `(() => {
        const text = ${text};
        const bubble = document.createElement("div");
        bubble.innerHTML = lib.renderMarkdown(text);
        document.body.append(bubble);
        return {
          asTyped: bubble.textContent === text.replaceAll("\\n", ""),
          paragraphs: bubble.querySelectorAll("p").length,
          height: bubble.offsetHeight > 0,
        };
      })()`;
      expect(await answer(kept)).toEqual({ asTyped: true, paragraphs: 1, height: true });
    },
    20_000,
  );

  it.each(AT_ONCE)(
    "formats %s, and the page still answers",
    async (_name, text, tag, count) => {
      const formatted = `(() => {
        const bubble = document.createElement("div");
        bubble.innerHTML = lib.renderMarkdown(${text});
        document.body.append(bubble);
        return { tags: bubble.querySelectorAll("${tag}").length, height: bubble.offsetHeight > 0 };
      })()`;
      expect(await answer(formatted)).toEqual({ tags: count, height: true });
    },
    20_000,
  );

  // The preview reads through the same metered parser, so a few texts show that it keeps to the limit.
  it.each([BULLET_LOG, MANY_BULLETS, LONG_WORD])(
    "reads %s, as typed in the thread preview",
    async (_name, text) => {
      const preview = `(() => {
        const text = ${text};
        return lib.markdownToText(text) === text.replace(/\\s+/g, " ").trim();
      })()`;
      expect(await answer(preview)).toBe(true);
    },
    20_000,
  );
});

const SPACES = `" ".repeat(${256 * 1024})`;

// With line breaks kept, the parser looked for a line's end from each space, over the rest of the run.
const RUNS = [
  ["between two letters", `"a" + ${SPACES} + "b **c**"`],
  ["after the last letter", `"**c** a" + ${SPACES}`],
  ["before a line's end", `"**c** a" + ${SPACES} + "\\nb"`],
  ["in emphasis", `"**a" + ${SPACES} + "b**"`],
  ["in a table's cell", `"|a|\\n|-|\\n|**b**" + ${SPACES} + "c|"`],
] as const;

describe("a message with 256 KB of spaces in one line", () => {
  it.each(RUNS)(
    "draws them %s, formatted, and the page still answers",
    async (_name, text) => {
      const counted = `(() => {
        const bubble = document.createElement("div");
        bubble.innerHTML = lib.renderMarkdown(${text});
        document.body.append(bubble);
        return { bold: bubble.querySelectorAll("strong").length, height: bubble.offsetHeight > 0 };
      })()`;
      expect(await answer(counted)).toEqual({ bold: 1, height: true });
    },
    20_000,
  );

  it.each(RUNS)(
    "reads them %s in the thread preview, formatted",
    async (_name, text) => {
      const preview = `/[*|]/.test(lib.markdownToText(${text}))`;
      expect(await answer(preview)).toBe(false);
    },
    20_000,
  );
});

/** Texts the parser reads fast, in which each list ends where the next one starts. */
const LISTS = [
  ["60,000 lists of one item", `"- a\\n+ b\\n".repeat(30000)`, 60_000],
  ["15,000 steps with bullets", `"1. Step\\n\\n- one\\n- two\\n\\n".repeat(15000)`, 45_000],
] as const;

describe("a long message of many short lists", () => {
  it.each(LISTS)(
    "draws %s as lists, and the page still answers",
    async (_name, text, items) => {
      const counted = `(() => {
        const bubble = document.createElement("div");
        bubble.innerHTML = lib.renderMarkdown(${text});
        document.body.append(bubble);
        return bubble.querySelectorAll("li").length;
      })()`;
      expect(await answer(counted)).toBe(items);
    },
    20_000,
  );
});
