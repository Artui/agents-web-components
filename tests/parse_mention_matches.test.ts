import { describe, expect, it } from "vitest";
import { parseMentionMatches } from "../src/core/parse_mention_matches.js";
import recorded from "./fixtures/mentions.json";

const ANA = { id: "42", kind: "person", label: "Ana Silva" };

describe("parseMentionMatches", () => {
  it.each(["suggestions", "matches", "threads", "noMatches"] as const)(
    "keeps every match in django-ag-ui's %s",
    (name) => {
      const { body } = recorded.answers[name];
      expect(parseMentionMatches(body)).toEqual(body);
    },
  );

  it.each([
    ["an id that is a number", { ...ANA, id: 42 }],
    ["no kind", { id: "42", label: "Ana Silva" }],
    ["no label", { id: "42", kind: "person" }],
    ["a blank label", { ...ANA, label: " " }],
    ["a description that is no string", { ...ANA, description: 7 }],
    ["null", null],
  ])("drops an entry with %s and keeps the next", (_what, entry) => {
    expect(parseMentionMatches([entry, ANA])).toEqual([ANA]);
  });

  it("tells an answer that is no list from an empty one", () => {
    expect(parseMentionMatches(recorded.answers.throttled.body)).toBeNull();
    expect(parseMentionMatches([])).toEqual([]);
  });
});
