import { describe, expect, it } from "vitest";
import { parseEditorSkill } from "../src/skills/parse_editor_skill.js";
import recorded from "./fixtures/skill_editor.json";

const MANAGED = recorded.answers.managingListReadOnly.body.skills[1]?.managed;

/** What a row read from the wire says of who manages it. */
const read = (managed: unknown) =>
  parseEditorSkill({ ...recorded.answers.created.body, managed })?.managed;
const linked = (link: unknown) => read({ by: "Northwind", link });

describe("parseManaged", () => {
  it("reads every key the server sends, its own ones as they are", () => {
    expect(read(MANAGED)).toStrictEqual(MANAGED);
  });

  it("drops a key it does not know", () => {
    expect(read({ by: "Northwind", since: "2027-01-01" })).toStrictEqual({ by: "Northwind" });
  });

  it.each([
    ["an https address", "https://help.example/a", "https://help.example/a"],
    ["an http address", "http://help.example/a", "http://help.example/a"],
    ["a scheme in capitals", "HTTPS://help.example/a", "https://help.example/a"],
    ["a tab inside the host", "https://help.exa\tmple/a", "https://help.example/a"],
  ])("keeps %s, as the browser reads it", (_what, url, href) => {
    expect(linked({ url, label: "Why" })).toStrictEqual({
      by: "Northwind",
      link: { url: href, label: "Why" },
    });
  });

  it.each([
    ["a script", "javascript:alert(1)"],
    ["a script in capitals", "JavaScript:alert(1)"],
    ["a script behind a space", " javascript:alert(1)"],
    ["a script with a tab in its scheme", "java\tscript:alert(1)"],
    ["a script that holds an address", "javascript://https://help.example/%0aalert(1)"],
    ["a data address", "data:text/html,<script>alert(1)</script>"],
    ["a blob", "blob:https://help.example/1"],
    ["a file", "file:///etc/passwd"],
    ["a path", "/templates/"],
    ["an address without its scheme", "//help.example/a"],
    ["a scheme without its slashes", "https:templates"],
    ["an address without a host", "https://"],
    ["no text", 1],
  ])("keeps who manages the row and drops a link that is %s", (_what, url) => {
    expect(linked({ url, label: "Why" })).toStrictEqual({ by: "Northwind" });
  });

  it.each([
    ["a link that is a bare address", { link: "https://help.example/a" }],
    ["a link that is null", { link: null }],
    ["a link without its label", { link: { url: "https://help.example/a" } }],
    ["a link with a blank label", { link: { url: "https://help.example/a", label: " " } }],
    ["a reason that is no text", { reason: 1 }],
    ["a blank reason", { reason: " " }],
    ["custom keys that are a list", { custom: ["a"] }],
  ])("keeps who manages the row and drops %s", (_what, rest) => {
    expect(read({ by: "Northwind", ...rest })).toStrictEqual({ by: "Northwind" });
  });

  it.each([
    ["a name alone", "Northwind"],
    ["a list", ["Northwind"]],
    ["null", null],
    ["nobody", { reason: "r" }],
    ["a blank name", { by: " " }],
    ["a name that is no text", { by: 1 }],
  ])("reads the row as an ordinary one for %s", (_what, managed) => {
    const row = recorded.answers.created.body;
    expect(parseEditorSkill({ ...row, managed: { by: "Northwind" } })).toHaveProperty("managed");
    expect(parseEditorSkill({ ...row, managed })).toStrictEqual(row);
  });
});

describe("parseEditorSkill on what the caller may do with a skill", () => {
  const row = recorded.answers.created.body;

  it.each(["editable", "copyable"])("keeps %s only where it is false", (key) => {
    expect(parseEditorSkill({ ...row, [key]: false })).toStrictEqual({ ...row, [key]: false });
    for (const value of [true, null, 0, "false"]) {
      expect(parseEditorSkill({ ...row, [key]: value })).toStrictEqual(row);
    }
  });
});
