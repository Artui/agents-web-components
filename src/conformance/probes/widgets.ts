import type { Probe, RouteResult } from "../types.js";

export const widgetsProbe: Probe = async (ctx) => {
  // Writes touch only the widget this run saves, never one the config's `params` name.
  if (ctx.writes) {
    ctx.vars.delete("widget");
  }
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(await ctx.route(route));
  }
  return results;
};
