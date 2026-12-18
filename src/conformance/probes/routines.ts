import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

/**
 * The delete, sent last. A 409 is the contract's answer while a firing runs, and the kit's own
 * run now may still be running: it passes, with a warning that the routine was left behind.
 */
async function deleted(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  const checked = await ctx.route({ ...route, status: [204, 409] });
  if (checked.state !== "pass" || checked.status !== 409) {
    return checked;
  }
  const left = "answered 409: the firing the kit started had not finished, so its routine is left";
  return { ...checked, warnings: [...checked.warnings, left] };
}

export const routinesProbe: Probe = async (ctx) => {
  // Writes touch only the routine this run creates, never one the config's `params` name.
  if (ctx.writes) {
    ctx.vars.delete("routine");
  }
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(route.method === "DELETE" ? await deleted(ctx, route) : await ctx.route(route));
  }
  return results;
};
