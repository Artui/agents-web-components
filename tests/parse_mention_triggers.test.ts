import { describe, expect, it } from "vitest";
import { parseMentionTriggers } from "../src/core/parse_mention_triggers.js";
import recorded from "./fixtures/mentions.json";

const PEOPLE = { name: "people", trigger: "@", label: "People" };

describe("parseMentionTriggers", () => {
  it("keeps every trigger django-ag-ui sends", () => {
    const { body } = recorded.answers.triggers;
    expect(body).toHaveLength(2);
    expect(parseMentionTriggers(body)).toEqual(body);
  });

  it.each([
    ["two characters", { ...PEOPLE, trigger: "@@" }],
    ["an emoji of two code points", { ...PEOPLE, trigger: "\u{1F44D}\u{1F3FD}" }],
    ["the skills' slash", { ...PEOPLE, trigger: "/" }],
    ["a letter", { ...PEOPLE, trigger: "a" }],
    ["a digit", { ...PEOPLE, trigger: "7" }],
    ["a space", { ...PEOPLE, trigger: " " }],
    ["a trigger that is no string", { ...PEOPLE, trigger: 7 }],
    ["a trigger that only reads as one", { ...PEOPLE, trigger: ["@"] }],
    ["an empty name", { ...PEOPLE, name: "" }],
    ["no name", { trigger: "@", label: "People" }],
    ["no label", { name: "people", trigger: "@" }],
    ["null", null],
  ])("drops an entry with %s and keeps the next", (_what, entry) => {
    expect(parseMentionTriggers([entry, PEOPLE])).toEqual([PEOPLE]);
  });

  it("keeps an emoji of one code point, though it is two UTF-16 units", () => {
    const list = [{ ...PEOPLE, trigger: "\u{1F44D}" }];
    expect(parseMentionTriggers(list)).toEqual(list);
  });

  it("keeps the first of two that share a character or a name", () => {
    const list = [PEOPLE, { ...PEOPLE, name: "teams" }, { ...PEOPLE, trigger: "#" }];
    expect(parseMentionTriggers(list)).toEqual([PEOPLE]);
  });

  it.each([null, { triggers: [PEOPLE] }, "@"])("reads %j as none", (value) => {
    expect(parseMentionTriggers(value)).toEqual([]);
  });
});
