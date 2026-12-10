// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { agentsProbe } from "../src/conformance/probes/agents.js";
import { probe } from "../src/conformance/run_probe.js";
import {
  djangoAgUiRecordings,
  goServicesRecordings,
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("agents ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { agents: agentsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "agents");
  return surface as NonNullable<typeof surface>;
}

describe("agentsProbe", () => {
  const go = () => new Map([...goServicesRecordings()].filter(([key]) => key === "agents GET "));

  it("passes go-services' recorded directory", async () => {
    const surface = await run(go());

    expect(surface.state).toBe("pass");
    expect(surface.routes[0]?.pointer).toBe("agents.schema.json#/$defs/directory");
  });

  it("fails that directory without an entry's endpoint", async () => {
    const served = go();
    served.set(
      "agents GET ",
      mutated(served.get("agents GET "), (body: { agents: { endpoint?: string }[] }) => {
        delete body.agents[0]?.endpoint;
      }),
    );

    const surface = await run(served);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "agents.schema.json#/$defs/directory",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("endpoint");
  });

  it("passes django-ag-ui's recorded directory", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["pass"]);
  });
});
