import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

/** Each row on its own first, so a bad one is reported as a row rather than as the list. */
async function list(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  const answer = await ctx.send(route).catch((error: Error) => error);
  if (answer instanceof Error) {
    const { method, path } = route;
    const failed = { surface: ctx.name, method, path, errors: [], warnings: [] };
    return { ...failed, state: "fail", reason: answer.message };
  }
  const rows = (answer.body as { threads?: unknown } | undefined)?.threads;
  for (const [index, row] of (Array.isArray(rows) ? rows : []).entries()) {
    const checked = await ctx.check({ ...route, def: "row" }, { ...answer, body: row });
    if (checked.state === "fail") {
      const at = `/threads/${index}`;
      return {
        ...checked,
        errors: checked.errors.map((each) => at + each.replace(/^\/(?= )/, "")),
      };
    }
  }
  return ctx.check(route, answer);
}

/** The threads surface: the default over its routes, the listing checked row by row. */
export const threadsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(route.def === "list" ? await list(ctx, route) : await ctx.route(route));
  }
  return results;
};
