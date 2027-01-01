import { isDeepStrictEqual } from "node:util";
import type { Answer, Probe, ProbeContext, Route, RouteRequest, RouteResult } from "../types.js";

type Body = Readonly<Record<string, unknown>>;

/** What is wrong with an answer its schema took, or `null`. */
type Judge = (body: Body) => string | null;

const TEXTS = ["name", "description", "instructions"] as const;

/** One character more than the contract lets a name have. */
const LONG_NAME = "a".repeat(121);

function json(route: Route): Body {
  return (route.request as RouteRequest).json as Body;
}

/** The refusal under `label`, so that it is told from the route's own result. */
function labelled(result: RouteResult, label: string): RouteResult {
  return { ...result, path: `${result.path} (${label})` };
}

/** Two rows that share an `id` or a `handle`, which the schema cannot state. */
function repeats(body: unknown): string[] {
  const rows = (body as { agents: readonly Body[] }).agents;
  return ["id", "handle"].flatMap((key) =>
    rows.flatMap((row, index) => {
      const first = rows.findIndex((other) => other[key] === row[key]);
      return first < index
        ? [`/agents/${index}/${key} repeats /agents/${first}/${key}, ${JSON.stringify(row[key])}`]
        : [];
    }),
  );
}

/** The first of `judges` to find something wrong. */
function all(...judges: readonly Judge[]): Judge {
  return (body) => judges.reduce<string | null>((found, judge) => found ?? judge(body), null);
}

/** An answer held to the route's schema and then to `judge`. */
async function held(
  ctx: ProbeContext,
  route: Route,
  answer: Answer,
  judge: Judge,
): Promise<RouteResult> {
  const checked = await ctx.check(route, answer);
  const reason = checked.state === "pass" ? judge(answer.body as Body) : null;
  return reason === null ? checked : { ...checked, state: "fail", reason };
}

/** `route` sent as one its server must serve. */
function judged(ctx: ProbeContext, route: Route, judge: Judge): Promise<RouteResult> {
  return ctx.route({ ...route, optional: false }, (sent, answer) => held(ctx, sent, answer, judge));
}

/** As `judged`, or the `409` of nobody to answer for the agent: nothing was made or changed. */
function sponsored(ctx: ProbeContext, route: Route, judge: Judge): Promise<RouteResult> {
  return ctx.route({ ...route, optional: false }, (sent, answer) =>
    answer.status === 409
      ? ctx.check({ ...sent, def: "needsSponsor", status: [409], capture: {} }, answer)
      : held(ctx, sent, answer, judge),
  );
}

/** A request the contract refuses with `status`, and with `field` when it names the key at fault. */
async function refused(
  ctx: ProbeContext,
  route: Route,
  label: string,
  status: number,
  request: RouteRequest,
  field?: string,
): Promise<RouteResult> {
  const sent = { ...route, def: "error", status: [status], request };
  const named: Judge = (body) =>
    field === undefined || body["field"] === field
      ? null
      : `named the field ${JSON.stringify(body["field"])}, not "${field}"`;
  return labelled(await judged(ctx, sent, named), label);
}

/** The first text an answer does not hold as it was sent, as a reason. */
function textsKept(sent: Body, otherwise = "answered is not the one sent"): Judge {
  return (body) => {
    const key = TEXTS.find((each) => body[each] !== sent[each]);
    return key === undefined ? null : `the ${key} ${otherwise}`;
  };
}

/** The keys no write changes. */
function sameAgent(made: Body): Judge {
  return (body) => {
    const key = ["id", "handle"].find((each) => body[each] !== made[each]);
    return key === undefined
      ? null
      : `the ${key} changed from ${JSON.stringify(made[key])} to ${JSON.stringify(body[key])}`;
  };
}

/** An amount as a number, so that `"0.5"` is `"0.5000"`, and `null` only `null`. */
function amount(value: unknown): unknown {
  return typeof value === "string" ? Number(value) : value;
}

/** A row's tools and amounts, so that two wordings of the same amounts compare equal. */
function allowance(row: Body) {
  const limits = row["limits"] as Body | undefined;
  return {
    ownTools: row["ownTools"],
    limits: limits && [amount(limits["runUsd"]), amount(limits["dayUsd"])],
  };
}

/** The tools and the amounts as `want` has them, a key left out of both being the same. */
function allows(want: Body, otherwise: string): Judge {
  return (body) => {
    const [wanted, got] = [allowance(want), allowance(body)];
    const key = (["ownTools", "limits"] as const).find(
      (each) => !isDeepStrictEqual(got[each], wanted[each]),
    );
    return key === undefined ? null : `${otherwise} ${key}`;
  };
}

/** A create where the list offers none: refused, or a route the server leaves out. */
async function notOffered(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  const result = await ctx.route(route, async (sent, answer) => {
    if (answer.status === 403) {
      return ctx.check({ ...sent, def: "error", status: [403] }, answer);
    }
    const checked = await ctx.check(sent, answer);
    const reason = `answered ${answer.status}, though the list does not say canCreate`;
    return checked.state === "absent" ? checked : { ...checked, state: "fail", reason };
  });
  return labelled(result, "not offered");
}

/** What the contract fixes about a new agent: its maker may write it, and it does nothing unasked. */
function newAgent(sent: Body): Judge {
  return (body) => {
    if (body["canWrite"] !== true) {
      return "its maker may not write it: canWrite is not true";
    }
    const own = body["ownTools"] as readonly string[] | undefined;
    return own?.length
      ? "a new agent may use tools unasked: ownTools is not empty"
      : textsKept(sent)(body);
  };
}

