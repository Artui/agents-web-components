// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { mcpAppsProbe } from "../src/conformance/probes/mcp_apps.js";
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("mcp-apps ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { "mcp-apps": mcpAppsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "mcp-apps");
  return surface as NonNullable<typeof surface>;
}

describe("mcpAppsProbe", () => {
  it("passes the recorded resource read", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["pass"]);
  });

  it("fails a recorded body without result", async () => {
    const served = recordings();
    served.set(
      "mcp-apps POST ",
      mutated(served.get("mcp-apps POST "), (body: { result?: unknown }) => {
        delete body.result;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "mcp-apps.schema.json#/$defs/result",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("result");
  });

  it("skips the read when no server and uri are named", async () => {
    replay = await startReplay(recordings());

    const report = await probe({ urls: replay.urls }, { "mcp-apps": mcpAppsProbe });

    const surface = report.surfaces.find((each) => each.name === "mcp-apps");
    expect(surface?.state).toBe("skipped");
    expect(replay.requests).toEqual([]);
  });
});
