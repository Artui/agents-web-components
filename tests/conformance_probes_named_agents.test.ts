// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { main } from "../src/conformance/cli.js";
import { probe } from "../src/conformance/run_probe.js";
import type { ProbeReport } from "../src/conformance/types.js";
import {
  djangoAgUiRecordings,
  type ReceivedRequest,
  type Recorded,
  type Replay,
  type Responder,
  startReplay,
} from "./conformance/replay_server.js";

let replay: Replay | undefined;

afterEach(async () => {
  await replay?.close();
  replay = undefined;
});

type Row = Record<string, unknown>;
type Change = (answer: Recorded, sent: Row) => Recorded;

const SEEN: Row = {
  id: "15",
  handle: "triage",
  name: "",
  description: "",
  instructions: "",
  state: "paused",
  pausedReason: "Its own work failed too often in a row.",
};
const TOOLS = [{ name: "list_invoices", destructive: false }];

interface Options {
  /** What the list answers, whatever is stored. */
  readonly list?: unknown;
  readonly canCreate?: boolean;
  /** The keys a new row starts with, over the server's own. */
  readonly start?: Row;
  /** Breaks one answer: each key is a request as `named` names it. */
  readonly broken?: Record<string, Change>;
  /** A request as `named` names it whose texts the server stores, whatever it answers. */
  readonly applied?: string;
}

/** The name a request goes by in `broken`, read off what it asks. */
function named(request: ReceivedRequest, sent: Row): string {
  if (request.headers["content-type"] === "text/plain") {
    return "not JSON";
  }
  if (!request.path.endsWith("/1/") && request.method !== "POST") {
    return "unknown id";
  }
  if (request.method !== "PATCH") {
    return String(sent["name"]).length > 120 ? "long name" : request.method;
  }
  if ("enabled" in sent === "limits" in sent) {
    return "enabled" in sent ? "both" : "neither";
  }
  return "limits" in sent ? "limits" : sent["enabled"] === true ? "on" : "off";
}

const refusal = (status: number, body: object): Recorded => ({
  status,
  body: { error: "Refused.", ...body },
});

/** A named agents server as the page describes it, holding one row of the kit's. */
function serve(options: Options = {}): Map<string, Responder> {
  const { canCreate = true, start = {}, broken = {}, applied } = options;
  let row: Row = {};
  const list = { agents: [SEEN], canCreate, ...(canCreate ? { grantable: TOOLS } : {}) };
  const answer = (name: string, sent: Row): Recorded => {
    switch (name) {
      case "POST":
        if (!canCreate) {
          return refusal(403, {});
        }
        row = {
          ...{ id: "1", handle: "agui-conformance-7f3a", state: "on", pausedReason: "" },
          ...{ ownTools: [], canWrite: true, canSetLimits: true, acme_team: 7 },
          ...{ limits: { runUsd: null, dayUsd: "5.0000" } },
          ...sent,
          ...start,
        };
        return { status: 201, body: row };
      case "PUT":
        row = { ...row, ...sent };
        return { status: 200, body: row };
      case "limits": {
        if (row["canSetLimits"] !== true) {
          return refusal(403, {});
        }
        const { ownTools, ...limits } = sent["limits"] as Row;
        row = { ...row, ownTools, limits };
        return { status: 200, body: row };
      }
      case "on":
      case "off":
        row = { ...row, state: name };
        return { status: 200, body: row };
      case "long name":
        return refusal(400, { field: "name" });
      case "not JSON":
        return refusal(415, {});
      case "unknown id":
        return refusal(404, {});
      default:
        return refusal(400, {});
    }
  };
  const write: Responder = (request) => {
    const sent = JSON.parse(request.body || "{}") as Row;
    const name = named(request, sent);
    const good = answer(name, sent);
    row = name === applied ? { ...row, ...sent } : row;
    return broken[name]?.(good, sent) ?? good;
  };
  return new Map<string, Responder>([
    ["named-agents GET ", () => ({ status: 200, body: options.list ?? list })],
    ["named-agents POST ", write],
    ["named-agents PUT {agent}/", write],
    ["named-agents PATCH {agent}/", write],
  ]);
}

