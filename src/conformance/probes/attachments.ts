import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

/** The upload, where a 415 with the contract's error body is the server refusing the kit's file type. */
async function upload(ctx: ProbeContext, route: Route, type: string): Promise<RouteResult> {
  const answer = await ctx.send(route).catch((error: Error) => error);
  if (answer instanceof Error) {
    const { method, path } = route;
    const failed = { surface: ctx.name, method, path, errors: [], warnings: [] };
    return { ...failed, state: "fail", reason: answer.message };
  }
  if (answer.status !== 415) {
    return ctx.check(route, answer);
  }
  const refusal = await ctx.check({ ...route, def: "error", status: [415] }, answer);
  if (refusal.state !== "pass") {
    return ctx.check(route, answer);
  }
  return {
    ...refusal,
    state: "skipped",
    reason: `answered 415: the server does not take ${type}, the type of the kit's test file`,
  };
}

/** The attachments surface: the default over its routes, a 415 on the upload read as skipped. */
export const attachmentsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    const type = route.request?.multipart?.type;
    results.push(
      type !== undefined && ctx.writes ? await upload(ctx, route, type) : await ctx.route(route),
    );
  }
  return results;
};
