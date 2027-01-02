// @vitest-environment node
import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import agents from "../docs/contract/agents.schema.json";
import schema from "../docs/contract/named-agents.schema.json";
import type { RouteMap } from "../src/conformance/types.js";
import recorded from "./fixtures/named_agents.json";

const SURFACES = JSON.parse(readFileSync("docs/contract/surfaces.json", "utf8")) as RouteMap;
const PAGE = readFileSync("docs/contract/named-agents.md", "utf8");
const ajv = new Ajv2020({ allErrors: true, allowUnionTypes: true });
ajv.addSchema(schema);
ajv.addSchema(agents);

function check(def: string, body: unknown, source: { $id: string } = schema): string | null {
  const validate = ajv.getSchema(`${source.$id}#/$defs/${def}`);
  if (validate === undefined) {
    throw new Error(`no $defs/${def}`);
  }
  return validate(body) ? null : ajv.errorsText(validate.errors);
}

/** Each JSON example on the page, under its `$defs` key and the recorded answer it is. */
function pageExamples(): { def: string; key: string | undefined; body: unknown }[] {
  const marked = /<!-- def: (\w+)(?: recorded: (\w+))? -->\n```json\n([\s\S]*?)\n```/g;
  return [...PAGE.matchAll(marked)].map((match) => ({
    def: match[1] as string,
    key: match[2],
    body: JSON.parse(match[3] as string),
  }));
}

interface Answer {
  readonly request: { readonly method: string; readonly body?: Record<string, unknown> };
  readonly status: number;
  readonly body: unknown;
}

const ANSWERS = recorded.answers as unknown as Record<string, Answer>;
/** The `$defs` entry each recorded body is held to. */
const RECORDED: Record<string, string> = {
  listEditor: "list",
  listReader: "list",
  created: "agent",
  replaced: "agent",
  limited: "agent",
  disabled: "agent",
  answeredForIt: "agent",
  needsSteward: "needsSteward",
  nameTooLong: "error",
  instructionsFlagged: "error",
  bothKeys: "error",
  createRefused: "error",
  writeRefused: "error",
  notFound: "error",
};
const REQUESTS: readonly string[] = ["draft", "enabledRequest", "limitsRequest"];

const AGENT = {
  id: "12",
  handle: "weekly-report-7f3a",
  name: "Weekly report",
  description: "",
  instructions: "",
  state: "on",
};
const LIMITS = { runUsd: "0.50", dayUsd: null };
const LIMITED = { ...AGENT, canWrite: true, canSetLimits: true, limits: LIMITS, ownTools: [] };
const TOOL = { name: "list_invoices", destructive: false };
const DRAFT = { name: "", description: "", instructions: "" };
const WRITTEN = { ...LIMITS, ownTools: ["list_invoices"] };

const without = (body: object, key: string) =>
  Object.fromEntries(Object.entries(body).filter(([name]) => name !== key));

