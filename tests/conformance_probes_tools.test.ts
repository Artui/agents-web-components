// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { toolsProbe } from "../src/conformance/probes/tools.js";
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("tools ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { tools: toolsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "tools");
  return surface as NonNullable<typeof surface>;
}

describe("toolsProbe", () => {
  it("passes the recorded catalog", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["pass"]);
  });

  it("fails a recorded body without summary", async () => {
    const served = recordings();
    served.set(
      "tools GET ",
      mutated(served.get("tools GET "), (body: { summary?: string }[]) => {
        delete body[0]?.summary;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "tools.schema.json#/$defs/catalog",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("summary");
  });
});
