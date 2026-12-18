// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { threadRunsProbe } from "../src/conformance/probes/thread_runs.js";
import { probe } from "../src/conformance/run_probe.js";
import type { ProbeConfig } from "../src/conformance/types.js";
import {
  djangoAgUiRecordings,
  mutated,
  type Recorded,
  type Replay,
  startReplay,
} from "./conformance/replay_server.js";
import detached from "./fixtures/detached_runs.json";

const EVENTS = "thread-runs GET {thread}/events/?after=0&limit=1";
const CANCEL = "thread-runs POST {thread}/cancel/";
const neverRan: Recorded = detached.probeNeverRan;
const gone: Recorded = detached.cancelGone;
const recordings = djangoAgUiRecordings();
let replay: Replay;

beforeEach(async () => {
  replay = await startReplay(recordings);
});

afterEach(async () => {
  await replay.close();
});

async function threadRuns(extra: Partial<ProbeConfig> = {}) {
  const urls = { "data-threads-url": replay.urls["data-threads-url"] as string };
  const report = await probe(
    { urls, params: { thread: "t1" }, ...extra },
    { "thread-runs": threadRunsProbe },
  );
  return routesOf(report);
}

async function threadRunsWriting(writes = true) {
  const urls = {
    endpoint: replay.urls["endpoint"] as string,
    "data-threads-url": replay.urls["data-threads-url"] as string,
  };
  return routesOf(await probe({ urls, writes }));
}

function routesOf(report: Awaited<ReturnType<typeof probe>>) {
  const surface = report.surfaces.find((each) => each.name === "thread-runs");
  return { surface, events: surface?.routes[0], cancel: surface?.routes[1] };
}

function withoutError(recorded: Recorded): Recorded {
  return mutated(recorded, (body: Record<string, unknown>) => {
    delete body["error"];
  });
}

describe("the thread-runs probe", () => {
  it("passes the recorded page and leaves cancel to --writes", async () => {
    const { surface, events, cancel } = await threadRuns();
    expect(surface?.state).toBe("pass");
    expect(events?.pointer).toBe("thread-runs.schema.json#/$defs/eventsPage");
    expect(cancel?.state).toBe("skipped");
  });

  it("fails a page that lost its run_id", async () => {
    replay.set(
      EVENTS,
      mutated(recordings.get(EVENTS), (body: Record<string, unknown>) => {
        delete body["run_id"];
      }),
    );
    const { events } = await threadRuns();
    expect(events?.state).toBe("fail");
    expect(events?.pointer).toBe("thread-runs.schema.json#/$defs/eventsPage");
  });

  it("reads the recorded 404 of a thread that never ran as absent", async () => {
    replay.set(EVENTS, neverRan);
    const { surface, events } = await threadRuns();
    expect(events?.state).toBe("absent");
    expect(surface?.state).toBe("skipped");
  });

  it("fails a 404 of events/ that carries no error", async () => {
    replay.set(EVENTS, withoutError(neverRan));
    const { events } = await threadRuns();
    expect(events?.state).toBe("fail");
    expect(events?.pointer).toBe("thread-runs.schema.json#/$defs/error");
  });

  it.each([
    ["accepted", recordings.get(CANCEL) as Recorded],
    ["with nothing to cancel", gone],
  ])("passes a cancel %s", async (_, recorded) => {
    replay.set(CANCEL, recorded);
    const { cancel } = await threadRunsWriting();
    expect(cancel?.state).toBe("pass");
  });

  it("sends no cancel to the run's own thread without --writes", async () => {
    const { events, cancel } = await threadRunsWriting(false);
    expect(events?.state).toBe("pass");
    expect(cancel).toMatchObject({ state: "skipped", reason: "a write: run with --writes" });
    expect(replay.requests.filter((request) => request.path.endsWith("/cancel/"))).toEqual([]);
  });

  it("fails a 404 of cancel/ that carries no error", async () => {
    replay.set(CANCEL, withoutError(gone));
    const { cancel } = await threadRunsWriting();
    expect(cancel?.state).toBe("fail");
    expect(cancel?.pointer).toBe("thread-runs.schema.json#/$defs/error");
  });

  it("reads a bare 404, a server without the routes, as absent", async () => {
    replay.set(EVENTS, { status: 404 });
    replay.set(CANCEL, { status: 404 });
    const { events, cancel } = await threadRunsWriting();
    expect([events?.state, cancel?.state]).toEqual(["absent", "absent"]);
  });

  it("skips every route while no thread is known", async () => {
    const { surface } = await threadRuns({ params: {} });
    expect(surface?.routes.map((route) => route.state)).toEqual(Array(6).fill("skipped"));
  });

  it("fails a server that cannot be reached", async () => {
    const { events } = await threadRuns({ fetch: () => Promise.reject(new Error("refused")) });
    expect(events?.state).toBe("fail");
    expect(events?.reason).toBe("refused");
  });
});

describe("the stop of one delegation, an optional route", () => {
  const STOP = "thread-runs POST {thread}/delegations/{delegation}/stop/";

  async function stopping(params: Record<string, string> = {}) {
    const urls = {
      endpoint: replay.urls["endpoint"] as string,
      "data-threads-url": replay.urls["data-threads-url"] as string,
    };
    const report = await probe({ urls, writes: true, params });
    const { surface } = routesOf(report);
    return surface?.routes.find(
      (route) => route.path === "{thread}/delegations/{delegation}/stop/",
    );
  }

  it("is skipped on the kit's own thread while no delegation is named", async () => {
    expect(await stopping()).toMatchObject({
      state: "skipped",
      reason: "no value for {delegation}",
    });
  });

  it("passes a 202, and reads a server without the route as absent", async () => {
    replay.set(STOP, {
      status: 202,
      body: { thread_id: "t1", delegation_id: "call-1", stop_requested: true },
    });
    expect(await stopping({ delegation: "call-1" })).toMatchObject({ state: "pass", status: 202 });
    const sent = replay.requests.find((request) => request.path.includes("/delegations/"));
    expect(sent?.method).toBe("POST");
    expect(sent?.path).toMatch(/\/agent\/threads\/[^/]+\/delegations\/call-1\/stop\/$/);
    expect(sent?.body).toBe("");
    replay.set(STOP, { status: 404 });
    expect(await stopping({ delegation: "call-1" })).toMatchObject({
      state: "absent",
      status: 404,
    });
  });

  it.each(["no_run", "no_delegation"])(
    "passes a served route's 404 refusal %s on the kit's ended thread, not absent",
    async (reason) => {
      replay.set(STOP, { status: 404, body: { error: "it ended", reason } });
      expect(await stopping({ delegation: "call-1" })).toMatchObject({
        state: "pass",
        status: 404,
      });
    },
  );

  it.each([404, 405])("reads a bodyless %s as absent, the route missing", async (status) => {
    replay.set(STOP, { status });
    expect(await stopping({ delegation: "call-1" })).toMatchObject({ state: "absent", status });
  });

  it("fails a 404 whose JSON carries no error", async () => {
    replay.set(STOP, { status: 404, body: { reason: "no_run" } });
    expect(await stopping({ delegation: "call-1" })).toMatchObject({ state: "fail" });
  });

  it("fails a refusal, such as a stop already asked", async () => {
    replay.set(STOP, { status: 409, body: { error: "already stopping", reason: "stopping" } });
    expect(await stopping({ delegation: "call-1" })).toMatchObject({
      state: "fail",
      reason: "answered 409",
    });
  });
});
