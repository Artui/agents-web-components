/**
 * Delegations a person stopped, as django-ag-ui streams them and answers the stop.
 *
 * `tests/fixtures/subagent_stop.json` is written by
 * `scripts/record_subagent_stop_fixture.py`, which mounts the real `AGUIServer`
 * with a run store and presses its own routes while a run is live. Regenerate
 * it, never edit it. `plain` is one plain delegation, stopped; `parallel` two at
 * once, the first stopped and the second finishing; `task` a task-controlled one
 * force-cancelled by its task route. Only timestamps and random ids are settled.
 */

import fixture from "../fixtures/subagent_stop.json";

/** One decoded AG-UI event, read only through the fields a caller names. */
export type StopEvent = Readonly<Record<string, unknown>>;

/** The recorded scenarios, by name. */
export type StopRun = "plain" | "parallel" | "task";

/** The refusals the stop route answered, by what the caller did. */
export type StopRefusal = "stopping" | "noDelegation" | "notLiveHere" | "noRun";

/** Every event of one recorded run, in wire order. */
export function stopEvents(name: StopRun): readonly StopEvent[] {
  return fixture[name].events as readonly StopEvent[];
}

function phaseOf(event: StopEvent): unknown {
  return event["name"] === "ag_ui.subagent"
    ? (event["value"] as Record<string, unknown>)["phase"]
    : undefined;
}

/** One run cut at its first `phase` step: what came before it, and it with the rest. */
export function cutAt(
  name: StopRun,
  phase: string,
): readonly [before: readonly StopEvent[], rest: readonly StopEvent[]] {
  const events = stopEvents(name);
  const at = events.findIndex((event) => phaseOf(event) === phase);
  if (at === -1) {
    throw new Error(`the ${name} run has no ${phase} step`);
  }
  return [events.slice(0, at), events.slice(at)];
}

/** The first `ag_ui.subagent` value of one run in `phase`. */
export function stopStep(name: StopRun, phase: string): Record<string, unknown> {
  return cutAt(name, phase)[1][0]?.["value"] as Record<string, unknown>;
}

function response(answer: { readonly status: number; readonly body: unknown }): Response {
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The server's `202` to the control that stopped the run's first delegation. */
export function accepted(name: StopRun): Response {
  return response(fixture[name].accepted);
}

/** The stop route's refusal, as answered. */
export function refused(name: StopRefusal): Response {
  return response(fixture.plain[name]);
}
