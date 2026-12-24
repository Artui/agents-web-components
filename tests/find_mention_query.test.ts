import { describe, expect, it } from "vitest";
import { findMentionQuery } from "../src/core/find_mention_query.js";

const PEOPLE = { name: "people", trigger: "@", label: "People" };
const THREADS = { name: "threads", trigger: "#", label: "Conversations" };
const find = (before: string) => findMentionQuery(before, [PEOPLE, THREADS]);

describe("findMentionQuery", () => {
  it.each([
    ["at the start of the text", "@an", { trigger: PEOPLE, start: 0, text: "an" }],
    ["after a space", "Ask @an", { trigger: PEOPLE, start: 4, text: "an" }],
    ["after a line break", "Hi\n#pl", { trigger: THREADS, start: 3, text: "pl" }],
    ["after an opening bracket", "(@an", { trigger: PEOPLE, start: 1, text: "an" }],
    ["with nothing after it", "Ask @", { trigger: PEOPLE, start: 4, text: "" }],
    ["holding a later one inside the word", "@a#b", { trigger: PEOPLE, start: 0, text: "a#b" }],
  ])("finds a trigger %s", (_where, before, expected) => {
    expect(find(before)).toEqual(expected);
  });

  it.each([
    ["an address", "a@b.com"],
    ["a heading", "# Heading"],
    ["a trigger ended by a space", "@ana "],
    ["a trigger ended by a no-break space", "@ana\u00a0s"],
    ["a trigger after a letter", "issue#12"],
    ["a character no source names", "~an"],
    ["no text", ""],
  ])("finds nothing in %s", (_what, before) => {
    expect(find(before)).toBeNull();
  });

  it("searches for 100 characters and no more", () => {
    expect(find(`@${"a".repeat(100)}`)?.text).toHaveLength(100);
    expect(find(`@${"a".repeat(101)}`)).toBeNull();
  });
});

describe("findMentionQuery with an emoji trigger", () => {
  // Two UTF-16 units each, and both begin with the same one.
  const UP = { name: "up", trigger: "\u{1F44D}", label: "Up" };
  const DOWN = { name: "down", trigger: "\u{1F44E}", label: "Down" };
  const findEmoji = (before: string) => findMentionQuery(before, [PEOPLE, UP, DOWN]);

  it.each([
    ["at the start of the text", "\u{1F44D}an", { trigger: UP, start: 0, text: "an" }],
    ["after a space", "Ask \u{1F44E}an", { trigger: DOWN, start: 4, text: "an" }],
    ["after an opening bracket", "(\u{1F44D}an", { trigger: UP, start: 1, text: "an" }],
    ["with nothing after it", "Ask \u{1F44D}", { trigger: UP, start: 4, text: "" }],
    ["holding a second one", "\u{1F44D}\u{1F44D}", { trigger: UP, start: 0, text: "\u{1F44D}" }],
  ])("finds it %s", (_where, before, expected) => {
    expect(findEmoji(before)).toEqual(expected);
  });

  it.each([
    ["inside a word", "a\u{1F44D}b"],
    ["ended by a space", "\u{1F44D}ana "],
    ["that only shares its first unit with a named one", "\u{1F44C}an"],
    ["before an at sign", "\u{1F600}@an"],
    ["in an address", "a@b.com"],
  ])("finds nothing for one %s", (_what, before) => {
    expect(findEmoji(before)).toBeNull();
  });

  it("searches for 100 characters and no more", () => {
    expect(findEmoji(`\u{1F44D}${"a".repeat(100)}`)?.text).toHaveLength(100);
    expect(findEmoji(`\u{1F44D}${"a".repeat(101)}`)).toBeNull();
  });
});

describe("findMentionQuery after what an emoji picker adds", () => {
  const UP = { name: "up", trigger: "\u{1F44D}", label: "Up" };
  const POINT = { name: "point", trigger: "\u261D", label: "Point" };
  const findAdded = (before: string) => findMentionQuery(before, [PEOPLE, THREADS, UP, POINT]);

  it.each([
    ["an emoji presentation selector", "Ask \u261D\uFE0Fan", { trigger: POINT, text: "an" }],
    ["a text presentation selector", "Ask \u261D\uFE0Ean", { trigger: POINT, text: "an" }],
    ["the lightest skin tone", "Ask \u{1F44D}\u{1F3FB}an", { trigger: UP, text: "an" }],
    ["the darkest skin tone", "Ask \u{1F44D}\u{1F3FF}an", { trigger: UP, text: "an" }],
    ["a selector with nothing after it", "Ask \u261D\uFE0F", { trigger: POINT, text: "" }],
    ["a skin tone with nothing after it", "Ask \u{1F44D}\u{1F3FD}", { trigger: UP, text: "" }],
  ])("searches for what follows %s", (_what, before, expected) => {
    expect(findAdded(before)).toEqual({ ...expected, start: 4 });
  });

  it.each([
    ["a second selector", "\u261D\uFE0F\uFE0F", "\uFE0F"],
    ["one that is not right after the trigger", "\u{1F44D}a\u{1F3FD}", "a\u{1F3FD}"],
    ["the character before the first skin tone", "\u{1F44D}\u{1F3FA}", "\u{1F3FA}"],
  ])("keeps %s in the text", (_what, before, text) => {
    expect(findAdded(before)?.text).toBe(text);
  });

  it.each([
    ["a selector", "\u261D\uFE0F"],
    ["a skin tone", "\u{1F44D}\u{1F3FD}"],
  ])("counts the 100 characters from after %s", (_what, prefix) => {
    expect(findAdded(`${prefix}${"a".repeat(100)}`)?.text).toHaveLength(100);
    expect(findAdded(`${prefix}${"a".repeat(101)}`)).toBeNull();
  });
});
