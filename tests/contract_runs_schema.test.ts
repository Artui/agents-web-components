import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/runs.schema.json";
import { RunIndex } from "../src/core/run_index.js";
import recorded from "./fixtures/run_index.json";

type Def = "index" | "row" | "error";
type Answer = { status: number; body: unknown };
type Row = { run_id: string; continuable: boolean };

const fixture = recorded as Record<string, unknown>;

// Every top-level key of the fixture: the schema body it carries, or null when it is not one
// (recorder metadata, and the run streams resume/ and fork/ answer, which AG-UI's schema governs).
const BODIES: Record<string, Def | null> = {
  generator: null,
  djangoAgUi: null,
  pydanticAiHarness: null,
  canonicalized: null,
  started: null,
  resumed: null,
  forked: null,
  resumeUnknown: "error",
  failedAtOnce: null,
  listed: "index",
  listedAnonymous: "error",
};

const bodies = Object.entries(BODIES).flatMap(([key, def]) =>
  def === null ? [] : [{ key, def, body: (fixture[key] as Answer).body }],
);
const rows = (recorded.listed.body.runs as Row[]).map((row) => ({ key: row.run_id, body: row }));

function validator(source: object): (def: Def, body: unknown) => string | null {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addSchema(source);
  return (def, body) => {
    const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
    if (validate === undefined) {
      throw new Error(`no $defs/${def}`);
    }
    return validate(body) ? null : ajv.errorsText(validate.errors);
  };
}

const check = validator(schema);

describe("runs.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every key of the fixture, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(BODIES).sort()).toEqual(Object.keys(fixture).sort());
  });

  it.each(bodies)("$key validates as $def", ({ def, body }) => {
    expect(check(def, body)).toBeNull();
  });

  it("records a continuable row, a branch, and a row with nothing to continue", () => {
    const listed = rows.map(({ body }) => body as Row & { parent_run_id: string | null });
    expect(listed.some((row) => row.continuable && row.parent_run_id !== null)).toBe(true);
    expect(listed.some((row) => !row.continuable)).toBe(true);
  });

  it.each(schema.$defs.row.required.flatMap((key) => rows.map((row) => ({ ...row, key }))))(
    "row $key without $key fails",
    ({ body, key }) => {
      const copy = structuredClone(body) as Record<string, unknown>;
      delete copy[key];
      expect(check("row", copy)).not.toBeNull();
    },
  );

  it("the resume and fork routes answer an AG-UI run stream", () => {
    for (const key of ["resumed", "forked"] as const) {
      expect(recorded[key].contentType).toBe("text/event-stream");
      expect(recorded[key].eventTypes.at(-1)).toBe("RUN_FINISHED");
    }
  });
});

describe("the component's parser accepts the recorded index", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function answer(key: "listed" | "listedAnonymous"): Response {
    const { status, body } = recorded[key];
    return new Response(JSON.stringify(body), { status });
  }

  it("lists every row and offers only the continuable ones", async () => {
    const index = new RunIndex("https://x/agent/runs/");
    fetchMock.mockResolvedValueOnce(answer("listed")).mockResolvedValueOnce(answer("listed"));
    const all = await index.list();
    const offered = await index.continuable();
    const listed = recorded.listed.body.runs as Row[];
    expect(all.map((row) => row.run_id)).toEqual(listed.map((row) => row.run_id));
    expect(offered.map((row) => row.run_id)).toEqual(
      listed.filter((row) => row.continuable).map((row) => row.run_id),
    );
  });

  it("reads the recorded refusal as no runs", async () => {
    fetchMock.mockResolvedValueOnce(answer("listedAnonymous"));
    expect(await new RunIndex("https://x/agent/runs/").list()).toEqual([]);
  });

  it("derives resume and fork beside the index, as the server mounts them", () => {
    const index = new RunIndex("/agent/runs/");
    expect(index.resumeUrl("r1")).toBe("/agent/resume/r1/");
    expect(index.forkUrl("r1")).toBe("/agent/fork/r1/");
  });
});
