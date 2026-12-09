import { describe, expect, it } from "vitest";
import schema from "../docs/contract/skills.schema.json";
import { parseSkills } from "../src/skills/parse_skills.js";
import recorded from "./fixtures/skills.json";
import { type Case, validatorFor, withRequired } from "./helpers/contract_schema.js";

const answers = recorded.answers as Record<string, { status: number; body: unknown }>;
const DEFS: Record<string, string> = {
  catalog: "catalog",
  withStored: "catalog",
  unauthenticated: "error",
};
const cases: Case[] = Object.entries(DEFS).map(([key, def]) => ({
  key,
  def,
  body: (answers[key] as { body: unknown }).body,
}));
type Entry = Record<string, unknown>;

describe("skills.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(DEFS).sort()).toEqual(Object.keys(answers).sort());
  });

  it.each(cases)("$key validates as $def", ({ def, body }) => {
    expect(validatorFor(schema)(def, body)).toBeNull();
  });

  it("fails the recorded catalog once the optional prompt is required", () => {
    const check = validatorFor(withRequired(schema, "skill", "prompt"));
    expect(check("catalog", (answers["catalog"] as { body: unknown }).body)).not.toBeNull();
  });

  it("fails a skill without its title", () => {
    expect(validatorFor(schema)("skill", { name: "triage" })).not.toBeNull();
  });
});

describe("the component's parser accepts the recorded catalogs", () => {
  it.each(cases.filter((entry) => entry.def === "catalog"))(
    "$key keeps every skill",
    ({ body }) => {
      expect(parseSkills(body)).toEqual(body);
    },
  );

  it("reads a stored skill as server-resolved: no prompt, so a pick sends /name", () => {
    const stored = (answers["withStored"] as { body: Entry[] }).body.find(
      (skill) => skill["name"] === "weekly-report",
    );
    expect(stored).toEqual({
      name: "weekly-report",
      title: "weekly-report",
      description: "Summarise the week.",
    });
  });

  it("sends a django-ag-ui skill with a prompt on pick unless it says otherwise", () => {
    const draft = (answers["catalog"] as { body: Entry[] }).body.find(
      (skill) => skill["name"] === "draft-reply",
    );
    expect(draft).toBeDefined();
    expect(draft).not.toHaveProperty("sendImmediately");
  });

  it("reads the refusal as an empty catalog", () => {
    expect(parseSkills((answers["unauthenticated"] as { body: unknown }).body)).toEqual([]);
  });
});
