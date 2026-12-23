// @vitest-environment node
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import agents from "../docs/contract/agents.schema.json";
import schema from "../docs/contract/mentions.schema.json";
import type { RouteMap } from "../src/conformance/types.js";
import recorded from "./fixtures/mentions.json";

const SURFACES = JSON.parse(readFileSync("docs/contract/surfaces.json", "utf8")) as RouteMap;
const PAGE = readFileSync("docs/contract/mentions.md", "utf8");
const ajv = new Ajv2020({ allErrors: true });
ajv.addSchema(schema);

function check(def: string, body: unknown): string | null {
  const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
  if (validate === undefined) {
    throw new Error(`no $defs/${def}`);
  }
  return validate(body) ? null : ajv.errorsText(validate.errors);
}

/** Each JSON example on the page, under the `$defs` key its marker names. */
function pageExamples(): { def: string; body: unknown }[] {
  return [...PAGE.matchAll(/<!-- def: (\w+) -->\n```json\n([\s\S]*?)\n```/g)].map((match) => ({
    def: match[1] as string,
    body: JSON.parse(match[2] as string),
  }));
}

const PEOPLE = { name: "people", trigger: "@", label: "People" };
const ANA = { id: "42", kind: "person", label: "Ana Silva" };
const REFERENCE = { ...ANA, text: "@Ana Silva" };
const GOOD: Record<string, unknown[]> = {
  trigger: [
    PEOPLE,
    ...["#", "!", "~", "+", ":", "$", "\u00a7"].map((trigger) => ({ ...PEOPLE, trigger })),
    { ...PEOPLE, icon: "extra keys are allowed" },
  ],
  triggers: [[], [PEOPLE, { name: "threads", trigger: "#", label: "Conversations" }]],
  match: [ANA, { ...ANA, description: "Sales" }, { ...ANA, id: "", kind: "team" }],
  matches: [[], [ANA]],
  reference: [REFERENCE, { ...REFERENCE, extra: true }],
  mentions: [[], [REFERENCE]],
};
const BAD: Record<string, [string, unknown][]> = {
  trigger: [
    ["two characters", { ...PEOPLE, trigger: "@@" }],
    ["no character", { ...PEOPLE, trigger: "" }],
    ["the skills' slash", { ...PEOPLE, trigger: "/" }],
    ["a letter", { ...PEOPLE, trigger: "a" }],
    ["a digit", { ...PEOPLE, trigger: "7" }],
    ["a space", { ...PEOPLE, trigger: " " }],
    ["a no-break space", { ...PEOPLE, trigger: "\u00a0" }],
    ["no name", { trigger: "@", label: "People" }],
    ["an empty name", { ...PEOPLE, name: "" }],
    ["no label", { name: "people", trigger: "@" }],
  ],
  triggers: [
    ["an object", { triggers: [PEOPLE] }],
    ["an entry that breaks a rule", [PEOPLE, { ...PEOPLE, trigger: "/" }]],
  ],
  match: [
    ["no id", { kind: "person", label: "Ana Silva" }],
    ["a numeric id", { ...ANA, id: 42 }],
    ["no kind", { id: "42", label: "Ana Silva" }],
    ["no label", { id: "42", kind: "person" }],
    ["a description that is not text", { ...ANA, description: 1 }],
  ],
  matches: [
    ["an object", { matches: [ANA] }],
    ["a match without its id", [{ kind: "person", label: "Ana Silva" }]],
  ],
  reference: [
    ["no text", ANA],
    ["no id", { kind: "person", label: "Ana Silva", text: "@Ana Silva" }],
    ["no kind", { id: "42", label: "Ana Silva", text: "@Ana Silva" }],
    ["no label", { id: "42", kind: "person", text: "@Ana Silva" }],
  ],
  mentions: [
    ["an object", { mentions: [] }],
    ["a reference without its text", [ANA]],
  ],
};

