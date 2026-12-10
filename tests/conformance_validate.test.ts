// @vitest-environment node
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contractDir, readContract } from "../src/conformance/utils.js";
import { validateBody } from "../src/conformance/validate.js";
import {
  djangoAgUiRecordings,
  goServicesRecordings,
  mutated,
  routeMap,
} from "./conformance/replay_server.js";

const MAP = routeMap();

function bodyOf(body: unknown): unknown {
  return typeof body === "string" ? JSON.parse(body) : body;
}

function jsonRoutes(recordings: ReturnType<typeof djangoAgUiRecordings>) {
  return [...recordings].flatMap(([key, recorded]) => {
    const [name = "", method, ...rest] = key.split(" ");
    const surface = MAP.surfaces[name];
    const route = surface?.routes.find((r) => r.method === method && r.path === rest.join(" "));
    if (surface?.schema == null || route?.def == null || route.stream === true) {
      return [];
    }
    return [{ key, schema: surface.schema, def: route.def, body: bodyOf(recorded.body) }];
  });
}

describe("validateBody", () => {
  const django = jsonRoutes(djangoAgUiRecordings());

  it("covers every recorded route the map validates", () => {
    expect(django.map((each) => each.key)).toContain("threads GET ");
    expect(django.length).toBeGreaterThan(20);
  });

  it.each(django)("passes django-ag-ui's recorded $key", ({ schema, def, body }) => {
    expect(validateBody(schema, def, body)).toEqual({
      ok: true,
      pointer: def === "" ? schema : `${schema}#/$defs/${def}`,
      errors: [],
    });
  });

  it("passes go-services' recorded directory, and fails its inbox until the pin flip", () => {
    const [agents, inbox] = jsonRoutes(goServicesRecordings());
    expect(agents && validateBody(agents.schema, agents.def, agents.body).ok).toBe(true);
    // Release 0.34.0 re-records this inbox with each interrupt's reason; then it passes.
    expect(inbox && validateBody(inbox.schema, inbox.def, inbox.body).errors).toEqual([
      "/threads/0/interrupts/0 must have required property 'reason'",
      "/threads/1/interrupts/0 must have required property 'reason'",
    ]);
  });

  it("fails a recorded row without a key the schema requires, naming the pointer", () => {
    const listed = mutated(
      djangoAgUiRecordings().get("threads GET "),
      (body: { threads: Record<string, unknown>[] }) => {
        delete body.threads[0]?.["thread_id"];
      },
    );
    const result = validateBody("threads.schema.json", "list", listed.body);
    expect(result.ok).toBe(false);
    expect(result.pointer).toBe("threads.schema.json#/$defs/list");
    expect(result.errors).toContain("/threads/0 must have required property 'thread_id'");
  });

  it("names the root when the body itself is wrong", () => {
    expect(validateBody("tools.schema.json", "catalog", { tools: [] }).errors).toEqual([
      "/ must be array",
    ]);
  });

  it("checks the whole schema for an empty def", () => {
    const result = validateBody("capabilities.schema.json", "", { surfaces: [] });
    expect(result).toEqual({
      ok: false,
      pointer: "capabilities.schema.json",
      errors: ["/ must have required property 'contractVersion'"],
    });
  });

  it("refuses a schema or a def this release does not have", () => {
    expect(() => validateBody("nope.schema.json", "list", {})).toThrow(
      "no contract schema nope.schema.json",
    );
    expect(() => validateBody("threads.schema.json", "nope", {})).toThrow(
      "no threads.schema.json#/$defs/nope",
    );
  });
});

describe("the contract directory", () => {
  it("is found from a plain path as from a file URL, and is the repository's", () => {
    const dir = resolve("docs/contract");
    expect(contractDir()).toBe(dir);
    expect(contractDir(join(dir, "..", "..", "src", "index.ts"))).toBe(dir);
    expect(
      (readContract("surfaces.json", dir) as { contractVersion: number }).contractVersion,
    ).toBe(1);
  });

  it("is refused where no route map sits above the start", () => {
    expect(() => contractDir("/")).toThrow("no docs/contract/surfaces.json above /");
  });
});
