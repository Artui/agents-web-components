import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/agents.schema.json";
import threads from "../docs/contract/threads.schema.json";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import { AGENTS_TAG } from "../src/constants.js";
import recorded from "./fixtures/agents_directory.json";
import golden from "./fixtures/go_services_directory.json";

type Def = "directory" | "entry" | "inbox" | "inboxRow" | "error";
type Answer = { status: number; body?: unknown };

const fixture = recorded as Record<string, unknown>;

function streamBody(frame: unknown): unknown {
  const data = String(frame)
    .split("\n")
    .find((line) => line.startsWith("data: "));
  return JSON.parse(String(data).slice("data: ".length));
}

function answered(key: string): unknown {
  return (fixture[key] as Answer).body;
}

// Every top-level key of the django-ag-ui fixture: the schema body it carries, or null when it
// is not a server body (recorder metadata, a 304 with no body, a content type).
const BODIES: Record<string, { def: Def; body: () => unknown } | null> = {
  generator: null,
  djangoAgUi: null,
  canonicalized: null,
  agents: { def: "directory", body: () => answered("agents") },
  agentsNotModified: null,
  agentsAnonymous: { def: "error", body: () => answered("agentsAnonymous") },
  agentsDenied: { def: "error", body: () => answered("agentsDenied") },
  inbox: { def: "inbox", body: () => answered("inbox") },
  inboxNotModified: null,
  inboxLimited: { def: "inbox", body: () => answered("inboxLimited") },
  inboxAnonymous: { def: "error", body: () => answered("inboxAnonymous") },
  inboxStreamContentType: null,
  inboxStreamFrame: { def: "inbox", body: () => streamBody(fixture["inboxStreamFrame"]) },
};

const bodies = Object.entries(BODIES).flatMap(([key, entry]) =>
  entry === null ? [] : [{ key, def: entry.def, body: entry.body() }],
);

function validator(source: object): (def: Def, body: unknown) => string | null {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addSchema(threads);
  ajv.addSchema(source);
  return (def, body) => {
    const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
    if (validate === undefined) {
      throw new Error(`no $defs/${def}`);
    }
    return validate(body) ? null : ajv.errorsText(validate.errors);
  };
}

function mutated(def: Def, key: string): object {
  const copy = structuredClone(schema) as { $defs: Record<Def, { required: string[] }> };
  copy.$defs[def].required.push(key);
  return copy;
}

const directory = answered("agents") as { agents: Record<string, unknown>[] };
const inbox = answered("inbox") as { threads: Record<string, unknown>[] };

describe("agents.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every key of the fixture, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(BODIES).sort()).toEqual(Object.keys(fixture).sort());
  });

  it.each(bodies)("$key validates as $def", ({ def, body }) => {
    expect(validator(schema)(def, body)).toBeNull();
  });

  it("records an entry with no store, rows from two agents and a waiting row with its run", () => {
    expect(directory.agents.map((entry) => entry["threads_url"] === null)).toEqual([
      false,
      false,
      true,
    ]);
    expect(new Set(inbox.threads.map((row) => row["agent_id"]))).toEqual(
      new Set(["helper", "plain"]),
    );
    const waiting = inbox.threads.filter((row) => row["status"] === "waiting");
    expect(waiting.map((row) => typeof row["run_id"])).toEqual(["undefined", "string"]);
  });

  it("a schema that requires the optional inboxRow key run_id fails a recorded row", () => {
    const check = validator(mutated("inboxRow", "run_id"));
    expect(inbox.threads.some((row) => check("inboxRow", row) !== null)).toBe(true);
  });

  it("refuses an inbox row without agent_id, which a threads row may omit", () => {
    const row = { ...inbox.threads[0] };
    delete row["agent_id"];
    expect(validator(schema)("inboxRow", row)).toContain("agent_id");
  });

  it("holds an inbox row to the threads row, so a row without preview fails", () => {
    const row = { ...inbox.threads[0] };
    delete row["preview"];
    expect(validator(schema)("inboxRow", row)).toContain("preview");
  });
});

describe("agents.schema.json against go-services' golden bodies", () => {
  it("names its source commit", () => {
    expect(golden.source.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("validates the directory", () => {
    expect(validator(schema)("directory", golden.agents.body)).toBeNull();
  });

  it.each(["capabilities_url", "connectors_url"])(
    "fails a schema that requires %s, which go-services' entries omit",
    (key) => {
      const check = validator(mutated("entry", key));
      expect(golden.agents.body.agents.every((entry) => check("entry", entry) !== null)).toBe(true);
    },
  );

  // Known non-conforming at go-services 1d412c8 (aguistore/v0.4.0): directory_test.go seeds
  // interrupts without reason. This pin fails once the golden is fixed and copied in again.
  it("refuses the inbox at exactly its reason-less interrupts, until go-services fixes the seed", () => {
    expect(golden.source.commit).toBe("1d412c8fa63e552616fb4e048b495bee3b6fc1d1");
    const ajv = new Ajv2020({ allErrors: true });
    ajv.addSchema(threads);
    ajv.addSchema(schema);
    const validate = ajv.getSchema(`${schema.$id}#/$defs/inbox`);
    expect(validate?.(golden.inbox.body)).toBe(false);
    expect(
      validate?.errors?.map((error) => [error.instancePath, error.params["missingProperty"]]),
    ).toEqual([
      ["/threads/0/interrupts/0", "reason"],
      ["/threads/1/interrupts/0", "reason"],
    ]);
    const conforming = structuredClone(golden.inbox.body);
    for (const row of conforming.threads) {
      for (const interrupt of row.interrupts) {
        Object.assign(interrupt, { reason: "tool_call" });
      }
    }
    expect(validator(schema)("inbox", conforming)).toBeNull();
  });
});

describe("<ag-ui-agents> accepts the recorded bodies", () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
  beforeEach(() => {
    defineAgents();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  function json(body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json", ETag: '"e-1"' },
    });
  }

  function provider(attribute: string): AgUiAgents {
    const element = document.createElement(AGENTS_TAG) as AgUiAgents;
    element.setAttribute(attribute, "/home/x/");
    document.body.append(element);
    return element;
  }

  it.each([
    ["django-ag-ui", directory],
    ["go-services", golden.agents.body],
  ])("lists every %s directory entry", async (_, body) => {
    fetchMock.mockImplementation(async () => json(body));
    const home = provider("data-agents-url");
    await vi.waitFor(() => {
      expect(home.agents.map((entry) => entry.id)).toEqual(
        (body as { agents: { id: string }[] }).agents.map((entry) => entry.id),
      );
    });
  });

  it.each(bodies.filter((entry) => entry.def === "inbox"))(
    "$key keeps one inbox row per thread, with its agent and run",
    async ({ body }) => {
      const rows = (body as { threads: Record<string, unknown>[] }).threads;
      fetchMock.mockImplementation(async () => json(body));
      const home = provider("data-inbox-url");
      await vi.waitFor(() => {
        expect(home.inbox.map((row) => [row.threadId, row.agentId, row.runId])).toEqual(
          rows.map((row) => [row["thread_id"], row["agent_id"], row["run_id"]]),
        );
      });
    },
  );
});
