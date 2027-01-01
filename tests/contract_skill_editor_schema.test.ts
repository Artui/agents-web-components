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
  placingListEmpty: "list",
  placingList: "list",
  placingListCannotShare: "list",
  listAfterMoveLeavesCaller: "list",
  createdInDefaultScope: "skill",
  createdShared: "skill",
  moveShared: "skill",
  movePersonal: "skill",
  moveLeavesCaller: "skill",
  createScopeInvalid: "error",
  moveNameTaken: "error",
  moveScopeRefused: "error",
  moveForbidden: "error",
  limit: "error",
  managingList: "list",
  managingListReadOnly: "list",
  readOnlyRefused: "error",
  copied: "skill",
  managingListCopied: "list",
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

describe("the contract page's examples", () => {
  const page = readFileSync("docs/contract/skill-editor.md", "utf8");
  const shown = [...page.matchAll(/(?:<!-- def: (\w+) -->\n)?```json\n([\s\S]*?)```/g)].map(
    (match) => ({ def: match[1], body: JSON.parse(match[2] as string) as unknown }),
  );
  const examples = shown.filter((each) => each.def === undefined).map((each) => each.body);

  it("validate as the $defs entry they are marked with, where no server has sent them yet", () => {
    const marked = shown.filter((each) => each.def !== undefined);
    expect(marked.map((each) => each.def)).toEqual(["list", "skill"]);
    for (const { def, body } of marked) {
      expect(validatorFor(schema)(def as string, body)).toBeNull();
    }
  });

  it("are each a recorded answer, or the recorded event, where they have no mark", () => {
    const quoted = [...Object.values(answers), recorded.skillsChanged];
    expect(examples).toHaveLength(15);
    for (const example of examples) {
      expect(quoted).toContainEqual(example);
    }
  });

  it("show the moves and their refusals", () => {
    for (const key of ["placingList", "moveShared", "moveLeavesCaller", "moveNameTaken"]) {
      expect(examples, key).toContainEqual(answers[key]);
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
      expect(result.ok && result.value.skills.map((skill) => skill.id)).toEqual(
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
