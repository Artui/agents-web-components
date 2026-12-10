import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

/**
 * A route whose contract gives a 404 a body: it must be `{"error"}`. On `events/` that
 * answer means the thread has no run, so the route reads `absent` rather than failed.
 */
async function refusable(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  const answer = await ctx.send(route).catch((error: Error) => error);
  if (answer instanceof Error) {
    const { method, path } = route;
    const failed = { surface: ctx.name, method, path, errors: [], warnings: [] };
    return { ...failed, state: "fail", reason: answer.message };
  }
  if (answer.status !== 404) {
    return ctx.check(route, answer);
  }
  const checked = await ctx.check({ ...route, def: "error", status: [404] }, answer);
  return route.def === "eventsPage" && checked.state === "pass"
    ? { ...checked, state: "absent" }
    : checked;
}

/** The thread-runs surface: the default over its routes, the 404s of `events/` and `cancel/` read. */
export const threadRunsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    const has404 = route.def === "eventsPage" || route.status?.includes(404) === true;
    const runnable = ctx.vars.has("thread") && (!route.writes || ctx.writes);
    results.push(has404 && runnable ? await refusable(ctx, route) : await ctx.route(route));
  }
  return results;
};
