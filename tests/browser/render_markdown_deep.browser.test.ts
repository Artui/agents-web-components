/**
 * The parser recurses once per nesting level, so a text nested past the engine's stack
 * makes it throw. In Chromium: the fallback reaches `innerHTML`, and only a real
 * sanitiser and a real layout say what is drawn.
 */

import { afterEach, describe, expect, it } from "vitest";
import { renderMarkdown } from "../../src/ui/transcript/render_markdown.js";

const DEEP = ">".repeat(20_000);

function drawn(html: string): HTMLElement {
  const host = document.createElement("div");
  // Long enough to leave the screen if it could not wrap.
  host.style.cssText = "width: 300px; overflow-wrap: break-word";
  host.innerHTML = html;
  document.body.append(host);
  return host;
}

/** What the layout shows, so a `<br>` reads as the break it draws. */
// biome-ignore lint/performance/useDomNodeTextContent: textContent has no line breaks.
const onScreen = (host: HTMLElement): string => host.innerText;

const tagsIn = (host: HTMLElement): string[] =>
  [...host.querySelectorAll("*")].map((element) => element.localName);

afterEach(() => {
  document.body.replaceChildren();
});

describe("renderMarkdown, a text nested past the parser's limit", () => {
  it("draws the text as typed", () => {
    const text = `${DEEP} needle`;

    const host = drawn(renderMarkdown(text));

    expect(onScreen(host)).toBe(text);
    expect(tagsIn(host)).toEqual(["p"]);
  });

  it("draws nested lists past the limit too", () => {
    const text = `${"- ".repeat(20_000)}needle`;

    expect(drawn(renderMarkdown(text)).textContent).toBe(text);
  });

  it("keeps the line breaks, however they are written", () => {
    const host = drawn(renderMarkdown(`one\ntwo\r\nthree\rfour\n\nsix\n${DEEP}`));

    expect(onScreen(host).split("\n").slice(0, 6)).toEqual([
      "one",
      "two",
      "three",
      "four",
      "",
      "six",
    ]);
  });

  it.each([false, true])("shows markup as characters, with allowImages %s", (allowImages) => {
    const markup = [
      '<img src="x" onerror="globalThis.deepTextRan = true">',
      "<script>globalThis.deepTextRan = true</script>",
      '<a href="https://attacker.example/">link</a> <b>bold</b>',
      "&amp; &lt;i&gt; </p><p>",
    ].join("\n");

    // The nesting goes first: after an HTML block the parser would take it as more HTML.
    const host = drawn(renderMarkdown(`${DEEP}\n${markup}`, { allowImages }));

    expect(onScreen(host)).toBe(`${DEEP}\n${markup}`);
    expect(tagsIn(host).filter((tag) => tag !== "br")).toEqual(["p"]);
    expect("deepTextRan" in globalThis).toBe(false);
  });
});

/** How many elements deep the browser itself nests `html`. Chromium stops at about 512. */
function depthOf(html: string): number {
  let depth = 0;
  let level: Element[] = [new DOMParser().parseFromString(html, "text/html").body];
  while (level.length > 0) {
    level = level.flatMap((element) => [...element.children]);
    depth += 1;
  }
  return depth;
}

// The browser reads each of these as one more open element, where a plain count of tags does not.
const DODGES = [
  ["a closing tag of another element", "<div></span>"],
  ["a closing tag for nothing", "<div></nothing>"],
  ["a closing tag in a comment", "<div><!-- </div> -->"],
  ["a closing tag after an empty comment", "<div><!--><b></b><!-- --></b><!-- </div> -->"],
  ["a closing tag in a declaration", "<div><!x </div>"],
  ["a closing tag in an attribute", '<div title="></div>">'],
  ["a closing tag in a void element's attribute", '<div><br title="></div>">'],
  ["a closing tag in a closing tag's attribute", '<div></b title="></div>">'],
  ["a closing tag behind a stray quote", `<div ="='"></div><div ="='">`],
  ["a closing tag in a style", "<div><style></div></style>"],
  ["a comment opened in a style", "<div><style><!-- </style>"],
  ["a closing tag in a CDATA section", "<svg><g><![CDATA[></g></svg>]]>"],
  ["a closing tag after what only looks like CDATA", "<div><![cdata[</div>"],
  ["a closing tag that differs by a Kelvin sign", "<x-k></x-\u212a>"],
  ["mixed names", "<div><span><section>"],
  ["mixed case", "<DIV><dIv>"],
  ["a self-closed tag", "<div/>"],
] as const;

describe("renderMarkdown, HTML nested past the cap", () => {
  it.each(DODGES)("counts %s", (_name, unit) => {
    // A line that starts with a `<div>` is an HTML block, which the parser passes on as it is.
    const text = `<div>${unit.repeat(1_500)}`;

    expect(depthOf(text)).toBeGreaterThan(400);
    expect(drawn(renderMarkdown(text)).textContent).toBe(text);
  });

  it.each(["svg", "math"])("counts the empty elements that nest inside one %s", (root) => {
    const text = `<div><${root}>${"<link>".repeat(1_500)}`;

    expect(depthOf(text)).toBeGreaterThan(400);
    expect(drawn(renderMarkdown(text)).textContent).toBe(text);
  });

  it("draws HTML nested well past what an answer holds", () => {
    const host = drawn(renderMarkdown(`${"<div>".repeat(400)}**needle**${"</div>".repeat(400)}`));

    expect(host.textContent).toBe("**needle**");
  });
});

describe("renderMarkdown, a long ordinary answer", () => {
  const COUNT = 1_500;
  const each = (line: (index: number) => string): string =>
    Array.from({ length: COUNT }, (_, index) => line(index)).join("\n");

  it("draws its lists, quotes and tables", () => {
    const text = [
      each((index) => `- item ${index}\n  - **inner** ${index}`),
      each((index) => `- [x] task ${index}`),
      each((index) => `> quote ${index}\n> > reply\n`),
      `| a | b |\n|---|---|\n${each((index) => `| ${index} | one<br>two |`)}`,
      each((index) => `Paragraph ${index} with \`<div>\` and <kbd>Ctrl</kbd>.\n`),
      `\`\`\`html\n${each(() => "<template><div>")}\n\`\`\``,
    ].join("\n\n");

    const host = drawn(renderMarkdown(text));

    const counts = Object.fromEntries(
      ["ul ul > li > strong", "blockquote blockquote", "tbody > tr", "td > br", "p > code"].map(
        (selector) => [selector, host.querySelectorAll(selector).length],
      ),
    );
    expect(counts).toEqual({
      "ul ul > li > strong": COUNT,
      "blockquote blockquote": COUNT,
      "tbody > tr": COUNT,
      "td > br": COUNT,
      "p > code": COUNT,
    });
    expect(host.querySelector("pre > code.language-html")?.textContent).toContain("<template>");
  });

  it("draws raw HTML whose items are left open, as HTML allows", () => {
    const list = `<ul>${each((index) => `<li>item ${index}`)}</ul>`;

    const host = drawn(renderMarkdown(`${list}\n\n**after**`));

    expect(host.querySelectorAll("ul > li")).toHaveLength(COUNT);
    expect(host.querySelector("strong")?.textContent).toBe("after");
  });
});
