import type { Answer, Probe, ProbeContext, Route, RouteResult } from "../types.js";

/** The keys of a skill that say whether it is on, where it is and where it may go. */
interface PlacedSkill {
  readonly enabled?: unknown;
  readonly scope?: unknown;
  readonly scopes?: unknown;
}

function sends(route: Route, key: string): boolean {
  const json = route.request?.json as Record<string, unknown> | undefined;
  return json !== undefined && key in json;
}

function named(route: Route, name: string): Route {
  return sends(route, "name")
    ? {
        ...route,
        request: { ...route.request, json: { ...(route.request?.json as object), name } },
      }
    : route;
}

/** The scope to move the created skill to, once it is off: the first it may go to that is not its own. */
function otherScope(skill: PlacedSkill | undefined): string | undefined {
  return skill?.enabled === false && Array.isArray(skill.scopes)
    ? skill.scopes.find((each) => each !== skill.scope)
    : undefined;
}

/** A move answered with the skill where it was did not happen, whatever its status says. */
async function moved(ctx: ProbeContext, route: Route, answer: Answer): Promise<RouteResult> {
  const checked = await ctx.check(route, answer);
  const asked = ctx.vars.get("scope");
  const got = (answer.body as PlacedSkill | undefined)?.scope;
  return checked.state === "pass" && got !== asked
    ? { ...checked, state: "fail", reason: `asked for scope ${asked}, answered ${got}` }
    : checked;
}

/** The list nobody asked for read-only skills: a client that does not know them offers Edit on each. */
async function listed(ctx: ProbeContext, route: Route, answer: Answer): Promise<RouteResult> {
  const checked = await ctx.check(route, answer);
  if (checked.state !== "pass") {
    return checked;
  }
  const { skills } = answer.body as { skills: readonly { id: string; editable?: boolean }[] };
  const unasked = skills.filter((skill) => skill.editable === false).map((skill) => skill.id);
  return unasked.length === 0
    ? checked
    : {
        ...checked,
        state: "fail",
        reason: `listed skills with editable false, which the request did not ask for: ${unasked.join(", ")}`,
      };
}

/** A server that refuses a parameter it does not know answers `400`: it does not offer the list. */
async function readOnly(ctx: ProbeContext, route: Route, answer: Answer): Promise<RouteResult> {
  if (answer.status !== 400) {
    return ctx.check(route, answer);
  }
  const taken = await ctx.check({ ...route, def: null, status: [400] }, answer);
  return { ...taken, state: "absent" };
}

export const skillEditorProbe: Probe = async (ctx) => {
  // Writes touch only the skill this run creates, never one the config's `params` name.
  if (ctx.writes) {
    ctx.vars.delete("skill");
    ctx.vars.delete("scope");
  }
  // No route deletes a skill and a server may hold each name once, so each run takes its own.
  const name = `agui-conformance-${crypto.randomUUID().slice(0, 8)}`;
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    if (route.method === "GET" && route.path === "") {
      results.push(await ctx.route(route, (sent, answer) => listed(ctx, sent, answer)));
      continue;
    }
    if (route.path === "?include=readonly") {
      results.push(await ctx.route(route, (sent, answer) => readOnly(ctx, sent, answer)));
      continue;
    }
    if (sends(route, "scope")) {
      // Unfilled, `{scope}` skips the move: a server older than it answers this PATCH 400, not 404.
      results.push(await ctx.route(route, (sent, answer) => moved(ctx, sent, answer)));
      continue;
    }
    results.push(
      await ctx.route(named(route, name), async (sent, answer) => {
        const checked = await ctx.check(sent, answer);
        // Undefined while the skill is on: it is not moved to where others would see it.
        const scope = otherScope(answer.body as PlacedSkill | undefined);
        if (scope !== undefined) {
          ctx.vars.set("scope", scope);
        }
        return checked;
      }),
    );
  }
  return results;
};
