// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RouteMap } from "../src/conformance/types.js";
import { validateBody } from "../src/conformance/validate.js";
import { subAgentUpdate } from "../src/ui/progress/subagent_update.js";

const MAP = JSON.parse(readFileSync("docs/contract/surfaces.json", "utf8")) as RouteMap;
const PAGE = readFileSync("docs/contract/thread-runs.md", "utf8");
const STEPS = readFileSync("docs/tool-calls.md", "utf8");
const SECTION = /## Stopping a delegation\n([\s\S]*?)\n### /.exec(PAGE)?.[1] ?? "";

describe("the stop of one delegation, in the contract", () => {
  it("is an optional route of thread-runs with no body, answered 202", () => {
    const stop = MAP.surfaces["thread-runs"]?.routes.find((route) =>
      route.path.includes("/delegations/"),
    );
    expect(stop).toEqual({
      method: "POST",
      path: "{thread}/delegations/{delegation}/stop/",
      def: null,
      writes: true,
      optional: true,
      status: [202],
    });
    expect(MAP.contractVersion).toBe(1);
  });

  it("names the route, its empty body, its 202 and its refusals, and says it is optional", () => {
    expect(PAGE).toContain(
      "| `POST <url><id>/delegations/<delegation>/stop/`, [optional](#stopping-a-delegation) | `202`, or a refusal | `reason` of a refusal |",
    );
    expect(SECTION).toContain("**The route is optional**");
    expect(SECTION).toContain("The request has no body.");
    expect(SECTION).toContain(
      '{"thread_id": "t1", "delegation_id": "call-1", "stop_requested": true}',
    );
    expect(SECTION).toContain("**The component sends\nit** from Stop on a delegation's row");
    for (const [code, status] of [
      ["no_delegation", "404"],
      ["stopping", "409"],
    ]) {
      expect(PAGE, code).toMatch(new RegExp(`\\| \`${code}\` \\| \`${status}\` \\|`));
      expect(SECTION, code).toContain(`\`${code}\``);
      expect(validateBody("thread-runs.schema.json", "taskRefusal", { reason: code }).ok).toBe(
        true,
      );
    }
  });

  it("names the two stop steps in the step table, and the component draws both", () => {
    expect(STEPS).toContain(
      "| `stoppable` | after `started`, when the server can stop this delegation | nothing more |",
    );
    expect(STEPS).toContain(
      '| `stop_requested` | the first stop it accepted for this delegation | `source: "user"` |',
    );
    for (const phase of ["stoppable", "stop_requested"]) {
      const step = { delegationId: "call-1", agent: "researcher", phase, status: "s", tool: null };
      expect(subAgentUpdate(step)?.phase, phase).toBe(phase);
    }
    expect(
      subAgentUpdate({ delegationId: "call-1", agent: "r", phase: "paused", status: "s" }),
    ).toBeNull();
  });
});
