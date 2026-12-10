// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { attachmentsProbe } from "../src/conformance/probes/attachments.js";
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
  return new Map([...djangoAgUiRecordings()].filter(([key]) => key.startsWith("attachments ")));
}

async function run(served: Map<string, Recorded>, writes = false) {
  replay = await startReplay(served);
  const report = await probe(
    { urls: replay.urls, params: replay.params, writes },
    { attachments: attachmentsProbe },
  );
  const surface = report.surfaces.find((each) => each.name === "attachments");
  return surface as NonNullable<typeof surface>;
}

describe("attachmentsProbe", () => {
  it("passes the recorded upload under writes", async () => {
    const surface = await run(recordings(), true);

    expect(surface.routes.map((route) => route.state)).toEqual(["pass"]);
  });

  it("uploads nothing without writes", async () => {
    const surface = await run(recordings());

    expect(surface.routes.map((route) => route.state)).toEqual(["skipped"]);
  });

  it("fails a recorded body without id", async () => {
    const served = recordings();
    served.set(
      "attachments POST ",
      mutated(served.get("attachments POST "), (body: { id?: string }) => {
        delete body.id;
      }),
    );

    const surface = await run(served, true);

    expect(surface.state).toBe("fail");
    expect(surface.routes[0]).toMatchObject({
      state: "fail",
      pointer: "attachments.schema.json#/$defs/ref",
    });
    expect(surface.routes[0]?.errors.join(" ")).toContain("id");
  });
});
