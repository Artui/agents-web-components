// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RunAgentInputSchema } from "@ag-ui/core/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/conformance/cli.js";
import { formatReport } from "../src/conformance/report.js";
import { probe, UNDECLARED } from "../src/conformance/run_probe.js";
import type { ProbeConfig, ProbeReport, Route, RouteResult } from "../src/conformance/types.js";
import {
  byThread,
  djangoAgUiRecordings,
  goServicesRecordings,
  mutated,
  type Recorded,
  type Replay,
  recordedRun,
  routeMap,
  startReplay,
} from "./conformance/replay_server.js";

vi.mock("@ag-ui/core/schemas", async (original) => {
  const real = await original<typeof import("@ag-ui/core/schemas")>();
  const safeParse = (frame: { changed?: boolean }) => {
    const parsed = real.EventSchemas.safeParse(frame);
    return frame.changed === true && parsed.success
      ? { ...parsed, data: { ...parsed.data, changed: false } }
      : parsed;
  };
  return { ...real, EventSchemas: { ...real.EventSchemas, safeParse } };
});

let replay: Replay;
let recordings: Map<string, Recorded>;

beforeEach(async () => {
  recordings = djangoAgUiRecordings();
  replay = await startReplay(recordings);
});

afterEach(async () => {
  await replay.close();
});

function config(extra: Partial<ProbeConfig> = {}): ProbeConfig {
  return { urls: replay.urls, params: replay.params, ...extra };
}

function surface(report: ProbeReport, name: string) {
  const found = report.surfaces.find((each) => each.name === name);
  if (found === undefined) {
    throw new Error(`no ${name}`);
  }
  return found;
}

function routeOf(report: ProbeReport, name: string, method: string, path: string): RouteResult {
  const found = surface(report, name).routes.find((r) => r.method === method && r.path === path);
  if (found === undefined) {
    throw new Error(`no ${name} ${method} ${path}`);
  }
  return found;
}

function stream(frames: readonly object[]): Recorded {
  return {
    status: 200,
    contentType: "text/event-stream",
    body: frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(""),
  };
}

/** A local URL nothing listens on: a port bound, then let go. */
async function closedUrl(): Promise<string> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((done) => server.close(() => done()));
  return `http://127.0.0.1:${port}/agent/`;
}

const STARTED = { type: "RUN_STARTED", threadId: "t-1", runId: "r-1" };
const FINISHED = { type: "RUN_FINISHED", threadId: "t-1", runId: "r-1" };

