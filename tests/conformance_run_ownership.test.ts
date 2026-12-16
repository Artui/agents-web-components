// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { probe } from "../src/conformance/run_probe.js";
import type { ProbeReport, RouteResult } from "../src/conformance/types.js";
import {
  djangoAgUiRecordings,
  type Recorded,
  type Replay,
  recordedRun,
  startReplay,
} from "./conformance/replay_server.js";

const STANDING = "standing-thread";
const STANDING_RUN = "standing-run";

let replay: Replay;

beforeEach(async () => {
  replay = await startReplay(djangoAgUiRecordings());
});

afterEach(async () => {
  await replay.close();
});

function naming(thread: string): Recorded {
  const run = recordedRun("ordinary");
  return { ...run, body: String(run.body).split("thread-recorded").join(thread) };
}

function namingRun(run: string): Recorded {
  const recorded = recordedRun("ordinary");
  return { ...recorded, body: String(recorded.body).split("run-ordinary").join(run) };
}

function written(): string[] {
  return replay.requests
    .filter((request) => request.method !== "GET")
    .map((request) => `${request.method} ${request.path}`);
}

function route(report: ProbeReport, surface: string, method: string, path: string): RouteResult {
  const found = report.surfaces
    .find((each) => each.name === surface)
    ?.routes.find((each) => each.method === method && each.path === path);
  if (found === undefined) {
    throw new Error(`no ${method} ${path}`);
  }
  return found;
}

describe("the thread a run names", () => {
  it("is not written to when it is not the one the kit posted", async () => {
    replay.set("run POST ", naming(STANDING));
    const report = await probe({ urls: replay.urls, params: replay.params, writes: true });
    const posted = replay.thread();
    const sent = written();
    expect(sent.filter((each) => each.includes(STANDING))).toEqual([]);
    expect(sent.filter((each) => each.includes("/resume/") || each.includes("/fork/"))).toEqual([]);
    expect(sent.filter((each) => each.startsWith("DELETE /agent/threads/"))).toEqual([]);
    const rename = route(report, "threads", "PATCH", "{thread}/");
    expect(rename.state).toBe("skipped");
    expect(rename.reason).toContain(`thread ${posted}`);
    expect(rename.reason).toContain(`thread ${STANDING}`);
    const resume = route(report, "runs", "POST", "../resume/{run}/");
    expect(resume.reason).toContain(STANDING);
  });

  it("is still read when it is not the one the kit posted", async () => {
    replay.set("run POST ", naming(STANDING));
    const report = await probe({ urls: replay.urls, params: replay.params });
    const events = route(report, "thread-runs", "GET", "{thread}/events/?after=0&limit=1");
    expect(events.url).toContain(`/${STANDING}/events/`);
  });

  it("is written to when it is the one the kit posted", async () => {
    await probe({ urls: replay.urls, params: replay.params, writes: true });
    const posted = replay.thread();
    expect(written()).toEqual(
      expect.arrayContaining([
        `PATCH /agent/threads/${posted}/`,
        `POST /agent/threads/${posted}/read/`,
        `DELETE /agent/threads/${posted}/`,
      ]),
    );
  });

  it("is not deleted when the fork's stream names it", async () => {
    replay.set("runs POST ../resume/{run}/", recordedRun("ordinary"));
    replay.set("runs POST ../fork/{run}/", naming(STANDING));
    await probe({ urls: replay.urls, params: replay.params, writes: true });
    const deletes = written().filter((each) => each.startsWith("DELETE /agent/threads/"));
    expect(deletes).toHaveLength(2);
    expect(deletes.filter((each) => each.includes(STANDING))).toEqual([]);
  });
});

describe("the run a stream names", () => {
  it("is not resumed or forked when it is not the one the kit posted, though its thread is", async () => {
    replay.set("run POST ", namingRun(STANDING_RUN));
    const report = await probe({ urls: replay.urls, params: replay.params, writes: true });
    const sent = written();
    expect(sent.filter((each) => each.includes(STANDING_RUN))).toEqual([]);
    expect(sent.filter((each) => each.includes("/resume/") || each.includes("/fork/"))).toEqual([]);
    const posted = replay.run();
    for (const [path, label] of [
      ["../resume/{run}/", "resume"],
      ["../fork/{run}/", "fork"],
    ] as const) {
      const each = route(report, "runs", "POST", path);
      expect([label, each.state]).toEqual([label, "skipped"]);
      expect(each.reason).toContain(`runId ${posted}`);
      expect(each.reason).toContain(`run ${STANDING_RUN}`);
    }
    expect(route(report, "runs", "POST", "../fork/{run}/ (held thread)").state).toBe("skipped");
    const thread = replay.thread();
    expect(sent).toEqual(
      expect.arrayContaining([
        `PATCH /agent/threads/${thread}/`,
        `POST /agent/threads/${thread}/read/`,
        `DELETE /agent/threads/${thread}/`,
      ]),
    );
    expect(sent.filter((each) => each.startsWith("DELETE /agent/threads/"))).toHaveLength(1);
  });
});
