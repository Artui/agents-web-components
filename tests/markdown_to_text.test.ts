import { describe, expect, it } from "vitest";
import { markdownToText } from "../src/ui/history/markdown_to_text.js";

describe("markdownToText", () => {
  it.each([
    ["emphasis", "**bold**, _italic_ and ~~struck~~", "bold, italic and struck"],
    ["a heading and a paragraph", "# Title\n\nBody", "Title Body"],
    ["a link", "see [the report](https://example.com/r)", "see the report"],
    ["a bare address", "see https://example.com", "see https://example.com"],
    ["an image", "before ![alt](https://example.com/i.png) after", "before after"],
    ["inline code", "run `make test` now", "run make test now"],
    ["a fenced block", "```js\nconst a = 1;\n```", "const a = 1;"],
    ["nested lists", "- one\n  - two\n- three", "one two three"],
    ["a task list", "- [x] done\n- [ ] open", "done open"],
    ["a quote", "> first\n>\n> second", "first second"],
    ["a table", "| a | b |\n|---|---|\n| **1** | 2 |", "a b 1 2"],
    ["a rule and a link definition", "up\n\n---\n\n[r]: https://example.com\n\ndown", "up down"],
    ["a line break", "one  \ntwo\nthree", "one two three"],
    ["an escape", "2 \\* 3", "2 * 3"],
    ["raw HTML", "use <b>this</b>", "use <b>this</b>"],
    ["plain text", "snake_case and 2 * 3 < 7 & more", "snake_case and 2 * 3 < 7 & more"],
    ["an unclosed marker", "**Total is 4…", "**Total is 4…"],
    ["nothing", "  \n ", ""],
  ])("reads %s", (_name, markdown, text) => {
    expect(markdownToText(markdown)).toBe(text);
  });

  it("gives a text nested past the parser's limit as it was typed, on one line", () => {
    const deep = ">".repeat(20_000);
    expect(markdownToText(`${deep} **one**\n\n  two `)).toBe(`${deep} **one** two`);
  });
});
