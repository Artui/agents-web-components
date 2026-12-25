import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Marked, Parser } from "marked";
import { describe, expect, it } from "vitest";
import { readMarkdown } from "../src/ui/transcript/read_markdown.js";

const plain = new Marked({ gfm: true, breaks: true });

const lines = (count: number, line: (index: number) => string): string =>
  Array.from({ length: count }, (_, index) => line(index)).join("\n");

const SENTENCE = "The **quick** brown fox [jumps](https://example.com) over `the` lazy dog.";
const LOG = "2026-01-01 12:00:00 INFO the worker finished job 7 in 12 ms";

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

const docs = (): string[] =>
  readdirSync("docs")
    .filter((name) => name.endsWith(".md"))
    .map((name) => join("docs", name));

describe("readMarkdown", () => {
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
  ])("reads %s as marked does", (_name, text) => {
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
  ])("gives up on %s", (_name, text) => {
    expect(() => readMarkdown(text)).toThrow(new RangeError("The text takes too long to read"));
  });
});
