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
