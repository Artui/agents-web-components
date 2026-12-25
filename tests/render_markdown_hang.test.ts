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
