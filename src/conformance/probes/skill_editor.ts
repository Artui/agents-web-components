import type { Probe, Route, RouteResult } from "../types.js";

function named(route: Route, name: string): Route {
  const json = route.request?.json as Record<string, unknown> | undefined;
  return json !== undefined && "name" in json
    ? { ...route, request: { ...route.request, json: { ...json, name } } }
    : route;
}

export const skillEditorProbe: Probe = async (ctx) => {
  // Writes touch only the skill this run creates, never one the config's `params` name.
  if (ctx.writes) {
    ctx.vars.delete("skill");
  }
  // No route deletes a skill and a server may hold each name once, so each run takes its own.
  const name = `agui-conformance-${crypto.randomUUID().slice(0, 8)}`;
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    results.push(await ctx.route(named(route, name)));
  }
  return results;
};