describe("probe over django-ag-ui's recordings", () => {
  it("passes every read, keeps the run's ids, and reaches level 2 without writes", async () => {
    const report = await probe(config());
    expect(report.ok).toBe(true);
    expect(report.level).toBe(2);
    expect(surface(report, "attachments").state).toBe("skipped");
    expect(routeOf(report, "threads", "PATCH", "{thread}/")).toMatchObject({
      state: "skipped",
      reason: "a write: run with --writes",
    });
    const events = routeOf(report, "thread-runs", "GET", "{thread}/events/?after=0&limit=1");
    expect(events.url).toBe(
      `${replay.urls["data-threads-url"]}${replay.thread()}/events/?after=0&limit=1`,
    );
    expect(events.pointer).toBe("thread-runs.schema.json#/$defs/eventsPage");
    const run = replay.requests.find((request) => request.path === "/agent/");
    expect(JSON.parse(run?.body ?? "")).toMatchObject({ messages: [{ role: "user" }] });
    expect(run?.headers["accept"]).toBe("text/event-stream");
    expect(report.warnings).toContain(
      "threads is configured, but the capabilities document omits it: a chat with data-capabilities-url would not use it",
    );
  });

  it("sends the writes under writes, the CSRF token echoed, and fails what is not recorded", async () => {
    const report = await probe(config({ writes: true, headers: { cookie: "a=1; csrftoken=tok" } }));
    expect(surface(report, "skill-editor").state).toBe("pass");
    expect(routeOf(report, "runs", "POST", "../resume/{run}/")).toMatchObject({
      state: "fail",
      reason: "answered 404",
      url: `${replay.url}/agent/resume/${replay.run()}/`,
    });
    expect(routeOf(report, "thread-runs", "POST", "{thread}/tasks/{task}/answer/")).toMatchObject({
      state: "skipped",
      reason: "no value for {task}, {question}",
    });
    expect(report.ok).toBe(false);
    expect(report.level).toBe(1);
    const patch = replay.requests.find((request) => request.method === "PATCH");
    expect(patch?.headers["x-csrftoken"]).toBe("tok");
    expect(JSON.parse(patch?.body ?? "")).toEqual({ title: "agui-conformance" });
    const upload = replay.requests.find((request) => request.path === "/attachments/");
    expect(upload?.headers["content-type"]).toMatch(/^multipart\/form-data/);
    expect(upload?.body).toContain('filename="agui-conformance.txt"');
    for (const ending of ["/read/", "/cancel/"]) {
      const bare = replay.requests.find(
        (request) => request.path === `/agent/threads/${replay.thread()}${ending}`,
      );
      expect(bare?.body, ending).toBe("");
      expect(bare?.headers["content-type"], ending).toBeUndefined();
    }
    const fired = replay.requests.find((request) => request.path.endsWith("/run/"));
    expect([fired?.body, fired?.headers["content-type"]]).toEqual(["{}", "application/json"]);
    expect(replay.requests.find((request) => request.method === "DELETE")?.body).toBe("");
  });

  it("keeps an X-CSRFToken the caller set, and sends none without the cookie", async () => {
    await probe(
      config({ writes: true, headers: { Cookie: "csrftoken=tok", "X-CSRFToken": "mine" } }),
    );
    const writes = replay.requests.filter((request) => request.method !== "GET");
    expect(new Set(writes.map((request) => request.headers["x-csrftoken"]))).toEqual(
      new Set(["mine"]),
    );
    replay.requests.length = 0;
    await probe(config({ writes: true }));
    expect(replay.requests.some((request) => "x-csrftoken" in request.headers)).toBe(false);
  });

  it("fails a recorded row without a key the schema requires, naming the pointer", async () => {
    replay.set(
      "threads GET ",
      mutated(recordings.get("threads GET "), (body: { threads: Record<string, unknown>[] }) => {
        delete body.threads[0]?.["thread_id"];
      }),
    );
    const report = await probe(config());
    expect(routeOf(report, "threads", "GET", "")).toMatchObject({
      state: "fail",
      pointer: "threads.schema.json#/$defs/row",
      errors: ["/threads/0 must have required property 'thread_id'"],
    });
    expect(report.ok).toBe(false);
    expect(report.level).toBe(0);
    expect(report.errors).toEqual([]);
  });

  it("fails a declared surface that fails, and warns of one declared but not given", async () => {
    replay.set("capabilities GET ", {
      status: 200,
      body: { contractVersion: 1, surfaces: ["tools", "routines"] },
    });
    replay.set("tools GET ", { status: 200, body: { tools: [] } });
    const urls = { ...replay.urls };
    delete urls["data-routines-url"];
    const map = routeMap();
    const report = await probe(config({ urls }), undefined, { ...map, contractVersion: 2 });
    expect(report.errors).toEqual(["the capabilities document declares tools, which fails"]);
    const omits = (name: string) =>
      `${name} is configured, but the capabilities document omits it: a chat with data-capabilities-url would not use it`;
    expect(report.warnings).toEqual([
      "the capabilities document declares contractVersion 1, below 2",
      ...["thread-runs", "runs", "threads", "attachments", "transcribe", "skills"].map(omits),
      omits("skill-editor"),
      "the capabilities document declares routines, but no data-routines-url was given",
      omits("connectors"),
    ]);
    expect(surface(report, "routines").state).toBe("unconfigured");
  });

  it("warns of nothing when the document declares exactly what is configured", async () => {
    const urls = { ...replay.urls };
    delete urls["data-routines-url"];
    const configured = routeMap().surfaces;
    const declared = Object.keys(configured).filter((name) => {
      const each = configured[name];
      return (each?.level ?? 0) > 0 && urls[each?.gate ?? ""] !== undefined;
    });
    replay.set("capabilities GET ", {
      status: 200,
      body: { contractVersion: 1, surfaces: declared },
    });
    const report = await probe(config({ urls }));
    expect(declared).toContain("mcp-apps");
    expect(surface(report, "agents").state).toBe("pass");
    expect(report.warnings).toEqual([]);
    expect(report.errors).toEqual([]);
  });

  it("asks no declaration of a surface the chat uses whatever its document says", () => {
    const chat = readFileSync("src/core/ag_ui_chat.ts", "utf8");
    const named = chat.slice(
      chat.indexOf("type SurfaceName ="),
      chat.indexOf(";", chat.indexOf("type SurfaceName =")),
    );
    const leveled = Object.entries(routeMap().surfaces).filter(([, each]) => (each.level ?? 0) > 0);
    for (const [name] of leveled) {
      expect(named.includes(`"${name}"`), name).toBe(!UNDECLARED.has(name));
    }
  });

  it("fails the capabilities document itself, and then checks nothing against it", async () => {
    replay.set("capabilities GET ", { status: 200, body: { surfaces: [] } });
    const report = await probe(config());
    expect(routeOf(report, "capabilities", "GET", "").errors).toEqual([
      "/ must have required property 'contractVersion'",
    ]);
    expect(report.warnings).toEqual([]);
    expect(report.ok).toBe(false);
  });

  it("reads level 0 untested under no run, and none reached", async () => {
    const report = await probe(config({ run: false }));
    expect(surface(report, "run").state).toBe("untested");
    expect(report.level).toBeNull();
    expect(replay.requests.some((request) => request.path === "/agent/")).toBe(false);
  });

  it("reads a write its own probe sent to a given thread as skipped, though the probe failed it", async () => {
    const report = await probe(config({ writes: true, run: false, params: { thread: "t1" } }), {
      "thread-runs": async (ctx) =>
        Promise.all(
          ctx.surface.routes.slice(0, 2).map(async (route) => {
            const answer = await ctx.send(route).catch((error: Error) => error);
            const { method, path } = route;
            const failed = { surface: ctx.name, method, path, errors: [], warnings: [] };
            return answer instanceof Error
              ? { ...failed, state: "fail" as const, reason: answer.message }
              : ctx.check(route, answer);
          }),
        ),
    });
    const [events, cancel] = surface(report, "thread-runs").routes;
    expect(events?.state).toBe("pass");
    expect(cancel).toEqual({
      surface: "thread-runs",
      method: "POST",
      path: "{thread}/cancel/",
      state: "skipped",
      reason: "a write to {thread}, which the kit's own run did not start",
      errors: [],
      warnings: [],
    });
    expect(replay.requests.some((request) => request.path.endsWith("/cancel/"))).toBe(false);
  });

  it("writes to no thread or run its own run did not start, read from a list or given", async () => {
    const theirs = "a write to {thread}, which the kit's own run did not start";
    const report = await probe(
      config({ writes: true, run: false, params: { ...replay.params, run: "r-given" } }),
    );
    expect(routeOf(report, "threads", "GET", "{thread}/")).toMatchObject({
      state: "pass",
      url: `${replay.urls["data-threads-url"]}t-failed/`,
    });
    for (const [name, method, path] of [
      ["threads", "PATCH", "{thread}/"],
      ["threads", "POST", "{thread}/read/"],
      ["threads", "DELETE", "{thread}/"],
      ["thread-runs", "POST", "{thread}/cancel/"],
    ] as const) {
      expect(routeOf(report, name, method, path)).toMatchObject({
        state: "skipped",
        reason: theirs,
      });
    }
    expect(routeOf(report, "runs", "POST", "../fork/{run}/")).toMatchObject({
      state: "skipped",
      reason: "a write to {run}, which the kit's own run did not start",
    });
    expect(routeOf(report, "runs", "POST", "../fork/{run}/ (held thread)")).toMatchObject({
      state: "skipped",
      reason: "the fork above read skipped",
    });
    const sent = replay.requests.filter((request) => request.method !== "GET");
    expect(sent.filter((request) => request.path.startsWith("/agent/"))).toEqual([]);
    expect(sent.length).toBeGreaterThan(0);
    await probe(config({ writes: true, run: false }), {
      threads: async (ctx) => {
        const write = ctx.surface.routes.find((route) => route.method === "DELETE") as Route;
        ctx.vars.set("thread", "t-given");
        await expect(ctx.send(write)).rejects.toThrow(theirs);
        return [];
      },
    });
    await probe(config({ writes: true }), {
      threads: async (ctx) => {
        const write = ctx.surface.routes.find((route) => route.method === "DELETE") as Route;
        ctx.vars.set("thread", "t-given");
        await expect(ctx.send(write)).rejects.toThrow(theirs);
        return [];
      },
    });
    // Each delete is the routines probe's, of the routine its own walk created, one per walk.
    const deletes = replay.requests.filter((request) => request.method === "DELETE");
    expect(new Set(deletes.map((request) => request.path))).toEqual(new Set(["/routines/1/"]));
  });

  it("warns of a list with no rows, which checked nothing", async () => {
    replay.set("threads GET ", { status: 200, body: { threads: [] } });
    const report = await probe(config({ run: false }));
    expect(routeOf(report, "threads", "GET", "").warnings).toEqual([
      'listed zero rows at "/threads": nothing was checked',
    ]);
    expect(routeOf(report, "threads", "GET", "{thread}/")).toMatchObject({
      state: "skipped",
      reason: "no value for {thread}",
    });
  });

  it("reads an optional route's 404 or 405 as absent", async () => {
    replay.set("threads POST {thread}/read/", undefined);
    let report = await probe(config({ writes: true }));
    expect(routeOf(report, "threads", "POST", "{thread}/read/").state).toBe("absent");
    replay.set("threads POST {thread}/read/", { status: 405 });
    report = await probe(config({ writes: true }));
    expect(routeOf(report, "threads", "POST", "{thread}/read/")).toMatchObject({
      state: "absent",
      status: 405,
    });
  });

  it("fails a body that is not JSON, or not parseable as JSON", async () => {
    replay.set("tools GET ", { status: 200, body: "<html>", contentType: "text/html" });
    replay.set("skills GET ", { status: 200 });
    replay.set("agents GET ", { status: 200, body: "{nope", contentType: "application/json" });
    const report = await probe(config());
    expect(routeOf(report, "tools", "GET", "").reason).toBe("answered text/html, not JSON");
    expect(routeOf(report, "skills", "GET", "").reason).toBe("answered no content type, not JSON");
    expect(routeOf(report, "agents", "GET", "").reason).toBe("answered application/json, not JSON");
  });

  it.each([
    ["a frame that is not JSON", "data: {nope\n\n", "frame 1 is not JSON"],
    ["a frame AG-UI does not know", "data: {}\n\n", "frame 1 fails AG-UI's schema"],
    [
      "a frame the schema changes",
      `data: ${JSON.stringify({ ...STARTED, changed: true })}\n\n`,
      "frame 1 is changed by AG-UI's schema",
    ],
    ["no event", ": keepalive\n\n", "the stream carries no event"],
  ])("fails a run stream with %s", async (_, body, error) => {
    replay.set("run POST ", { status: 200, contentType: "text/event-stream", body });
    const report = await probe(config());
    expect(routeOf(report, "run", "POST", "").errors[0]).toContain(error);
    expect(report.level).toBeNull();
  });

  it("fails a run stream out of AG-UI's order, and keeps no ids from it", async () => {
    replay.set("run POST ", stream([{ type: "TEXT_MESSAGE_CONTENT", messageId: "m", delta: "x" }]));
    const report = await probe(config());
    expect(routeOf(report, "run", "POST", "").errors[0]).toContain(
      "the stream breaks AG-UI's event order",
    );
    expect(routeOf(report, "threads", "GET", "{thread}/").url).toContain("/agent/threads/t-");
  });

  it("reads a CRLF stream, and a run answering an error status fails", async () => {
    const crlf = stream([STARTED, FINISHED]);
    replay.set("run POST ", { ...crlf, body: String(crlf.body).replace(/\n/g, "\r\n") });
    expect(surface(await probe(config()), "run").state).toBe("pass");
    replay.set("run POST ", { status: 500, body: { error: "boom" } });
    expect(routeOf(await probe(config()), "run", "POST", "").reason).toBe("answered 500");
  });

  it("leaves a surface given an empty URL unconfigured", async () => {
    const report = await probe(config({ urls: { ...replay.urls, "data-tools-url": "" } }));
    expect(surface(report, "tools").state).toBe("unconfigured");
  });

  it("fails a run whose endpoint does not answer, with the reason, and goes on", async () => {
    const report = await probe(config({ urls: { ...replay.urls, endpoint: await closedUrl() } }));
    expect(routeOf(report, "run", "POST", "")).toMatchObject({
      state: "fail",
      reason: "fetch failed",
    });
    expect(surface(report, "tools").state).toBe("pass");
    expect(report.ok).toBe(false);
    expect(report.level).toBeNull();
  });

  it("fails a route whose request throws, with the reason, and the capabilities read too", async () => {
    const failing = (thrown: unknown): typeof fetch =>
      (async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input).includes("/tools/") || String(input).includes("/capabilities/")) {
          throw thrown;
        }
        return fetch(input, init);
      }) as typeof fetch;
    let report = await probe(config({ fetch: failing(new Error("refused")) }));
    expect(routeOf(report, "tools", "GET", "").reason).toBe("refused");
    expect(routeOf(report, "capabilities", "GET", "").reason).toBe("refused");
    report = await probe(config({ fetch: failing("refused as text") }));
    expect(routeOf(report, "tools", "GET", "").reason).toBe("refused as text");
  });

  it("runs a surface's own probe from the registry, which may send its own request", async () => {
    const seen: string[] = [];
    const report = await probe(config(), {
      tools: async (ctx) => {
        const route = ctx.surface.routes[0] as Route;
        const answer = await ctx.send(route, { json: { a: null, b: ["{skill}", 1] } });
        seen.push(ctx.name, ctx.gate, String(ctx.writes), String(answer.status));
        const unfilled: Route = { ...route, path: "{nope}/" };
        await expect(ctx.send(unfilled)).rejects.toThrow("no value for {nope}");
        return [await ctx.check(route, answer)];
      },
    });
    expect(seen).toEqual(["tools", replay.urls["data-tools-url"], "false", "200"]);
    expect(surface(report, "tools").state).toBe("pass");
  });

  it("passes go-services' directory and inbox", async () => {
    const go = await startReplay(goServicesRecordings());
    try {
      const report = await probe({ urls: go.urls });
      expect(surface(report, "agents").state).toBe("pass");
      expect(surface(report, "inbox").state).toBe("pass");
      expect(surface(report, "run").state).toBe("unconfigured");
      expect(report.level).toBeNull();
    } finally {
      await go.close();
    }
  });
});

