import type { Probe, ProbeContext, Route, RouteRequest, RouteResult } from "../types.js";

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

/** `route` sent as one its server must serve, its answer held to the schema and then to `judge`. */
function judged(ctx: ProbeContext, route: Route, judge: Judge): Promise<RouteResult> {
  return ctx.route({ ...route, optional: false }, async (sent, answer) => {
    const checked = await ctx.check(sent, answer);
    const reason = checked.state === "pass" ? judge(answer.body as Body) : null;
    return reason === null ? checked : { ...checked, state: "fail", reason };
  });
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
function textsKept(sent: Body): Judge {
  return (body) => {
    const key = TEXTS.find((each) => body[each] !== sent[each]);
    return key === undefined ? null : `the ${key} answered is not the one sent`;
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

/** Turning on: the row, now on, or the refusal that asks who answers for the agent. */
function turnedOn(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  return ctx.route({ ...route, optional: false }, async (sent, answer) => {
    if (answer.status === 409) {
      return ctx.check({ ...sent, def: "needsSponsor", status: [409] }, answer);
    }
    const checked = await ctx.check(sent, answer);
    if (checked.state !== "pass") {
      return checked;
    }
    const state = (answer.body as Body)["state"];
    return state === "on"
      ? checked
      : { ...checked, state: "fail", reason: `turned on, and answered the state ${state}` };
  });
}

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

/** An edit made while the agent is off, which must not turn it on. */
function replaced(ctx: ProbeContext, put: Route, before: Body): Promise<RouteResult> {
  return judged(ctx, put, (body) =>
    body["state"] === before["state"]
      ? textsKept(json(put))(body)
      : `a replace changed the state from ${before["state"]} to ${body["state"]}`,
  );
}

/** The limits the agent has, sent back, or the refusal of a caller who may not set them. */
function limited(ctx: ProbeContext, route: Route, row: Body): Promise<RouteResult> {
  if (row["canSetLimits"] !== true) {
    return refused(ctx, route, "not offered", 403, { json: json(route) });
  }
  const limits = { ...(row["limits"] as Body), ownTools: [] };
  return judged(ctx, { ...route, request: { json: { limits } } }, () => null);
}

type Routes = readonly [Route, Route, Route, Route, Route, Route];

/** The agent the kit made, turned off at once and at the end; only that after a `broken` create. */
async function walk(ctx: ProbeContext, routes: Routes, broken: boolean): Promise<RouteResult[]> {
  const [, , off, put, limits, on] = routes;
  let row: Body = {};
  const first = await judged(ctx, off, (body) => {
    row = body;
    return isOff(body);
  });
  if (broken || first.state === "fail") {
    return [first];
  }
  return [
    first,
    await replaced(ctx, put, row),
    await limited(ctx, limits, row),
    await turnedOn(ctx, on),
    ...(await refusals(ctx, put, off)),
    // Last, so that whatever the requests above did, the agent the kit leaves behind is off.
    labelled(await judged(ctx, off, isOff), "at the end"),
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
  const listed = await ctx.route(list, async (sent, answer) => {
    const checked = await ctx.check(sent, answer);
    if (checked.state === "fail") {
      return checked;
    }
    offered = (answer.body as Body)["canCreate"] === true;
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
  const created = offered
    ? await judged(ctx, create, newAgent(json(create)))
    : await notOffered(ctx, create);
  const walked = ctx.vars.has("agent") ? await walk(ctx, routes, created.state === "fail") : [];
  return [listed, created, ...walked];
};
