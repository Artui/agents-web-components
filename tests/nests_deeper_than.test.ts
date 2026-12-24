import { describe, expect, it } from "vitest";
import { nestsDeeperThan } from "../src/ui/transcript/nests_deeper_than.js";

/**
 * What a count of open elements must not add up, however often an answer repeats it. What it
 * must add up is in `browser/render_markdown_deep.browser.test.ts`, beside the real parser.
 */
describe("nestsDeeperThan", () => {
  it("allows the limit and refuses one more", () => {
    expect(nestsDeeperThan("<div>".repeat(5), 5)).toBe(false);
    expect(nestsDeeperThan("<div>".repeat(6), 5)).toBe(true);
  });

  it.each([
    ["closed elements", "<div><b>x</b></div>"],
    ["closed elements in another case", "<DIV></div>"],
    ["attributes", `<a href="/x?a=1&amp;b=2" title='it is "so"' data-n=1 download>x</a >`],
    ["elements with no content", '<br><hr/><img src="x"><input type="checkbox" checked><wbr>'],
    ["items left open", "<li>x"],
    ["paragraphs left open", "<p>x"],
    ["terms left open", "<dt>x"],
    ["comments", "<!-- one <b>two</b> -->"],
    ["CDATA sections", "<![CDATA[ x ]]>"],
    ["declarations", "<!doctype html><?xml version='1.0'?></>"],
    ["a closing tag alone", "</div>"],
    ["escaped tags", "&lt;div&gt; 1 < 2 <3"],
  ])("does not add up %s", (_name, unit) => {
    expect(nestsDeeperThan(unit.repeat(50), 5)).toBe(false);
  });

  it("adds up an item inside another's list", () => {
    expect(nestsDeeperThan("<ul><li>".repeat(3), 5)).toBe(true);
  });

  it("adds up templates, closed or not", () => {
    expect(nestsDeeperThan("<template></template>".repeat(6), 5)).toBe(true);
  });
});
