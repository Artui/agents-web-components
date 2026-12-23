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

  it("keeps the first of two that share a character or a name", () => {
    const list = [PEOPLE, { ...PEOPLE, name: "teams" }, { ...PEOPLE, trigger: "#" }];
    expect(parseMentionTriggers(list)).toEqual([PEOPLE]);
  });

  it.each([null, { triggers: [PEOPLE] }, "@"])("reads %j as none", (value) => {
    expect(parseMentionTriggers(value)).toEqual([]);
  });
});
