import { randomUUID } from "node:crypto";
import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

const FORK = "../fork/{run}/";

/** The held-thread check is its own result, told from the fork's by this label on the path. */
const HELD = " (held thread)";

/** Each row on its own first, so a bad one is reported as a row rather than as the index. */
async function index(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  const answer = await ctx.send(route).catch((error: Error) => error);
  if (answer instanceof Error) {
    const { method, path } = route;
    const failed = { surface: ctx.name, method, path, errors: [], warnings: [] };
    return { ...failed, state: "fail", reason: answer.message };
  }
  const rows = (answer.body as { runs?: unknown } | undefined)?.runs;
  for (const [position, row] of (Array.isArray(rows) ? rows : []).entries()) {
    const checked = await ctx.check({ ...route, def: "row" }, { ...answer, body: row });
    if (checked.state === "fail") {
      const at = `/runs/${position}`;
      return {
        ...checked,
        errors: checked.errors.map((each) => at + each.replace(/^\/(?= )/, "")),
      };
    }
  }
  return ctx.check(route, answer);
}

/** The mapped fork, which names the run's own thread, sent to a thread id of its own instead. */
function fresh(route: Route, threadId: string): Route {
  const json = { ...(route.request?.json as Record<string, unknown>), threadId };
  return { ...route, request: { ...route.request, json } };
}

function ok(status: number | undefined): boolean {
  return status !== undefined && Math.floor(status / 100) === 2;
}

/** The fork as the map has it, to the thread the server already holds, which the contract answers with 409. */
async function held(ctx: ProbeContext, route: Route, forked: RouteResult): Promise<RouteResult> {
  const { method } = route;
  const base = { surface: ctx.name, method, path: route.path + HELD, errors: [], warnings: [] };
  if (!ctx.writes) {
    return { ...base, state: "skipped", reason: "a write: run with --writes" };
  }
  if (forked.state !== "pass") {
    return { ...base, state: "skipped", reason: `the fork above read ${forked.state}` };
  }
  try {
    const answer = await ctx.send(route);
    const sent = { ...base, url: answer.url, status: answer.status };
    if (answer.status === 409) {
      return { ...sent, state: "pass" };
    }
    if (!ok(answer.status)) {
      return { ...sent, state: "fail", reason: `answered ${answer.status}, not 409` };
    }
    const warning =
      "the server forked into a thread it already holds, which the contract answers with 409";
    return {
      ...sent,
      state: "skipped",
      reason: `answered ${answer.status}, not 409`,
      warnings: [warning],
    };
  } catch (error) {
    return { ...base, state: "fail", reason: (error as Error).message };
  }
}

/** The fork on a thread id of its own, then on the held one; the fork's id is kept for the threads surface to delete. */
async function fork(ctx: ProbeContext, route: Route): Promise<RouteResult[]> {
  const threadId = randomUUID();
  const forked = await ctx.route(fresh(route, threadId));
  if (ok(forked.status)) {
    ctx.vars.set("forked", threadId);
  }
  return [forked, await held(ctx, route, forked)];
}

/** The runs surface: the default over its routes, the index checked row by row, the fork twice. */
export const runsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    if (route.def === "index") {
      results.push(await index(ctx, route));
    } else if (route.path === FORK) {
      results.push(...(await fork(ctx, route)));
    } else {
      results.push(await ctx.route(route));
    }
  }
  return results;
};
