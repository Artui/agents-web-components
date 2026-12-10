// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { skillEditorProbe } from "../src/conformance/probes/skill_editor.js";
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("skill-editor ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { "skill-editor": skillEditorProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "skill-editor");
  return surface as NonNullable<typeof surface>;
}

describe("skillEditorProbe", () => {
  it("passes every recorded route under writes", async () => {
    const surface = await run(recordings(), true);

    expect(surface.routes.map((route) => route.state)).toEqual(["pass", "pass", "pass", "pass"]);
  });

  it("only lists without writes", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual([
      "pass",
      "skipped",
      "skipped",
      "skipped",
    ]);
  });

  const sentNames = () =>
    (replay?.requests ?? [])
      .filter((request) => request.method === "POST" || request.method === "PUT")
      .map((request) => (JSON.parse(request.body) as { name: string }).name);

  it("creates and replaces under one name, new on each run", async () => {
    await run(recordings(), true);
    const first = sentNames();
    await replay?.close();
    await run(recordings(), true);
    const second = sentNames();

    expect(first[0]).toMatch(/^agui-conformance-[0-9a-f]{8}$/);
    expect(first).toEqual([first[0], first[0]]);
    expect(second[0]).not.toBe(first[0]);
  });

  it("writes only to the skill it created, not one the params name", async () => {
    replay = await startReplay(recordings());

    await probe(
      { urls: replay.urls, params: { skill: "someone-elses" }, writes: true },
      { "skill-editor": skillEditorProbe },
    );

    expect(replay.requests.filter((request) => request.path.includes("someone-elses"))).toEqual([]);
    expect(replay.requests).toHaveLength(4);
  });

  it("fails a recorded body without body", async () => {
    const served = recordings();
    served.set(
      "skill-editor GET ",
      mutated(served.get("skill-editor GET "), (body: { skills: { body?: string }[] }) => {
        delete body.skills[0]?.body;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "skill-editor.schema.json#/$defs/list",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("body");
  });
});