/** Turning off: whatever it was, it is not on. */
const isOff: Judge = (body) =>
  body["state"] === "on" ? "turned off, and answered the state on" : null;

const isOn: Judge = (body) =>
  body["state"] === "on" ? null : `turned on, and answered the state ${body["state"]}`;

/** What the contract refuses, each about the agent the kit created or an id no agent has. */
async function refusals(ctx: ProbeContext, put: Route, patch: Route): Promise<RouteResult[]> {
  const limits = { runUsd: null, dayUsd: null, ownTools: [] };
  const off = { enabled: false };
  const long = { json: { ...json(put), name: LONG_NAME } };
  const text = { headers: { "Content-Type": "text/plain" } };
  return [
    await refused(ctx, put, "a name too long", 400, long, "name"),
    await refused(ctx, patch, "enabled and limits", 400, { json: { ...off, limits } }),
    await refused(ctx, patch, "neither enabled nor limits", 400, { json: {} }),
    await refused(ctx, patch, "not JSON", 415, text),
    await refused(ctx, { ...patch, path: "{uuid}/" }, "an unknown id", 404, { json: off }),
  ];
}

/** An edit made while the agent is off, which changes the three texts and nothing else. */
function replaced(ctx: ProbeContext, put: Route, before: Body, same: Judge): Promise<RouteResult> {
  const state: Judge = (body) =>
    body["state"] === before["state"]
      ? null
      : `a replace changed the state from ${before["state"]} to ${body["state"]}`;
  const allowed = allows(before, "a replace changed");
  return judged(ctx, put, all(same, state, allowed, textsKept(json(put))));
}

/** The limits the agent has, sent back, or the refusal of a caller who may not set them. */
function limited(ctx: ProbeContext, route: Route, row: Body, same: Judge): Promise<RouteResult> {
  if (row["canSetLimits"] !== true) {
    return refused(ctx, route, "not offered", 403, { json: json(route) });
  }
  const limits = { ...(row["limits"] as Body), ownTools: [] };
  const answered = allows({ limits, ownTools: [] }, "the limits write answered other");
  return judged(ctx, { ...route, request: { json: { limits } } }, all(same, answered));
}

type Routes = readonly [Route, Route, Route, Route, Route, Route];

/** The agent the kit `made`, turned off at once and at the end; only that after a failed create. */
async function walk(ctx: ProbeContext, routes: Routes, made: Body | null): Promise<RouteResult[]> {
  const [, , off, put, limits, on] = routes;
  if (made === null) {
    return [await judged(ctx, off, isOff)];
  }
  const same = sameAgent(made);
  let row: Body = {};
  const first = await judged(ctx, off, (body) => {
    row = body;
    return all(isOff, same)(body);
  });
  if (first.state === "fail") {
    return [first];
  }
  const edit = await replaced(ctx, put, row, same);
  // A refused write changes nothing, so the last turn-off still holds what the replace set.
  const texts =
    edit.state === "pass" ? [textsKept(json(put), "is not the one the last replace set")] : [];
  return [
    first,
    edit,
    await limited(ctx, limits, row, same),
    await sponsored(ctx, on, all(isOn, same)),
    ...(await refusals(ctx, put, off)),
    // Last, so that whatever the requests above did, the agent the kit leaves behind is off.
    labelled(await judged(ctx, off, all(isOff, same, ...texts)), "at the end"),
  ];
}

/**
 * The named agents surface: the list, then under `--writes` one agent of the kit's own, created,
 * edited and left turned off, and the requests the contract refuses.
 */
export const namedAgentsProbe: Probe = async (ctx) => {
  const routes = ctx.surface.routes as Routes;
  const [list, create] = routes;
  let offered = false;
  let ids: readonly unknown[] = [];
  const listed = await ctx.route(list, async (sent, answer) => {
    const checked = await ctx.check(sent, answer);
    if (checked.state === "fail") {
      return checked;
    }
    const body = answer.body as { canCreate?: boolean; agents: readonly Body[] };
    offered = body.canCreate === true;
    ids = body.agents.map((row) => row["id"]);
    const errors = repeats(answer.body);
    return errors.length === 0 ? checked : { ...checked, state: "fail", errors };
  });
  if (!ctx.writes) {
    return [listed, ...(await Promise.all(routes.slice(1).map((route) => ctx.route(route))))];
  }
  if (listed.state === "fail") {
    return [listed];
  }
  // Writes touch only the agent this run creates, never one the config's `params` name.
  ctx.vars.delete("agent");
  let made: Body | null = null;
  const created = offered
    ? await sponsored(ctx, create, (body) => {
        made = body;
        return newAgent(json(create))(body);
      })
    : await notOffered(ctx, create);
  const id = ctx.vars.get("agent");
  if (id !== undefined && ids.includes(id)) {
    // Somebody else's agent, as far as the kit can tell: nothing more is sent.
    const reason = `answered the id ${JSON.stringify(id)}, which the list already held`;
    return [listed, { ...created, state: "fail", reason }];
  }
  const passed = created.state === "pass" ? made : null;
  const walked = id === undefined ? [] : await walk(ctx, routes, passed);
  return [listed, created, ...walked];
};