describe("resume and fork under writes", () => {
  const RESUME = "runs POST ../resume/{run}/";
  const FORK = "runs POST ../fork/{run}/";

  function sent(prefix: string) {
    const found = replay.requests.find((request) => request.path.startsWith(prefix));
    if (found === undefined) {
      throw new Error(`nothing sent to ${prefix}`);
    }
    return found;
  }

  it("sends each a RunAgentInput, a resume on the run's thread and a fork on one of its own", async () => {
    replay.set(RESUME, recordedRun("ordinary"));
    replay.set(FORK, recordedRun("ordinary"));
    await probe(config({ writes: true }));
    const bodies = [`/agent/resume/${replay.run()}/`, `/agent/fork/${replay.run()}/`].map(
      (path) => {
        const request = sent(path);
        expect(request.headers["content-type"], path).toBe("application/json");
        expect(request.headers["accept"], path).toBe("text/event-stream");
        const body = JSON.parse(request.body) as Record<string, unknown>;
        expect(RunAgentInputSchema.parse(body), path).toEqual(body);
        const fork = path.includes("/fork/");
        expect(body["threadId"] === replay.thread(), path).toBe(!fork);
        expect(body, path).toMatchObject({
          messages: [{ role: "user" }],
          tools: [],
          context: [],
          state: {},
          forwardedProps: {},
        });
        return body as { runId: string; messages: { id: string }[] };
      },
    );
    const ids = bodies.flatMap((body) => [body.runId, body.messages[0]?.id]);
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain(replay.run());
  });

  it("deletes the run's thread only after resuming and forking it", async () => {
    await probe(config({ writes: true }));
    const at = (method: string, prefix: string) =>
      replay.requests.findIndex(
        (request) => request.method === method && request.path.startsWith(prefix),
      );
    const deleted = at("DELETE", `/agent/threads/${replay.thread()}/`);
    expect(deleted).toBeGreaterThan(at("POST", "/agent/resume/"));
    expect(deleted).toBeGreaterThan(at("POST", "/agent/fork/"));
    expect(at("POST", "/agent/fork/")).toBeGreaterThan(-1);
  });

  it("keeps the run's own ids when a resume's stream starts another run", async () => {
    replay.set(RESUME, recordedRun("usage"));
    replay.set(FORK, recordedRun("ordinary"));
    const report = await probe(config({ writes: true }));
    expect(routeOf(report, "runs", "POST", "../fork/{run}/")).toMatchObject({
      state: "pass",
      url: `${replay.url}/agent/fork/${replay.run()}/`,
    });
  });
});

