import { describe, expect, it } from "vitest";
import { escapeUnseen } from "../src/ui/interrupts/escape_unseen.js";

describe("escapeUnseen", () => {
  it("leaves what reads as written: text, a tab, a line feed and a Windows line break", () => {
    const text = "Ana \u00e9\tRoy\n\u05e9\u05dc\u05d5\u05dd\r\n\u{1f468}";

    expect(escapeUnseen(text)).toBe(text);
  });

  it.each([
    ["a control", "\u001b", String.raw`\u001b`],
    ["a return on its own", "\r", String.raw`\u000d`],
    ["a format character", "\u202e", String.raw`\u202e`],
    ["a soft hyphen", "\u00ad", String.raw`\u00ad`],
    ["a variation selector", "\ufe0f", String.raw`\ufe0f`],
    ["a line separator", "\u2028", String.raw`\u2028`],
    ["a paragraph separator", "\u2029", String.raw`\u2029`],
    ["a tag character, as both its UTF-16 units", "\u{e0041}", String.raw`\udb40\udc41`],
  ])("writes %s as its JSON escape", (_, found, written) => {
    expect(escapeUnseen(`a${found}b`)).toBe(`a${written}b`);
  });
});
