import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

function unread(
  ctx: ProbeContext,
  route: Route,
  state: "fail" | "skipped",
  reason: string,
): RouteResult {
  const { method, path } = route;
  return { surface: ctx.name, method, path, state, errors: [], warnings: [], reason };
}

/** A 404 is the contract's answer when none is stored, and a done answer needs no replay. */
export const answersProbe: Probe = async (ctx) => {
  const [read, events] = ctx.surface.routes as readonly [Route, Route];
  if (!ctx.vars.has("answer") || !ctx.vars.has("subject")) {
    return [await ctx.route(read), await ctx.route(events)];
  }
  try {
    const answer = await ctx.send(read);
    if (answer.status !== 404) {
      const checked = await ctx.check(read, answer);
      const done =
        checked.state === "pass" && (answer.body as { status: string }).status === "done";
      return [checked, await ctx.route(done ? { ...events, optional: true } : events)];
    }
    const refusal = await ctx.check({ ...read, def: "error", status: [404] }, answer);
    const replay = unread(ctx, events, "skipped", "no stored answer to replay");
    if (refusal.state !== "pass") {
      return [refusal, replay];
    }
    const { error } = answer.body as { error: string };
    const reason = `no answer is stored for this subject (404: ${error}), so none was checked`;
    return [{ ...refusal, state: "skipped", reason }, replay];
  } catch (error) {
    return [unread(ctx, read, "fail", String(error)), await ctx.route(events)];
  }
};
