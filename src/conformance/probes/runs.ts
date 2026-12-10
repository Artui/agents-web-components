import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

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

/** The runs surface: the default over its routes, the index checked row by row. */
export const runsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(route.def === "index" ? await index(ctx, route) : await ctx.route(route));
  }
  return results;
};
