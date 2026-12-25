import { describe, expect, it } from "vitest";
import { measureNesting } from "../src/ui/transcript/measure_nesting.js";

/**
 * What the measure must not add up, however often an answer repeats it. What it must add up is in `browser/render_markdown_deep.browser.test.ts`, beside the real parser.
 */
describe("measureNesting, the elements open at once", () => {
  it("counts each open element", () => {
    expect(measureNesting("<div>".repeat(5)).open).toBe(5);
  });

  it("keeps the most there were", () => {
    expect(measureNesting("<div><p>x</p></div><hr>").open).toBe(2);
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
    expect(measureNesting(unit.repeat(50)).open).toBeLessThanOrEqual(5);
  });

  it("adds up an item inside another's list", () => {
    expect(measureNesting("<ul><li>".repeat(3)).open).toBe(6);
  });

  it("adds up templates, closed or not", () => {
    expect(measureNesting("<template></template>".repeat(6)).open).toBe(6);
  });
});

describe("measureNesting, what a browser could reopen", () => {
  it.each([
    ["nothing where no formatting is open", "<p>x</p><ul><li>y</ul>", 0],
    ["a closed tag while it is open", "<b>x</b><p>y</p>", 1],
    ["the square of the open tags, for each tag", "<b><i><p>x</p>", 1 + 4 + 4 + 4],
    ["no more than three tags alike", "<b><b><b><b><p>", 1 + 4 + 9 + 9 + 9],
    ["the first of four alike to close as nothing", "<b><b><b><b></b></b>", 1 + 4 + 9 + 9 + 9 + 4],
    ["tags that differ in an attribute", "<b><b><b><b id=1><p>", 1 + 4 + 9 + 16 + 16],
    [
      "each tag whose end is in doubt",
      `<b title='><b title="><b title="><b title=">`,
      1 + 4 + 9 + 16,
    ],
  ])("adds up %s", (_name, html, reopening) => {
    expect(measureNesting(html).reopening).toBe(reopening);
  });

  it("adds up a long tag as more than one", () => {
    expect(measureNesting(`<a title=${"y".repeat(2_000)}><p>`).reopening).toBe(3 ** 2 * 2);
    expect(measureNesting(`<a title=${"y".repeat(2_000)}></a><p>`).reopening).toBe(3 ** 2);
  });

  it("takes a tag whose end is in doubt to run to the end of the text", () => {
    expect(measureNesting(`<a title=">${"y".repeat(2_000)}<p>`).reopening).toBe(3 ** 2 * 2);
  });

  it("adds up the text after such tags once, however many there are", () => {
    const html = `<a title='><a title=">${"y".repeat(2_000)}">`;

    expect(measureNesting(html).reopening).toBe(3 ** 2 + 4 ** 2);
  });
});

describe("measureNesting, a > inside a quoted attribute value", () => {
  it.each([
    ["an opening tag", '<a title="File > Save">the menu</a><p></p><p></p>', 1, 1],
    ["a closing tag", '<div></div title=">"><p></p>', 1, 0],
    ["single quotes", "<b title='>'></b>", 1, 1],
  ])("ends %s at the > after its quotes", (_name, html, open, reopening) => {
    expect(measureNesting(html)).toEqual({ open, reopening });
  });

  it.each([
    ["in a comment", '<!-- <a x=" --><div><div> ">'],
    ["after CDATA's opening", '<![CDATA[ <a x="><div><div> ">'],
    ["in an element read as text", '<style><a x="</style><div><div> ">'],
    ["after a tag in doubt", '<x y=a"b c="><a t=" ><div><div> ">'],
  ])("is followed by no quote %s, so no tag is passed over", (_name, html) => {
    expect(measureNesting(html).open).toBe(4);
  });
});