describe("mentions.schema.json", () => {
  const defs = Object.keys(schema.$defs).sort();

  it("is tested for every $defs entry, and no other", () => {
    expect(Object.keys(GOOD).sort()).toEqual(defs);
    expect(Object.keys(BAD).sort()).toEqual(defs);
  });

  for (const def of defs) {
    it(`takes the good $defs/${def} bodies`, () => {
      for (const body of GOOD[def] ?? []) {
        expect(check(def, body), JSON.stringify(body)).toBeNull();
      }
    });

    it(`refuses the bad $defs/${def} bodies, each for its own reason`, () => {
      for (const [why, body] of BAD[def] ?? []) {
        expect(check(def, body), why).not.toBeNull();
      }
    });
  }

  it("takes each example on the contract page under the $defs entry it is marked with", () => {
    const examples = pageExamples();
    for (const { def, body } of examples) {
      expect(check(def, body), def).toBeNull();
    }
    expect(examples.map((each) => each.def).sort()).toEqual(["matches", "mentions", "triggers"]);
  });
});

describe("mentions.schema.json against the recorded django-ag-ui bodies", () => {
  const DEFS = {
    triggers: "triggers",
    suggestions: "matches",
    matches: "matches",
    threads: "matches",
    noMatches: "matches",
    tooLong: "matches",
    unknownTrigger: null,
    unauthenticated: null,
    forbidden: null,
    throttled: null,
  } as const;

  it("takes every answer, and names every one that is recorded", () => {
    expect(Object.keys(DEFS).sort()).toEqual(Object.keys(recorded.answers).sort());
    for (const [name, def] of Object.entries(DEFS)) {
      const { status, body } = recorded.answers[name as keyof typeof DEFS];
      expect(status < 400, name).toBe(def !== null);
      expect(def === null ? null : check(def, body), name).toBeNull();
    }
  });

  it("is named by the same mount's capabilities, and its URL by the directory", () => {
    expect(recorded.capabilities.surfaces).toContain("mentions");
    expect(recorded.directory.agents[0]?.mentions_url).toBe("/agent/mentions/");
  });
});

describe("the mentions page", () => {
  it("states the promise as the attachments page does, and that the kit cannot prove it", () => {
    expect(PAGE).toContain("**the run reads `metadata.mentions`**");
    expect(PAGE).toContain("The conformance kit cannot prove the promise");
  });

  it("says ids are resolved again as the user on each run, in one wording for both refusals", () => {
    expect(PAGE).toContain("Each run resolves every reference again, as the run's\n  user.");
    expect(PAGE).toContain(
      "the same for a thing\n  that does not exist and one the user may not see",
    );
    expect(PAGE.match(/`not found or not permitted`/g)).toHaveLength(1);
  });
});

describe("the mentions entry in the route map", () => {
  const mentions = SURFACES.surfaces["mentions"];

  it("is a surface beside the levels, gated by data-mentions-url, within contract version 1", () => {
    expect(mentions).toMatchObject({
      level: null,
      gate: "data-mentions-url",
      schema: "mentions.schema.json",
    });
    expect(SURFACES.contractVersion).toBe(1);
    const gates = Object.entries(SURFACES.surfaces).filter(([name]) => name !== "mentions");
    expect(gates.map(([, surface]) => surface.gate)).not.toContain("data-mentions-url");
  });

  it("reads the list, then searches its first trigger by name with an empty q, writing nothing", () => {
    expect(mentions?.routes).toEqual([
      {
        method: "GET",
        path: "",
        def: "triggers",
        writes: false,
        rows: "",
        capture: { trigger: "/0/name" },
      },
      { method: "GET", path: "?trigger={trigger}&q=", def: "matches", writes: false, rows: "" },
    ]);
  });
});

describe("mentions_url in the agents directory", () => {
  const other = new Ajv2020({ allErrors: true });
  other.addSchema(agents);
  const entry = other.getSchema(`${agents.$id}#/$defs/entry`);
  const BASE = { id: "a", name: "A", description: "D", endpoint: "/agent/" };

  it("is a URL or null that no entry has to send", () => {
    expect(agents.$defs.entry.required).not.toContain("mentions_url");
    expect(agents.$defs.entry.properties.mentions_url).toEqual({ $ref: "#/$defs/url" });
    for (const value of ["/agent/mentions/", null]) {
      expect(entry?.({ ...BASE, mentions_url: value }), String(value)).toBe(true);
    }
    expect(entry?.(BASE)).toBe(true);
    expect(entry?.({ ...BASE, mentions_url: 7 })).toBe(false);
  });

  it("is in the directory's table, filling the chat's attribute", () => {
    const page = readFileSync("docs/contract/agents.md", "utf8");
    expect(page).toContain("| `mentions_url` | `data-mentions-url` | [`mentions`](mentions.md) |");
  });
});
