import { describe, expect, it } from "vitest";
import editor from "../docs/contract/skill-editor.schema.json";
import catalog from "../docs/contract/skills.schema.json";
import widgets from "../docs/contract/widgets.schema.json";
import { parseSkills } from "../src/skills/parse_skills.js";
import { SkillEditorClient } from "../src/skills/skill_editor_client.js";
import { WidgetClient } from "../src/widget/widget_client.js";
import { validatorFor } from "./helpers/contract_schema.js";

const MANAGED = {
  by: "Northwind",
  reason: "Customer Success keeps it up to date.",
  link: { url: "https://help.example/templates", label: "About templates" },
  custom: { templateId: "renewals-2" },
};
const OWN = {
  id: "1",
  name: "weekly-report",
  description: "Summarise the week.",
  body: "Collect the tickets.",
  userInvocable: true,
  modelInvocable: false,
  enabled: true,
};
const READ_ONLY = { ...OWN, id: "102", name: "renewal-brief", editable: false, managed: MANAGED };
const ROW = { id: "w", title: "Renewals", scope: "shared", mode: "live" };
const DETAIL = { ...ROW, catalogId: "c", operations: [], paths: [], minRefreshSeconds: 60 };

const ROWS = [
  ["an editor's skill", editor, "skill", OWN],
  ["a catalog's skill", catalog, "skill", { name: "weekly-report", title: "Weekly report" }],
  ["a widget's row", widgets, "row", ROW],
  ["a fetched widget", widgets, "detail", DETAIL],
] as const;

describe.each(ROWS)("managed on %s", (_, schema, def, row) => {
  const check = (managed: unknown) => validatorFor(schema)(def, { ...row, managed });

  it("is optional", () => {
    expect(validatorFor(schema)(def, row)).toBeNull();
  });

  it.each([
    ["who alone", { by: "Northwind" }],
    ["every key", MANAGED],
    ["a key of a later release", { ...MANAGED, since: "2027-01-01" }],
    [
      "a link whose scheme is in capitals",
      { by: "N", link: { url: "HTTP://a.example", label: "A" } },
    ],
  ])("takes %s", (_why, managed) => {
    expect(check(managed)).toBeNull();
  });

  it.each([
    ["a name alone", "Northwind"],
    ["nobody", { reason: "r" }],
    ["an empty name", { by: "" }],
    ["a reason that is no text", { by: "N", reason: 1 }],
    ["a link that is a bare URL", { by: "N", link: "https://a.example" }],
    ["a link without its label", { by: "N", link: { url: "https://a.example" } }],
    ["a link with an empty label", { by: "N", link: { url: "https://a.example", label: "" } }],
    ["a link without its URL", { by: "N", link: { label: "A" } }],
    ["a script for a link", { by: "N", link: { url: "javascript:alert(1)", label: "A" } }],
    ["a script that holds a URL", { by: "N", link: { url: "javascript://https://a", label: "A" } }],
    ["a relative link", { by: "N", link: { url: "/templates/", label: "A" } }],
    ["custom keys that are no object", { by: "N", custom: ["a"] }],
  ])("refuses %s", (_why, managed) => {
    expect(check(managed)).not.toBeNull();
  });
});

describe("the schemas' managed", () => {
  it("is the same in each, so that one reader serves them all", () => {
    const shape = editor.$defs.skill.properties.managed;
    expect(catalog.$defs.skill.properties.managed).toEqual(shape);
    expect(widgets.$defs.row.properties.managed).toEqual(shape);
  });
});

describe("a skill the caller may only read", () => {
  const check = validatorFor(editor);

  it.each(["editable", "copyable"])("takes %s as true or false, and nothing else", (key) => {
    expect(check("skill", { ...OWN, [key]: false })).toBeNull();
    expect(check("skill", { ...OWN, [key]: true })).toBeNull();
    expect(check("skill", { ...OWN, [key]: "no" })).not.toBeNull();
  });

  it("is sent whole, its body included", () => {
    const { body: _body, ...rest } = READ_ONLY;
    expect(check("list", { skills: [OWN, READ_ONLY] })).toBeNull();
    expect(check("list", { skills: [OWN, rest] })).not.toBeNull();
  });
});

describe("this component before it shows any of it", () => {
  /** A server that keeps the rule: read-only skills go only to a request that asks for them. */
  function server() {
    const asked: string[] = [];
    const request = async (url: string) => {
      asked.push(url);
      const all = new URL(url, "https://host.example").searchParams.get("include") === "readonly";
      return new Response(JSON.stringify({ skills: all ? [OWN, READ_ONLY] : [OWN] }));
    };
    return { asked, request };
  }

  it("does not ask for read-only skills, so it is sent none to offer Edit on", async () => {
    const { asked, request } = server();
    const result = await new SkillEditorClient("/e/", request).list();
    expect(asked).toEqual(["/e/"]);
    expect(result.ok && result.value.skills).toEqual([OWN]);
  });

  it("would read one as any other skill, which is why a server waits to be asked", async () => {
    const { request } = server();
    const result = await new SkillEditorClient("/e/", () => request("/e/?include=readonly")).list();
    const read = result.ok ? result.value.skills[1] : undefined;
    expect(read?.id).toBe(READ_ONLY.id);
    expect(read).not.toHaveProperty("editable");
  });

  it("reads a managed widget as it reads any other", async () => {
    const list = (row: object) =>
      WidgetClient.list(
        "/w/",
        false,
        async () => new Response(JSON.stringify({ widgets: [row] })),
        new AbortController().signal,
      );
    const plain = await list(ROW);
    expect(plain.body).toHaveLength(1);
    expect(await list({ ...ROW, managed: MANAGED })).toEqual(plain);
  });

  it("keeps a managed skill in the catalog", () => {
    const skill = { name: "weekly-report", title: "Weekly report", managed: MANAGED };
    expect(parseSkills([skill])).toEqual([skill]);
  });
});
