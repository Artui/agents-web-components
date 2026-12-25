import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import schema from "../docs/contract/skill-editor.schema.json";
import { SkillEditorClient } from "../src/skills/skill_editor_client.js";
import recorded from "./fixtures/skill_editor.json";
import { type Case, validatorFor, withRequired } from "./helpers/contract_schema.js";

const answers = recorded.answers as Record<string, { status: number; body: unknown }>;
const DEFS: Record<string, string> = {
  listEmpty: "list",
  list: "list",
  scopedList: "list",
  created: "skill",
  updated: "skill",
  disabled: "skill",
  enabled: "skill",
  scopedCreated: "skill",
  invalidName: "error",
  missingDescription: "error",
  notFound: "error",
  unsupportedMediaType: "error",
  unauthenticated: "error",
  refused: "error",
  limit: "error",
};
const cases: Case[] = Object.entries(DEFS).map(([key, def]) => ({
  key,
  def,
  body: (answers[key] as { body: unknown }).body,
}));

describe("skill-editor.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(DEFS).sort()).toEqual(Object.keys(answers).sort());
  });

  it.each(cases)("$key validates as $def", ({ def, body }) => {
    expect(validatorFor(schema)(def, body)).toBeNull();
  });

  it("validates the skills-changed event", () => {
    expect(validatorFor(schema)("skillsChanged", recorded.skillsChanged)).toBeNull();
  });

  it("fails a recorded skill once the server-only scope key is required", () => {
    const check = validatorFor(withRequired(schema, "skill", "scope"));
    expect(check("skill", (answers["created"] as { body: unknown }).body)).not.toBeNull();
  });

  it("fails a skill that lacks a key the parser needs", () => {
    const { body: _body, ...rest } = (answers["created"] as { body: Record<string, unknown> })
      .body as Record<string, unknown>;
    expect(validatorFor(schema)("skill", rest)).not.toBeNull();
  });
});

describe("the optional scope keys", () => {
  const skill = (answers["created"] as { body: Record<string, unknown> }).body;
  const draft = { ...skill, name: "weekly-report" };

  it.each([
    ["skill", skill, "scopes", ["shared"], "shared"],
    ["skill", skill, "scopes", [], [1]],
    ["list", { skills: [] }, "createScopes", ["personal", "shared"], "personal"],
    ["draft", draft, "scope", "shared", ["shared"]],
  ])("%s takes a body without its key, or with a typed one", (def, body, key, right, wrong) => {
    const check = validatorFor(schema);
    expect(check(def, body)).toBeNull();
    expect(check(def, { ...body, [key]: right })).toBeNull();
    expect(check(def, { ...body, [key]: wrong })).not.toBeNull();
  });
});

describe("the page's scope examples, which nothing recorded", () => {
  const page = readFileSync("docs/contract/skill-editor.md", "utf8");
  const section = page.split("## Scopes")[1]?.split("## Writes and refusals")[0] ?? "";
  const examples = [...section.matchAll(/```json\n([\s\S]*?)```/g)].map(
    (match) => JSON.parse(match[1] as string) as { body: unknown },
  );

  it("validate as the list, the moved skill and the refusal", () => {
    expect(section).toContain("**not recorded**");
    const check = validatorFor(schema);
    expect(examples).toHaveLength(3);
    for (const [index, def] of ["list", "skill", "error"].entries()) {
      expect(check(def, examples[index]?.body), def).toBeNull();
    }
  });
});

describe("the component's parser accepts the recorded bodies", () => {
  it.each(cases.filter((entry) => entry.def === "list"))(
    "$key lists every skill",
    async ({ body }) => {
      const request = async () => new Response(JSON.stringify(body), { status: 200 });
      const result = await new SkillEditorClient("/e/", request).list();
      const skills = (body as { skills: { id: string }[] }).skills;
      expect(result.ok && result.value.map((skill) => skill.id)).toEqual(
        skills.map((skill) => skill.id),
      );
    },
  );

  it.each(cases.filter((entry) => entry.def === "skill"))(
    "$key reads as one skill",
    async ({ body }) => {
      const request = async () => new Response(JSON.stringify(body), { status: 200 });
      const result = await new SkillEditorClient("/e/", request).setEnabled("1", true);
      expect(result.ok && result.value.id).toBe((body as { id: string }).id);
    },
  );
});
