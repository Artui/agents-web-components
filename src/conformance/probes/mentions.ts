import type { Probe, ProbeContext, Route, RouteResult } from "../types.js";

/** A letter or digit in any script, which the schema's portable pattern refuses only in ASCII. */
const LETTER_OR_DIGIT = /^[\p{L}\p{Nd}]$/u;

/** The list's rules the schema does not state: no letter or digit, no two entries sharing a key. */
function beyondSchema(body: unknown): string[] {
  const entries = body as readonly Record<string, unknown>[];
  const letters = entries.flatMap((entry, index) =>
    LETTER_OR_DIGIT.test(String(entry["trigger"]))
      ? [`/${index}/trigger is a letter or digit, ${JSON.stringify(entry["trigger"])}`]
      : [],
  );
  const repeats = (["trigger", "name"] as const).flatMap((key) =>
    entries.flatMap((entry, index) => {
      const first = entries.findIndex((other) => other[key] === entry[key]);
      return first < index
        ? [`/${index}/${key} repeats /${first}/${key}, ${JSON.stringify(entry[key])}`]
        : [];
    }),
  );
  return [...letters, ...repeats];
}

/** The trigger list: the schema, then the rule that holds across its entries. */
async function triggers(ctx: ProbeContext, route: Route): Promise<RouteResult> {
  const answer = await ctx.send(route).catch((error: Error) => error);
  if (answer instanceof Error) {
    const { method, path } = route;
    const failed = { surface: ctx.name, method, path, errors: [], warnings: [] };
    return { ...failed, state: "fail", reason: answer.message };
  }
  const checked = await ctx.check(route, answer);
  const errors = checked.state === "pass" ? beyondSchema(answer.body) : [];
  return errors.length === 0 ? checked : { ...checked, state: "fail", errors };
}

/**
 * The mentions surface: the trigger list, then a search of its first trigger by name with an
 * empty `q`. A list that names no trigger leaves the search skipped, not failed.
 */
export const mentionsProbe: Probe = async (ctx) => {
  const results: RouteResult[] = [];
  for (const route of ctx.surface.routes) {
    if (route.def === "triggers") {
      results.push(await triggers(ctx, route));
    } else if (!ctx.vars.has("trigger") && results.at(-1)?.state === "pass") {
      const { method, path } = route;
      const reason = "the list names no trigger to search";
      results.push({
        surface: ctx.name,
        method,
        path,
        state: "skipped",
        reason,
        errors: [],
        warnings: [],
      });
    } else {
      results.push(await ctx.route(route));
    }
  }
  return results;
};