const GOOD: Record<string, unknown[]> = {
  agent: [
    AGENT,
    { ...AGENT, state: "off", pausedReason: "", steward: "" },
    { ...AGENT, state: "on", pausedReason: "" },
    { ...AGENT, state: "off" },
    { ...AGENT, state: "paused", pausedReason: "It failed." },
    LIMITED,
    { ...AGENT, canWrite: true, limits: LIMITS },
    { ...AGENT, canSetLimits: false },
    { ...AGENT, acme_team: { id: 7 } },
    { ...AGENT, shownName: "Weekly report (Acme)" },
    { ...AGENT, shownName: "" },
  ],
  list: [
    { agents: [] },
    { agents: [AGENT], canCreate: false },
    { agents: [AGENT, { ...AGENT, canSetLimits: false }] },
    { agents: [AGENT, LIMITED], grantable: [TOOL] },
    { agents: [LIMITED], grantable: [] },
  ],
  draft: [DRAFT, { ...DRAFT, handle: "ignored" }],
  enabledRequest: [{ enabled: false }, { enabled: true, answerForIt: true }],
  limitsRequest: [{ limits: WRITTEN }, { limits: { ...WRITTEN, ownTools: [] } }],
  limits: [LIMITS, { runUsd: "0", dayUsd: "12345678.1234" }],
  amount: [null, "0", "5", "5.0000", "0.5"],
  error: [{ error: "No." }, { error: "No.", field: "name", code: "x", params: { limit: 120 } }],
  needsSteward: [{ error: "No.", code: "needs_steward" }],
};
const BAD: Record<string, [string, unknown][]> = {
  agent: [
    ...["id", "handle", "name", "description", "instructions", "state"].map(
      (key): [string, unknown] => [`no ${key}`, without(AGENT, key)],
    ),
    ["a numeric id", { ...AGENT, id: 12 }],
    ["an empty handle", { ...AGENT, handle: "" }],
    ["a null name", { ...AGENT, name: null }],
    ["a shown name that is null", { ...AGENT, shownName: null }],
    ["a state of its own", { ...AGENT, state: "enabled" }],
    ["paused with no reason", { ...AGENT, state: "paused" }],
    ["paused with an empty reason", { ...AGENT, state: "paused", pausedReason: "" }],
    ["on with a reason", { ...AGENT, pausedReason: "It failed." }],
    ["off with a reason", { ...AGENT, state: "off", pausedReason: "It failed." }],
    ["a steward that is no name", { ...AGENT, steward: { id: 7 } }],
    ["limits for a caller not said to write", { ...AGENT, limits: LIMITS }],
    ["limits for a caller who may not write", { ...AGENT, canWrite: false, limits: LIMITS }],
    ["limits that are null", { ...AGENT, canWrite: true, limits: null }],
    ["limits to set and none sent", without(LIMITED, "limits")],
    ["limits to set and no tools sent", without(LIMITED, "ownTools")],
    ["limits to set by a caller who may not write", { ...LIMITED, canWrite: false }],
  ],
  list: [
    ["an array", [AGENT]],
    ["a bad row", { agents: [AGENT, without(AGENT, "id")] }],
    ["limits to set and no tools to grant", { agents: [AGENT, LIMITED] }],
    ["tools as names", { agents: [LIMITED], grantable: ["list_invoices"] }],
  ],
  draft: Object.keys(DRAFT).map((key) => [`no ${key}`, without(DRAFT, key)]),
  enabledRequest: [
    ["nothing", {}],
    ["both", { enabled: true, limits: WRITTEN }],
    ["a word", { enabled: "yes" }],
    ["an answer that is a word", { enabled: true, answerForIt: "yes" }],
  ],
  limitsRequest: [
    ["both", { enabled: true, limits: WRITTEN }],
    ...Object.keys(WRITTEN).map((key): [string, unknown] => [
      `no ${key}`,
      { limits: without(WRITTEN, key) },
    ]),
  ],
  limits: [
    ["no amount for a run", { dayUsd: null }],
    ["no amount for a day", { runUsd: null }],
  ],
  amount: [
    ["a number", 5],
    ["nothing written", ""],
    ["a sign", "-5"],
    ["an exponent", "1E+2"],
    ["five digits after the point", "0.12345"],
    ["nine digits before it", "123456789"],
  ],
  error: [["no error", { field: "name" }]],
  needsSteward: [
    ["no code", { error: "No." }],
    ["another code", { error: "No.", code: "conflict" }],
  ],
};

describe("named-agents.schema.json", () => {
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
});

