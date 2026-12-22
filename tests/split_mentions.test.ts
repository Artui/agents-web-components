import { describe, expect, it } from "vitest";
import type { MentionRef } from "../src/core/mention.js";
import { splitMentions } from "../src/core/split_mentions.js";
import { standingMentions } from "../src/core/standing_mentions.js";

const named = (text: string, id = text): MentionRef => ({ id, kind: "k", label: text, text });

describe("splitMentions", () => {
  it.each([
    ["no mention", "plain", [], ["plain"]],
    ["one that is not there", "plain", ["@Ana"], ["plain"]],
    [
      "one at the start and one at the end",
      "@Ana and #Plan",
      ["@Ana", "#Plan"],
      ["", "@Ana", " and ", "#Plan", ""],
    ],
    ["every place one stands", "@Ana, @Ana", ["@Ana"], ["", "@Ana", ", ", "@Ana", ""]],
    [
      "the longer of two that start together",
      "@Ana Silva, @Ana",
      ["@Ana", "@Ana Silva"],
      ["", "@Ana Silva", ", ", "@Ana", ""],
    ],
    [
      "characters a pattern would read",
      "a $1.50 (x) [y]\\ b",
      ["$1.50 (x) [y]\\"],
      ["a ", "$1.50 (x) [y]\\", " b"],
    ],
    ["a dot as itself alone", "@axb", ["@a.b"], ["@axb"]],
    ["an empty text as nothing", "ab", [""], ["ab"]],
  ])("cuts at %s", (_, content, texts, pieces) => {
    expect(
      splitMentions(
        content,
        texts.map((text) => named(text)),
      ),
    ).toEqual(pieces);
    expect(pieces.join("")).toBe(content);
  });
});

describe("standingMentions", () => {
  it("keeps the order they were given in, and both of two with one text", () => {
    const [plan, ana, other] = [named("#Plan"), named("@Ana", "1"), named("@Ana", "2")];
    expect(standingMentions("@Ana #Plan", [plan, ana, other])).toEqual([plan, ana, other]);
  });

  it("drops one whose text is only the start of another's", () => {
    const [short, long] = [named("@Ana"), named("@Ana Silva")];
    expect(standingMentions("Ask @Ana Silva", [short, long])).toEqual([long]);
  });

  it("does not take the plain text around a mention for one", () => {
    expect(standingMentions("@Ana", [named("@Ana"), named("")])).toEqual([named("@Ana")]);
  });
});
