import type { Probe, RouteResult } from "../types.js";

export const mcpAppsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(await ctx.route(route));
  }
  return results;
};
