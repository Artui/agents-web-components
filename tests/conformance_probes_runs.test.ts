// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runsProbe } from "../src/conformance/probes/runs.js";
import { probe } from "../src/conformance/run_probe.js";
import type { ProbeConfig } from "../src/conformance/types.js";
import {
  djangoAgUiRecordings,
  mutated,
  type Replay,
  startReplay,
} from "./conformance/replay_server.js";

const recordings = djangoAgUiRecordings();
let replay: Replay;

beforeEach(async () => {
  replay = await startReplay(recordings);
});

afterEach(async () => {
  await replay.close();
});

async function listing(extra: Partial<ProbeConfig> = {}) {
  const urls = { "data-runs-url": replay.urls["data-runs-url"] as string };
  const report = await probe({ urls, ...extra }, { runs: runsProbe });
  const runs = report.surfaces.find((each) => each.name === "runs");
  return { runs, index: runs?.routes[0], resume: runs?.routes[1] };
}

describe("the runs probe", () => {
  it("passes the recorded index and leaves resume to --writes", async () => {
    const { runs, index, resume } = await listing();
    expect(runs?.state).toBe("pass");
    expect(index?.pointer).toBe("runs.schema.json#/$defs/index");
    expect(resume?.state).toBe("skipped");
  });

  it("names the row of an index whose row lost its run_id", async () => {
    replay.set(
      "runs GET ",
      mutated(recordings.get("runs GET "), (body: { runs: Record<string, unknown>[] }) => {
        delete body.runs[1]?.["run_id"];
      }),
    );
    const { runs, index } = await listing();
    expect(runs?.state).toBe("fail");
    expect(index?.pointer).toBe("runs.schema.json#/$defs/row");
    expect(index?.errors).toEqual(["/runs/1: / must have required property 'run_id'"]);
  });

  it("fails a body with no list of rows as the index", async () => {
    replay.set(
      "runs GET ",
      mutated(recordings.get("runs GET "), (body: Record<string, unknown>) => {
        delete body["runs"];
      }),
    );
    const { index } = await listing();
    expect(index?.state).toBe("fail");
    expect(index?.pointer).toBe("runs.schema.json#/$defs/index");
  });

  it("fails a server that cannot be reached", async () => {
    const { index } = await listing({ fetch: () => Promise.reject(new Error("refused")) });
    expect(index?.state).toBe("fail");
    expect(index?.reason).toBe("refused");
  });
});