describe("the named agents page", () => {
  const examples = pageExamples();

  it("has each JSON example held to the $defs entry it is marked with", () => {
    for (const { def, body } of examples) {
      expect(check(def, body), def).toBeNull();
    }
    expect(PAGE.match(/```json/g)).toHaveLength(examples.length);
    expect(new Set(examples.map((each) => each.def))).toEqual(
      new Set([
        "agent",
        "draft",
        "enabledRequest",
        "error",
        "limitsRequest",
        "list",
        "needsSteward",
      ]),
    );
  });

  it("marks each key of a row and of the list as the schema does", () => {
    const { agent, list } = schema.$defs;
    for (const [key, required] of [
      ...Object.keys(agent.properties).map((key) => [key, agent.required.includes(key)] as const),
      ["canCreate", false] as const,
      ["grantable", false] as const,
    ]) {
      const row = PAGE.split("\n").find((line) => line.startsWith(`| \`${key}\` |`));
      expect(row, key).toBeDefined();
      expect(row?.split("|")[2]?.includes("optional"), key).toBe(!required);
    }
    expect(Object.keys(list.properties)).toEqual(["agents", "canCreate", "grantable"]);
  });

  it("keeps the promise that no key of the contract on a row holds an underscore", () => {
    expect(PAGE).toContain("This contract's own keys on a row never hold one");
    expect(Object.keys(schema.$defs.agent.properties).filter((key) => key.includes("_"))).toEqual(
      [],
    );
  });
});

describe("the named agents entry in the route map", () => {
  const surface = SURFACES.surfaces["named-agents"];

  it("is a surface beside the levels, behind a gate of its own, within contract version 1", () => {
    expect(surface).toMatchObject({ level: null, schema: "named-agents.schema.json" });
    expect(SURFACES.contractVersion).toBe(1);
    const gated = Object.entries(SURFACES.surfaces).filter(
      ([, each]) => each.gate === "data-named-agents-url",
    );
    expect(gated.map(([name]) => name)).toEqual(["named-agents"]);
  });

  it("requires the list alone, so that a server where nobody writes conforms", () => {
    const required = surface?.routes.filter((route) => route.optional !== true);
    expect(required?.map((route) => `${route.method} ${route.path}`)).toEqual(["GET "]);
  });

  it("sends bodies the schema's own requests take", () => {
    const defs = ["draft", "enabledRequest", "draft", "limitsRequest", "enabledRequest"];
    const bodies = surface?.routes.slice(1).map((route) => route.request?.json);
    expect(bodies?.map((body, index) => check(defs[index] as string, body))).toEqual(
      defs.map(() => null),
    );
  });
});

describe("named-agents.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(RECORDED).sort()).toEqual(Object.keys(ANSWERS).sort());
  });

  it.each(Object.entries(RECORDED))("%s validates as %s", (key, def) => {
    expect(check(def, ANSWERS[key]?.body)).toBeNull();
  });

  it("records each status the routes answer", () => {
    const statuses = new Set(Object.values(ANSWERS).map((answer) => answer.status));
    expect([...statuses].sort()).toEqual([200, 201, 400, 403, 404, 409]);
  });

  it("shows as each response example the body recorded under its marker", () => {
    const shown = pageExamples().filter((each) => !REQUESTS.includes(each.def));
    for (const { def, key, body } of shown) {
      expect(RECORDED[key as string], `${def} recorded: ${key}`).toBe(def);
      expect(body, key).toEqual(ANSWERS[key as string]?.body);
    }
    expect(shown.length).toBeGreaterThan(0);
  });

  it("shows as each request example a body the server was sent, and took", () => {
    // A 409 is the server reading the request and asking who answers for the agent.
    const taken = Object.values(ANSWERS)
      .filter((answer) => answer.status < 300 || answer.status === 409)
      .map((answer) => answer.request.body);
    const shown = pageExamples().filter((each) => REQUESTS.includes(each.def));
    for (const { def, key, body } of shown) {
      expect(key, def).toBeUndefined();
      expect(taken, JSON.stringify(body)).toContainEqual(body);
    }
    expect(new Set(shown.map((each) => each.def))).toEqual(new Set(REQUESTS));
  });
});

describe("named_agents_url in the agents directory", () => {
  const BASE = { id: "a", name: "A", description: "D", endpoint: "/agent/" };

  it("is a URL or null that no entry has to send", () => {
    expect(agents.$defs.entry.required).not.toContain("named_agents_url");
    for (const value of ["/agent/named-agents/", null]) {
      expect(check("entry", { ...BASE, named_agents_url: value }, agents)).toBeNull();
    }
    expect(check("entry", BASE, agents)).toBeNull();
    expect(check("entry", { ...BASE, named_agents_url: 7 }, agents)).not.toBeNull();
  });
});
