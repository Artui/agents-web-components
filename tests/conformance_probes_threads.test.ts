// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { threadsProbe } from "../src/conformance/probes/threads.js";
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
  const urls = { "data-threads-url": replay.urls["data-threads-url"] as string };
  const report = await probe({ urls, ...extra }, { threads: threadsProbe });
  const threads = report.surfaces.find((each) => each.name === "threads");
  return { threads, list: threads?.routes[0], detail: threads?.routes[1] };
}

describe("the threads probe", () => {
  it("passes the recorded listing and opens the thread it listed first", async () => {
    const { threads, list, detail } = await listing();
    expect(threads?.state).toBe("pass");
    expect(list?.pointer).toBe("threads.schema.json#/$defs/list");
    expect(detail?.state).toBe("pass");
  });

  it("names the row of a listing whose row lost its thread_id", async () => {
    replay.set(
      "threads GET ",
      mutated(recordings.get("threads GET "), (body: { threads: Record<string, unknown>[] }) => {
        delete body.threads.find((row) => row["thread_id"] === "t-read")?.["thread_id"];
      }),
    );
    const { threads, list } = await listing();
    expect(threads?.state).toBe("fail");
    expect(list?.pointer).toBe("threads.schema.json#/$defs/row");
    expect(list?.errors).toEqual(["/threads/4: / must have required property 'thread_id'"]);
  });

  it("fails a body with no list of rows as the list", async () => {
    replay.set(
      "threads GET ",
      mutated(recordings.get("threads GET "), (body: Record<string, unknown>) => {
        delete body["threads"];
      }),
    );
    const { list } = await listing();
    expect(list?.state).toBe("fail");
    expect(list?.pointer).toBe("threads.schema.json#/$defs/list");
  });

  it("fails a server that cannot be reached", async () => {
    const { list } = await listing({ fetch: () => Promise.reject(new Error("refused")) });
    expect(list?.state).toBe("fail");
    expect(list?.reason).toBe("refused");
  });
});
