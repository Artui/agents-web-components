import type { Answer, Probe, ProbeContext, Route, RouteResult } from "../types.js";

/**
 * Reads the answer of a route whose contract gives a 404 a body: a JSON one must be `{"error"}`,
 * and on `events/` means the thread has no run. That, or a 404 with no JSON (no such route), reads `absent`.
 */
async function refused(ctx: ProbeContext, route: Route, answer: Answer): Promise<RouteResult> {
  if (answer.status !== 404) {
    return ctx.check(route, answer);
  }
  if (answer.body === undefined) {
    return ctx.check({ ...route, optional: true }, answer);
  }
  const asError = { ...route, def: "error", status: [404], optional: false };
  const checked = await ctx.check(asError, answer);
  return route.def === "eventsPage" && checked.state === "pass"
    ? { ...checked, state: "absent" }
    : checked;
}

/** The thread-runs surface: the default over its routes, the 404s of `events/`, `cancel/` and the stop read. */
export const threadRunsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    const has404 =
      route.def === "eventsPage" || route.optional === true || route.status?.includes(404) === true;
    const runnable = ctx.vars.has("thread") && (!route.writes || ctx.writes);
    results.push(
      await ctx.route(
        route,
        has404 && runnable ? (each, answer) => refused(ctx, each, answer) : undefined,
      ),
    );
  }
  return results;
};
