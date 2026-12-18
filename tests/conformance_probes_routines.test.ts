// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { routinesProbe } from "../src/conformance/probes/routines.js";
import { probe } from "../src/conformance/run_probe.js";
import {
  djangoAgUiRecordings,
  mutated,
  type Recorded,
  type Replay,
  startReplay,
} from "./conformance/replay_server.js";

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

function recordings(): Map<string, Recorded> {
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("routines ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { routines: routinesProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "routines");
  return surface as NonNullable<typeof surface>;
}

describe("routinesProbe", () => {
  // No replace is recorded, so the recorded pause (a whole routine) answers the PUT.
  const withReplace = () => {
    const served = recordings();
    served.set("routines PUT {routine}/", served.get("routines PATCH {routine}/") as Recorded);
    return served;
  };

  it("passes every recorded route under writes, the delete no server has recorded absent", async () => {
    const surface = await run(withReplace(), true);

    expect(surface.routes.map((route) => route.state)).toEqual([
      ...Array(6).fill("pass"),
      "absent",
    ]);
    expect(surface.state).toBe("pass");
  });

  it("only lists without writes", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual([
      "pass",
      ...Array(6).fill("skipped"),
    ]);
    expect(replay?.requests.map((request) => request.method)).toEqual(["GET"]);
  });

  it("writes only to the routine it created, not one the params name", async () => {
    replay = await startReplay(withReplace());

    await probe(
      { urls: replay.urls, params: { routine: "someone-elses" }, writes: true },
      { routines: routinesProbe },
    );

    expect(replay.requests.filter((request) => request.path.includes("someone-elses"))).toEqual([]);
    expect(replay.requests).toHaveLength(7);
  });

  describe("the delete, an optional route sent last", () => {
    function deleting(answer: Recorded): Map<string, Recorded> {
      return withReplace().set("routines DELETE {routine}/", answer);
    }

    function removal(surface: Awaited<ReturnType<typeof run>>) {
      return surface.routes.find((route) => route.method === "DELETE");
    }

    it("reads a 405, a server without the route, as absent, which still passes", async () => {
      const surface = await run(deleting({ status: 405, body: { error: "no" } }), true);
      expect(removal(surface)).toMatchObject({ state: "absent", status: 405 });
      expect(surface.state).toBe("pass");
    });

    it("deletes the routine it created, last, and passes a 204", async () => {
      const surface = await run(deleting({ status: 204 }), true);
      expect(removal(surface)).toMatchObject({ state: "pass", status: 204, warnings: [] });
      const last = replay?.requests.at(-1);
      expect([last?.method, last?.path]).toEqual(["DELETE", "/routines/1/"]);
    });

    it("passes a 409 for the firing it started, warning that the routine is left", async () => {
      const busy = { status: 409, body: { error: "Its last firing has not finished yet." } };
      const surface = await run(deleting(busy), true);
      expect(removal(surface)).toMatchObject({ state: "pass", status: 409 });
      expect(removal(surface)?.warnings.join(" ")).toContain("left");
    });

    it("fails any other refusal", async () => {
      const surface = await run(deleting({ status: 403, body: { error: "no" } }), true);
      expect(removal(surface)).toMatchObject({ state: "fail", reason: "answered 403" });
      expect(surface.state).toBe("fail");
    });

    it("sends no delete without writes", async () => {
      const surface = await run(deleting({ status: 204 }));
      expect(removal(surface)).toMatchObject({ state: "skipped" });
      expect(replay?.requests.some((request) => request.method === "DELETE")).toBe(false);
    });
  });

  it("fails a recorded body without prompt", async () => {
    const served = recordings();
    served.set(
      "routines GET ",
      mutated(served.get("routines GET "), (body: { routines: { prompt?: string }[] }) => {
        delete body.routines[0]?.prompt;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "routines.schema.json#/$defs/list",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("prompt");
  });
});
