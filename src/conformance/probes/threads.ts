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

/** The thread the runs probe's fork left, deleted after the run's own; a failure is a warning on that delete. */
async function forkGone(
  ctx: ProbeContext,
  route: Route,
  deleted: RouteResult,
): Promise<RouteResult> {
  const id = ctx.vars.get("forked");
  if (id === undefined) {
    return deleted;
  }
  ctx.vars.delete("forked");
  const answer = await ctx
    .send({ ...route, path: `${encodeURIComponent(id)}/` })
    .catch((error: Error) => error);
  if (!(answer instanceof Error) && Math.floor(answer.status / 100) === 2) {
    return deleted;
  }
  const why = answer instanceof Error ? answer.message : `answered ${answer.status}`;
  const warning = `the thread the kit's fork created, ${id}, was not deleted: ${why}`;
  return { ...deleted, warnings: [...deleted.warnings, warning] };
}

/** The threads surface: the default over its routes, the listing checked row by row. */
export const threadsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    const each = route.def === "list" ? await list(ctx, route) : await ctx.route(route);
    results.push(route.method === "DELETE" ? await forkGone(ctx, route, each) : each);
  }
  return results;
};
