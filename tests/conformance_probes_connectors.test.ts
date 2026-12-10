// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { connectorsProbe } from "../src/conformance/probes/connectors.js";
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("connectors ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { connectors: connectorsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "connectors");
  return surface as NonNullable<typeof surface>;
}

describe("connectorsProbe", () => {
  it("passes the recorded own and available lists", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["pass", "pass"]);
  });

  it("fails a recorded body without id", async () => {
    const served = recordings();
    served.set(
      "connectors GET ",
      mutated(served.get("connectors GET "), (body: { connectors: { id?: string }[] }) => {
        delete body.connectors[0]?.id;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "connectors.schema.json#/$defs/list",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("id");
  });

  it("fails a recorded body without connectors", async () => {
    const served = recordings();
    served.set(
      "connectors GET available/",
      mutated(served.get("connectors GET available/"), (body: { connectors?: unknown }) => {
        delete body.connectors;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[1]).toMatchObject({
      state: "fail",
      pointer: "connectors.schema.json#/$defs/available",
    });
    expect(surface.routes[1]?.errors.join(" ")).toContain("connectors");
  });
});