describe("formatReport", () => {
  it("lists each surface and route, the level, warnings and errors", async () => {
    replay.set("threads GET ", { status: 200, body: { threads: [{}] } });
    replay.set("capabilities GET ", {
      status: 200,
      body: { contractVersion: 1, surfaces: ["threads"] },
    });
    const text = formatReport(await probe(config()), 3);
    expect(text).toContain("agui-conformance, contract version 1");
    expect(text).toContain("  threads (level 1)  fail");
    expect(text).toContain(`    GET ${replay.urls["data-threads-url"]} 200  fail`);
    expect(text).toContain("      against threads.schema.json#/$defs/row");
    expect(text).toContain("      /threads/0 must have required property 'thread_id'");
    expect(text).toContain("    PATCH {thread}/  skipped\n      a write: run with --writes");
    expect(text).toContain("level reached: 0\nlevel required: 3, not met");
    expect(text).toContain("error: the capabilities document declares threads, which fails");
    expect(text).toMatch(/does not conform\n$/);
  });

  it("says none, met, warnings, and conforms", async () => {
    const report = await probe(config({ run: false }));
    expect(formatReport(report, 0)).toContain("level reached: none\nlevel required: 0, not met");
    const passing = await probe(config());
    replay.set("routines GET ", { status: 200, body: { routines: [], grantable: [] } });
    const warned = formatReport(await probe(config()), 1);
    expect(warned).toContain("level required: 1, met");
    expect(warned).toContain('      warning: listed zero rows at "/routines": nothing was checked');
    expect(warned).toContain("warning: threads is configured");
    expect(formatReport(passing)).toMatch(/level reached: 2\n[\s\S]*conforms\n$/);
    expect(formatReport(passing)).not.toContain("level required");
  });
});

