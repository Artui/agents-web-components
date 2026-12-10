// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { skillsProbe } from "../src/conformance/probes/skills.js";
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("skills ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { skills: skillsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "skills");
  return surface as NonNullable<typeof surface>;
}

describe("skillsProbe", () => {
  it("passes the recorded catalog", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["pass"]);
  });

  it("fails a recorded body without title", async () => {
    const served = recordings();
    served.set(
      "skills GET ",
      mutated(served.get("skills GET "), (body: { title?: string }[]) => {
        delete body[0]?.title;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "skills.schema.json#/$defs/catalog",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("title");
  });
});
