import type { Probe, RouteResult } from "../types.js";

export const routinesProbe: Probe = async (ctx) => {
  // Writes touch only the routine this run creates, never one the config's `params` name.
  if (ctx.writes) {
    ctx.vars.delete("routine");
  }
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(await ctx.route(route));
  }
  return results;
};