describe("agui-conformance", () => {
  let dir = "";
  const out: string[] = [];
  const err: string[] = [];
  const io = { stdout: (text: string) => out.push(text), stderr: (text: string) => err.push(text) };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "agui-conformance-"));
    out.length = 0;
    err.length = 0;
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function file(name: string, body: unknown): string {
    const path = join(dir, name);
    writeFileSync(path, typeof body === "string" ? body : JSON.stringify(body));
    return path;
  }

  function flags(): string[] {
    return Object.entries(replay.urls).flatMap(([gate, url]) => [`--${gate}`, url]);
  }

  function params(): string[] {
    return Object.entries(replay.params).flatMap(([name, value]) => [
      "--param",
      `${name}=${value}`,
    ]);
  }

  it("probes the URLs given as flags and exits 0 when the server conforms", async () => {
    expect(await main([...flags(), ...params(), "--level", "2"], io)).toBe(0);
    expect(out.join("")).toContain("level required: 2, met");
  });

  it("exits 1 below the level required, and on any failure", async () => {
    expect(await main([...flags(), ...params(), "--level", "3"], io)).toBe(1);
    expect(await main([...flags(), "--writes"], io)).toBe(1);
  });

  it("passes runs under --writes when resume and fork answer as the recorded runs do", async () => {
    replay.set("runs POST ../resume/{run}/", recordedRun("deferred"));
    replay.set(
      "runs POST ../fork/{run}/",
      byThread(
        () => replay.thread(),
        { status: 409, body: { error: "held" } },
        recordedRun("usage"),
      ),
    );
    await main([...flags(), ...params(), "--writes", "--json"], io);
    const report = JSON.parse(out.join("")) as ProbeReport;
    const runs = report.surfaces.find((each) => each.name === "runs");
    expect(runs?.routes.map((route) => [route.path, route.state])).toEqual([
      ["", "pass"],
      ["../resume/{run}/", "pass"],
      ["../fork/{run}/", "pass"],
      ["../fork/{run}/ (held thread)", "pass"],
    ]);
    expect(runs?.state).toBe("pass");
    expect(report.level).toBe(3);
  });

  it("prints the warning, and still exits 0, for a server that forks into a held thread", async () => {
    replay.set("runs POST ../resume/{run}/", recordedRun("deferred"));
    replay.set("runs POST ../fork/{run}/", recordedRun("usage"));
    const warning =
      "the server forked into a thread it already holds, which the contract answers with 409";
    const gates = ["endpoint", "data-runs-url", "data-threads-url"];
    const own = gates.flatMap((gate) => [`--${gate}`, replay.urls[gate] ?? ""]);
    expect(await main([...own, ...params(), "--writes"], io)).toBe(0);
    expect(out.join("")).toContain(
      `    POST ${replay.url}/agent/fork/${replay.run()}/ (held thread) 200  skipped\n      answered 200, not 409\n      warning: ${warning}`,
    );
    out.length = 0;
    await main([...own, ...params(), "--writes", "--json"], io);
    const report = JSON.parse(out.join("")) as ProbeReport;
    const held = report.surfaces
      .find((each) => each.name === "runs")
      ?.routes.find((route) => route.path.endsWith("(held thread)"));
    expect(held?.warnings).toEqual([warning]);
    expect(report.ok).toBe(true);
  });

  it("takes a config of the element's attributes, the flags winning, and prints JSON", async () => {
    const config = file("config.json", { ...replay.urls, endpoint: "http://127.0.0.1:1/" });
    const code = await main(
      ["--endpoint", replay.urls["endpoint"] ?? "", "--config", config, "--no-run", "--json"],
      io,
    );
    const report = JSON.parse(out.join("")) as ProbeReport;
    expect(code).toBe(0);
    expect(report.surfaces.find((each) => each.name === "run")?.state).toBe("untested");
    expect(report.surfaces.find((each) => each.name === "answers")?.routes[0]?.reason).toBe(
      "no value for {answer}, {subject}",
    );
  });

  it("hands headers, params, run and writes to the probe", async () => {
    const seen: ProbeConfig[] = [];
    const report: ProbeReport = {
      contractVersion: 1,
      level: 0,
      ok: true,
      surfaces: [],
      warnings: [],
      errors: [],
    };
    const fake = async (config: ProbeConfig) => {
      seen.push(config);
      return report;
    };
    const code = await main(
      [
        "--endpoint",
        "http://x/",
        "--header",
        "Cookie: csrftoken=t",
        "--param",
        "skill=a=b",
        "--writes",
      ],
      { ...io, probe: fake },
    );
    expect(code).toBe(0);
    expect(seen).toEqual([
      {
        urls: { endpoint: "http://x/" },
        headers: { Cookie: "csrftoken=t" },
        params: { skill: "a=b" },
        run: true,
        writes: true,
      },
    ]);
  });

  it("prints a report for an endpoint that does not answer, and exits 1", async () => {
    expect(await main(["--endpoint", await closedUrl(), "--json"], io)).toBe(1);
    const report = JSON.parse(out.join("")) as ProbeReport;
    expect(report.surfaces.find((each) => each.name === "run")?.routes).toMatchObject([
      { state: "fail", reason: "fetch failed" },
    ]);
  });

  it("prints its usage, naming every gate", async () => {
    expect(await main(["--help"], io)).toBe(0);
    expect(out.join("")).toContain("  --data-threads-url\n");
    expect(await main(["-h"], io)).toBe(0);
  });

  it.each([
    [[], "no URL given"],
    [["--endpoint"], "--endpoint needs a value"],
    [["--level", "-1"], "--level takes a whole number from 0"],
    [["--level", "x"], "--level takes a whole number from 0"],
    [["--header", "nocolon"], '--header takes "name:value", not "nocolon"'],
    [["--param", "=x"], '--param takes "name=value", not "=x"'],
    [["--bogus"], "unknown option --bogus"],
    [["data-tools-url"], "unknown option data-tools-url"],
  ])("refuses %j with a usage error", async (argv, message) => {
    expect(await main(argv, io)).toBe(2);
    expect(err.join("")).toContain(`agui-conformance: ${message}`);
  });

  it.each([
    ["[]", "--config takes a JSON object"],
    ["null", "--config takes a JSON object"],
    ['"x"', "--config takes a JSON object"],
    [
      '{"data-nope-url": "http://x/"}',
      '--config: "data-nope-url" is not a gate attribute with a URL',
    ],
    ['{"endpoint": 1}', '--config: "endpoint" is not a gate attribute with a URL'],
    ["{nope", "JSON"],
  ])("refuses a config of %s", async (body, message) => {
    expect(await main(["--config", file("bad.json", body)], io)).toBe(2);
    expect(err.join("")).toContain(message);
  });
});