async function run(
  served: Map<string, Recorded | Responder>,
  writes = true,
  params: Record<string, string> = {},
): Promise<ProbeReport> {
  replay = await startReplay(served);
  return probe({ urls: replay.urls, params, writes });
}

function surface(report: ProbeReport) {
  const found = report.surfaces.find((each) => each.name === "named-agents");
  return found as NonNullable<typeof found>;
}

const states = (report: ProbeReport) =>
  surface(report).routes.map((route) => `${route.method} ${route.path} ${route.state}`);

const failures = (report: ProbeReport) =>
  surface(report)
    .routes.filter((route) => route.state === "fail")
    .map((route) => `${route.method} ${route.path}: ${route.reason ?? route.errors.join("; ")}`);

const sent = (method: string) =>
  (replay as Replay).requests
    .filter((request) => request.method === method)
    .map((request) => JSON.parse(request.body || "null") as unknown);

describe("the named agents surface under the probe", () => {
  it("is listed at level null, gated by its own URL, and the command takes that URL", async () => {
    replay = await startReplay(new Map());
    const report = await probe({ urls: replay.urls });
    expect(surface(report)).toMatchObject({ level: null, state: "unconfigured", routes: [] });
    const out: string[] = [];
    await main(["--help"], { stdout: (text) => out.push(text), stderr: () => undefined });
    expect(out.join("")).toContain("  --data-named-agents-url\n");
  });

  it("only reads the list without writes", async () => {
    const report = await run(serve(), false);
    expect(states(report)).toEqual([
      "GET  pass",
      "POST  skipped",
      "PATCH {agent}/ skipped",
      "PUT {agent}/ skipped",
      "PATCH {agent}/ skipped",
      "PATCH {agent}/ skipped",
    ]);
    expect(replay?.requests.map((request) => request.method)).toEqual(["GET"]);
    expect(surface(report).state).toBe("pass");
  });

  it("passes a server that follows the page, and leaves its agent off", async () => {
    const report = await run(serve());
    expect(states(report)).toEqual([
      "GET  pass",
      "POST  pass",
      "PATCH {agent}/ pass",
      "PUT {agent}/ pass",
      "PATCH {agent}/ pass",
      "PATCH {agent}/ pass",
      "PUT {agent}/ (a name too long) pass",
      "PATCH {agent}/ (enabled and limits) pass",
      "PATCH {agent}/ (neither enabled nor limits) pass",
      "PATCH {agent}/ (not JSON) pass",
      "PATCH {uuid}/ (an unknown id) pass",
      "PATCH {agent}/ (at the end) pass",
    ]);
    expect(report.ok).toBe(true);
    expect(sent("PATCH").at(-1)).toEqual({ enabled: false });
  });

  it("sends the agent its own limits back, and grants it nothing", async () => {
    await run(serve());
    expect(sent("PATCH")[1]).toEqual({
      limits: { runUsd: null, dayUsd: "5.0000", ownTools: [] },
    });
  });

  it("writes only to the agent it created, not one the params name", async () => {
    await run(serve(), true, { agent: "someone-elses" });
    const paths = (replay as Replay).requests.map((request) => request.path);
    expect(paths.filter((path) => path.includes("someone-elses"))).toEqual([]);
  });

  describe("reads", () => {
    const base = { ...SEEN, state: "on", pausedReason: "" };
    const limits = { runUsd: "0.50", dayUsd: null };
    const may = { ...base, canWrite: true, canSetLimits: true, ownTools: [], limits };
    it.each<[string, unknown, string]>([
      ["holds no agents array", { named: [] }, "'agents'"],
      ["has a row without its handle", { agents: [{ ...base, handle: undefined }] }, "'handle'"],
      ["has a state of its own", { agents: [{ ...base, state: "enabled" }] }, "/agents/0/state"],
      [
        "pauses a row without a reason",
        { agents: [{ ...SEEN, pausedReason: "" }] },
        "/agents/0/pausedReason",
      ],
      [
        "shows limits to a caller who may not write",
        { agents: [{ ...base, canWrite: false, limits }] },
        "/agents/0/canWrite",
      ],
      [
        "lets limits be set and leaves them out",
        { agents: [{ ...may, limits: undefined }], grantable: TOOLS },
        "'limits'",
      ],
      ["lets limits be set and names no tools", { agents: [base, may] }, "'grantable'"],
      [
        "sends an amount as a number",
        { agents: [{ ...may, limits: { runUsd: 0.5, dayUsd: null } }], grantable: TOOLS },
        "/agents/0/limits/runUsd",
      ],
      [
        "names one id twice",
        { agents: [base, { ...base, handle: "other" }] },
        '/agents/1/id repeats /agents/0/id, "15"',
      ],
      [
        "names one handle twice",
        { agents: [base, { ...base, id: "16" }] },
        '/agents/1/handle repeats /agents/0/handle, "triage"',
      ],
    ])("fails a list that %s, and writes nothing", async (_, list, why) => {
      const report = await run(serve({ list }));
      expect(failures(report)).toHaveLength(1);
      expect(failures(report)[0]).toContain(why);
      expect(states(report)).toEqual(["GET  fail"]);
      expect(replay?.requests).toHaveLength(1);
    });

    it("fails a list that is refused", async () => {
      const served = new Map<string, Recorded | Responder>(serve());
      served.set("named-agents GET ", { status: 401, body: { error: "authentication required" } });
      expect(failures(await run(served))).toEqual(["GET : answered 401"]);
    });

    it("warns of a list with no row, which checked none", async () => {
      const report = await run(serve({ list: { agents: [] } }), false);
      expect(surface(report).routes[0]?.warnings.join()).toContain("listed zero rows");
    });
  });

  describe("where the list does not offer a create", () => {
    it("passes a server that refuses one", async () => {
      const report = await run(serve({ canCreate: false }));
      expect(states(report)).toEqual(["GET  pass", "POST  (not offered) pass"]);
    });

    it("reads the route as absent on a server that only lists", async () => {
      const served = new Map([...serve({ canCreate: false })].slice(0, 1));
      const report = await run(served);
      expect(states(report)).toEqual(["GET  pass", "POST  (not offered) absent"]);
      expect(report.ok).toBe(true);
    });

    it("fails a refusal without its error", async () => {
      const broken = { POST: () => ({ status: 403, body: {} }) };
      expect(failures(await run(serve({ canCreate: false, broken })))[0]).toContain("'error'");
    });

    it("fails a server that creates one all the same, and turns that agent off", async () => {
      const report = await run(serve({ list: { agents: [SEEN] } }));
      expect(failures(report)).toEqual([
        "POST  (not offered): answered 201, though the list does not say canCreate",
      ]);
      expect(sent("PATCH")).toEqual([{ enabled: false }]);
    });
  });

  const body =
    (change: Row): Change =>
    (answer) => ({ ...answer, body: { ...(answer.body as Row), ...change } });
  const status =
    (code: number, text: object = { error: "No." }): Change =>
    () => ({ status: code, body: text });
  const writesAfterCreate = () => [...sent("PATCH"), ...sent("PUT")];

  describe("writes", () => {
    it.each<[string, Options, string]>([
      ["404s a create it offers", { broken: { POST: status(404) } }, "POST : answered 404"],
      [
        "answers a create with an invented name",
        { broken: { POST: body({ name: "Agent 1" }) } },
        "POST : the name answered is not the one sent",
      ],
      [
        "creates an agent its maker may not write",
        { start: { canWrite: false, canSetLimits: false, limits: undefined } },
        "POST : its maker may not write it: canWrite is not true",
      ],
      [
        "creates an agent with tools of its own",
        { start: { ownTools: ["list_invoices"] } },
        "POST : a new agent may use tools unasked: ownTools is not empty",
      ],
      [
        "leaves an agent on that was turned off",
        { broken: { off: body({ state: "on" }) } },
        "PATCH {agent}/: turned off, and answered the state on",
      ],
      [
        "turns an agent on with an edit",
        { broken: { PUT: body({ state: "on" }) } },
        "PUT {agent}/: a replace changed the state from off to on",
      ],
      [
        "drops the instructions of an edit",
        { broken: { PUT: body({ instructions: "agui-conformance" }) } },
        "PUT {agent}/: the instructions answered is not the one sent",
      ],
      [
        "never stores the instructions of an edit",
        { broken: { PUT: body({ instructions: "old" }), off: body({ instructions: "old" }) } },
        "PUT {agent}/: the instructions answered is not the one sent",
      ],
      [
        "has no route for an edit it offers",
        { broken: { PUT: status(405) } },
        "PUT {agent}/: answered 405",
      ],
      [
        "refuses limits it offers",
        { broken: { limits: status(403) } },
        "PATCH {agent}/: answered 403",
      ],
      [
        "takes limits from a caller who may not set them",
        {
          start: { canSetLimits: false, limits: undefined },
          broken: { limits: (_answer, _sent) => ({ status: 200, body: SEEN }) },
        },
        "PATCH {agent}/ (not offered): answered 200",
      ],
      [
        "leaves an agent off that was turned on",
        { broken: { on: body({ state: "off" }) } },
        "PATCH {agent}/: turned on, and answered the state off",
      ],
      [
        "has no route for turning an agent on",
        { broken: { on: status(404) } },
        "PATCH {agent}/: answered 404",
      ],
      [
        "changes the id with a turn-off",
        { broken: { off: body({ id: "2" }) } },
        'PATCH {agent}/: the id changed from "1" to "2"',
      ],
      [
        "changes the handle with an edit",
        { broken: { PUT: body({ handle: "renamed" }) } },
        'PUT {agent}/: the handle changed from "agui-conformance-7f3a" to "renamed"',
      ],
      [
        "changes the id with a limits write",
        { broken: { limits: body({ id: "2" }) } },
        'PATCH {agent}/: the id changed from "1" to "2"',
      ],
      [
        "changes the handle by turning an agent on",
        { broken: { on: body({ handle: "renamed" }) } },
        'PATCH {agent}/: the handle changed from "agui-conformance-7f3a" to "renamed"',
      ],
      [
        "grants a tool with an edit",
        { broken: { PUT: body({ ownTools: ["list_invoices"] }) } },
        "PUT {agent}/: a replace changed ownTools",
      ],
      [
        "changes an amount with an edit",
        { broken: { PUT: body({ limits: { runUsd: null, dayUsd: "6" } }) } },
        "PUT {agent}/: a replace changed limits",
      ],
      [
        "answers a limits write with another amount",
        { broken: { limits: body({ limits: { runUsd: null, dayUsd: "6" } }) } },
        "PATCH {agent}/: the limits write answered other limits",
      ],
      [
        "answers a limits write with nothing to spend for no limit",
        { broken: { limits: body({ limits: { runUsd: "0", dayUsd: "5.0000" } }) } },
        "PATCH {agent}/: the limits write answered other limits",
      ],
      [
        "answers a limits write with a tool that was not sent",
        { broken: { limits: body({ ownTools: ["list_invoices"] }) } },
        "PATCH {agent}/: the limits write answered other ownTools",
      ],
      [
        "stores the texts of a write it refuses",
        { applied: "long name" },
        "PATCH {agent}/ (at the end): the name is not the one the last replace set",
      ],
      [
        "refuses to turn one on without saying why",
        { broken: { on: status(409, { error: "Nobody answers for it." }) } },
        "'code'",
      ],
      [
        "answers a missing sponsor as a broken body",
        { broken: { on: status(400, { error: "No sponsor.", code: "needs_sponsor" }) } },
        "PATCH {agent}/: answered 400",
      ],
    ])("fails a server that %s", async (_, options, why) => {
      const found = failures(await run(serve(options)));
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(why);
      const last = sent("PATCH").at(-1) as Row | undefined;
      expect(last?.["enabled"] ?? false).toBe(false);
    });

    it.each<[string, Row, string]>([
      ["changes the id", { id: "2" }, 'the id changed from "1" to "2"'],
      ["changes the handle", { handle: "renamed" }, "the handle changed from"],
      ["leaves the agent on", { state: "on" }, "turned off, and answered the state on"],
    ])("fails a last turn-off that %s", async (_, change, why) => {
      let turns = 0;
      const off: Change = (answer, sent) => (turns++ === 0 ? answer : body(change)(answer, sent));
      const found = failures(await run(serve({ broken: { off } })));
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(`(at the end): ${why}`);
    });

    it("only turns off the agent of a create that failed", async () => {
      await run(serve({ broken: { POST: body({ name: "Agent 1" }) } }));
      expect(writesAfterCreate()).toEqual([{ enabled: false }]);
    });

    it("passes a server that words the same amounts otherwise", async () => {
      const words = body({ limits: { runUsd: "0.5000", dayUsd: null } });
      const start = { limits: { runUsd: "0.5", dayUsd: null } };
      const report = await run(serve({ start, broken: { PUT: words, limits: words } }));
      expect(failures(report)).toEqual([]);
    });

    it.each<[string, Row]>([
      ["says why", {}],
      ["holds an id beside it", { id: "99" }],
    ])("passes a create that nobody answers for and %s, and sends no more", async (_, extra) => {
      const asks = status(409, { error: "Nobody answers.", code: "needs_sponsor", ...extra });
      const report = await run(serve({ broken: { POST: asks } }));
      expect(states(report)).toEqual(["GET  pass", "POST  pass"]);
      expect(surface(report).routes[1]?.status).toBe(409);
      expect(writesAfterCreate()).toEqual([]);
    });

    it("fails a create answered 409 for another reason", async () => {
      const full = status(409, { error: "Too many agents.", code: "limit" });
      const report = await run(serve({ broken: { POST: full } }));
      expect(failures(report)[0]).toContain("/code");
      expect(writesAfterCreate()).toEqual([]);
    });

    it.each<[string, Options]>([
      ["it offers", { start: { id: "15" } }],
      ["it does not offer", { start: { id: "15" }, list: { agents: [SEEN] } }],
    ])("writes nothing after a create %s that answers a listed id", async (_, options) => {
      const report = await run(serve(options));
      expect(failures(report)).toHaveLength(1);
      expect(failures(report)[0]).toContain('answered the id "15", which the list already held');
      expect(states(report)).toHaveLength(2);
      expect(writesAfterCreate()).toEqual([]);
    });

    it("passes a server that asks who answers for the agent", async () => {
      const asks = status(409, { error: "Nobody answers for it.", code: "needs_sponsor" });
      const report = await run(serve({ broken: { on: asks } }));
      expect(failures(report)).toEqual([]);
      expect(surface(report).routes[5]).toMatchObject({ state: "pass", status: 409 });
    });

    it("passes a server that refuses limits it does not offer", async () => {
      const start = { canSetLimits: false, limits: undefined, ownTools: undefined };
      const report = await run(serve({ start }));
      expect(failures(report)).toEqual([]);
      expect(states(report)[4]).toBe("PATCH {agent}/ (not offered) pass");
    });

    it.each<[string, string, Change, string]>([
      ["a name too long", "long name", status(200, SEEN), "answered 200"],
      [
        "a name too long",
        "long name",
        status(400, { error: "Too long.", field: "title" }),
        'named the field "title", not "name"',
      ],
      ["a name too long", "long name", status(400), 'named the field undefined, not "name"'],
      ["a name too long", "long name", status(400, { field: "name" }), "'error'"],
      ["enabled and limits", "both", status(200, SEEN), "answered 200"],
      ["neither enabled nor limits", "neither", status(200, SEEN), "answered 200"],
      ["not JSON", "not JSON", status(400), "answered 400"],
      ["an unknown id", "unknown id", status(403), "answered 403"],
      ["an unknown id", "unknown id", status(404, { detail: "No." }), "'error'"],
    ])("fails a server that answers %s otherwise", async (label, name, change, why) => {
      const found = failures(await run(serve({ broken: { [name]: change } })));
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(`(${label}): `);
      expect(found[0]).toContain(why);
    });
  });

  it("changes no existing server's level, whether it passes or fails", async () => {
    replay = await startReplay(djangoAgUiRecordings());
    const without = await probe({ urls: replay.urls, params: replay.params });
    await replay.close();
    replay = await startReplay(
      new Map<string, Recorded | Responder>([...djangoAgUiRecordings(), ...serve()]),
    );
    const passing = await probe({ urls: replay.urls, params: replay.params });
    replay.set("named-agents GET ", { status: 200, body: {} });
    const failing = await probe({ urls: replay.urls, params: replay.params });
    expect([surface(passing).state, surface(failing).state]).toEqual(["pass", "fail"]);
    expect([without.level, passing.level, failing.level]).toEqual([2, 2, 2]);
  });
});
