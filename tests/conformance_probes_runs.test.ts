// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runsProbe } from "../src/conformance/probes/runs.js";
import { formatReport } from "../src/conformance/report.js";
import { probe } from "../src/conformance/run_probe.js";
import type { ProbeConfig, ProbeReport } from "../src/conformance/types.js";
import {
  byThread,
  djangoAgUiRecordings,
  mutated,
  type Recorded,
  type Replay,
  recordedRun,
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
    expect(index?.errors).toEqual(["/runs/1 must have required property 'run_id'"]);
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

describe("the fork under --writes", () => {
  const RESUME = "runs POST ../resume/{run}/";
  const FORK = "runs POST ../fork/{run}/";
  const HELD = "../fork/{run}/ (held thread)";
  const DELETE = "threads DELETE {thread}/";
  const refusal: Recorded = { status: 409, body: { error: "the thread is held" } };

  function serve(held: Recorded): void {
    replay.set(RESUME, recordedRun("ordinary"));
    replay.set(
      FORK,
      byThread(() => replay.thread(), held, recordedRun("ordinary")),
    );
  }

  async function walk(
    extra: Partial<ProbeConfig> = {},
    gates = ["endpoint", "data-runs-url", "data-threads-url"],
  ) {
    const urls = Object.fromEntries(gates.map((gate) => [gate, replay.urls[gate] as string]));
    return probe({ urls, params: replay.params, writes: true, ...extra });
  }

  function forkOf(report: ProbeReport, path = "../fork/{run}/") {
    const runs = report.surfaces.find((each) => each.name === "runs");
    return runs?.routes.find((route) => route.method === "POST" && route.path === path);
  }

  function posted(prefix: string) {
    return replay.requests
      .filter((request) => request.method === "POST" && request.path.startsWith(prefix))
      .map((request) => JSON.parse(request.body) as { threadId: string; runId: string });
  }

  function deleted(): string[] {
    return replay.requests
      .filter((request) => request.method === "DELETE")
      .map((request) => request.path);
  }

  it("passes a server that answers 409 to the held thread and a run to another id", async () => {
    serve(refusal);
    const report = await walk();
    expect(report.ok).toBe(true);
    expect(forkOf(report)).toMatchObject({ state: "pass", status: 200 });
    expect(forkOf(report, HELD)).toMatchObject({ state: "pass", status: 409, warnings: [] });
    expect(report.surfaces.find((each) => each.name === "runs")?.state).toBe("pass");
    expect(report.level).toBe(2);
    expect(formatReport(report)).toMatch(
      /\/agent\/fork\/run-ordinary\/ \(held thread\) 409 {2}pass\n/,
    );
  });

  it("forks into an id that is neither the run's thread nor its run, then tries the held one", async () => {
    serve(refusal);
    await walk();
    const [fresh, again, ...rest] = posted("/agent/fork/");
    expect(rest).toEqual([]);
    expect(fresh?.threadId).not.toBe(replay.thread());
    expect(fresh?.threadId).not.toBe(fresh?.runId);
    expect(fresh?.threadId).not.toBe("run-ordinary");
    expect(again?.threadId).toBe(replay.thread());
    expect(again?.runId).not.toBe(fresh?.runId);
  });

  it("keeps ok, the surface and the level when a server forks into the held thread, with a warning", async () => {
    serve(refusal);
    const strict = await walk();
    serve({ status: 200, body: recordedRun("ordinary").body, contentType: "text/event-stream" });
    const report = await walk();
    expect(report.ok).toBe(true);
    expect(report.level).toBe(strict.level);
    expect(report.surfaces.find((each) => each.name === "runs")?.state).toBe("pass");
    const held = forkOf(report, HELD);
    expect(held).toMatchObject({ state: "skipped", status: 200, reason: "answered 200, not 409" });
    expect(held?.warnings).toEqual([
      "the server forked into a thread it already holds, which the contract answers with 409",
    ]);
    expect(formatReport(report)).toContain(
      "      warning: the server forked into a thread it already holds, which the contract answers with 409",
    );
    expect(JSON.stringify(report)).toContain("which the contract answers with 409");
  });

  it.each([500, 404, 400])("fails a held thread answered %i", async (status) => {
    serve({ status, body: { error: "no" } });
    const report = await walk();
    expect(report.ok).toBe(false);
    expect(forkOf(report)?.state).toBe("pass");
    expect(forkOf(report, HELD)).toMatchObject({ state: "fail", status });
    expect(report.surfaces.find((each) => each.name === "runs")?.state).toBe("fail");
  });

  it("fails a held-thread request that cannot be sent", async () => {
    serve(refusal);
    const onRunThread = (body: unknown) =>
      replay.requests.length > 0 && String(body).includes(replay.thread());
    const fetcher: typeof fetch = (input, init) =>
      onRunThread(init?.body) && String(input).includes("/fork/")
        ? Promise.reject(new Error("reset"))
        : fetch(input, init);
    const report = await walk({ fetch: fetcher });
    expect(forkOf(report, HELD)).toMatchObject({ state: "fail", reason: "reset" });
  });

  it("sends nothing to fork without --writes", async () => {
    serve(refusal);
    const report = await walk({ writes: false });
    expect(forkOf(report)?.state).toBe("skipped");
    expect(forkOf(report, HELD)).toMatchObject({
      state: "skipped",
      reason: "a write: run with --writes",
    });
    expect(posted("/agent/fork/")).toEqual([]);
    expect(deleted()).toEqual([]);
  });

  it("does not try the held thread after a fork that did not pass", async () => {
    replay.set(RESUME, recordedRun("ordinary"));
    replay.set(FORK, { status: 500, body: { error: "no" } });
    const report = await walk();
    expect(forkOf(report)).toMatchObject({ state: "fail", status: 500 });
    expect(forkOf(report, HELD)).toMatchObject({
      state: "skipped",
      reason: "the fork above read fail",
    });
    expect(posted("/agent/fork/")).toHaveLength(1);
    expect(deleted()).toEqual([`/agent/threads/${replay.thread()}/`]);
  });

  it("deletes the fork's thread after the run's own, and only that", async () => {
    serve(refusal);
    await walk();
    const [fresh] = posted("/agent/fork/");
    expect(deleted()).toEqual([
      `/agent/threads/${replay.thread()}/`,
      `/agent/threads/${fresh?.threadId}/`,
    ]);
    const order = replay.requests.map((request) => `${request.method} ${request.path}`);
    const forks = order.flatMap((entry, at) => (entry.startsWith("POST /agent/fork/") ? [at] : []));
    const own = order.indexOf(`DELETE /agent/threads/${replay.thread()}/`);
    const theirs = order.indexOf(`DELETE /agent/threads/${fresh?.threadId}/`);
    expect(own).toBeGreaterThan(Math.max(...forks));
    expect(theirs).toBeGreaterThan(own);
  });

  it("leaves the fork's thread when the threads surface is not configured", async () => {
    serve(refusal);
    const report = await walk({}, ["endpoint", "data-runs-url"]);
    expect(report.ok).toBe(true);
    expect(deleted()).toEqual([]);
  });

  it("warns, without failing, when the fork's thread cannot be deleted", async () => {
    serve(refusal);
    replay.set(DELETE, (request) =>
      request.path.includes(replay.thread())
        ? { status: 204 }
        : { status: 500, body: { error: "no" } },
    );
    const report = await walk();
    const [fresh] = posted("/agent/fork/");
    const own = report.surfaces
      .find((each) => each.name === "threads")
      ?.routes.find((route) => route.method === "DELETE");
    expect(report.ok).toBe(true);
    expect(own).toMatchObject({ state: "pass" });
    expect(own?.warnings).toEqual([
      `the thread the kit's fork created, ${fresh?.threadId}, was not deleted: answered 500`,
    ]);
  });

  it("warns with what was thrown when the delete cannot be sent", async () => {
    serve(refusal);
    const fetcher: typeof fetch = (input, init) =>
      init?.method === "DELETE" && !String(input).includes(replay.thread())
        ? Promise.reject(new Error("reset"))
        : fetch(input, init);
    const report = await walk({ fetch: fetcher });
    const own = report.surfaces
      .find((each) => each.name === "threads")
      ?.routes.find((route) => route.method === "DELETE");
    expect(report.ok).toBe(true);
    expect(own?.warnings[0]).toMatch(/was not deleted: reset$/);
  });

  it("deletes the fork's thread when the fork answered 200 with a stream that does not pass", async () => {
    replay.set(RESUME, recordedRun("ordinary"));
    replay.set(FORK, { status: 200, contentType: "text/event-stream", body: "data: nope\n\n" });
    const report = await walk();
    const [fresh] = posted("/agent/fork/");
    expect(forkOf(report)).toMatchObject({ state: "fail", status: 200 });
    expect(forkOf(report, HELD)).toMatchObject({ state: "skipped" });
    expect(deleted()).toEqual([
      `/agent/threads/${replay.thread()}/`,
      `/agent/threads/${fresh?.threadId}/`,
    ]);
  });

  it("never deletes a thread named with --param forked", async () => {
    serve(refusal);
    await walk({ params: { ...replay.params, forked: "theirs" } });
    expect(deleted().some((path) => path.includes("theirs"))).toBe(false);
    expect(deleted()).toHaveLength(2);
  });

  describe("where no fork of the kit's sets the thread", () => {
    function named() {
      return { params: { ...replay.params, forked: "theirs" } };
    }

    it("never deletes the named thread when the fork answers 409", async () => {
      replay.set(RESUME, recordedRun("ordinary"));
      replay.set(FORK, refusal);
      await walk(named());
      expect(deleted()).toEqual([`/agent/threads/${replay.thread()}/`]);
    });

    it("never deletes the named thread when the run surface is not tried", async () => {
      replay.set(RESUME, recordedRun("ordinary"));
      replay.set(FORK, byThread("thread-recorded", refusal, recordedRun("ordinary")));
      await walk({ ...named(), run: false }, ["data-threads-url"]);
      expect(posted("/agent/fork/")).toEqual([]);
      expect(deleted()).toEqual([]);
    });
  });
});
