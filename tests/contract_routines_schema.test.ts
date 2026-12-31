import { describe, expect, it } from "vitest";
import schema from "../docs/contract/routines.schema.json";
import { RoutinesClient } from "../src/ui/routines/routines_client.js";
import recorded from "./fixtures/routines.json";
import { type Case, validatorFor, withRequired } from "./helpers/contract_schema.js";

const answers = recorded.answers as Record<string, { status: number; body: unknown }>;
const DEFS: Record<string, string | null> = {
  listEmpty: "list",
  list: "list",
  created: "routine",
  destructiveConfirmed: "routine",
  paused: "routine",
  resumed: "routine",
  destructiveUnconfirmed: "error",
  busy: "error",
  badSchedule: "error",
  nameTooLong: "error",
  toolUnknown: "error",
  ranNow: "ran",
  runsNever: "runs",
  runsPending: "runs",
  runsFinished: "runs",
  runsFailed: "runs",
  runsWaiting: "runs",
  dutyRuns: "runs",
  dutyList: "list",
  threads: null,
};
const cases: Case[] = Object.entries(DEFS).flatMap(([key, def]) =>
  def === null ? [] : [{ key, def, body: (answers[key] as { body: unknown }).body }],
);

function client(body: unknown): RoutinesClient {
  return new RoutinesClient("/r/", async () => new Response(JSON.stringify(body), { status: 200 }));
}

describe("routines.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(DEFS).sort()).toEqual(Object.keys(answers).sort());
  });

  it.each(cases)("$key validates as $def", ({ def, body }) => {
    expect(validatorFor(schema)(def, body)).toBeNull();
  });

  it("validates both schedule shapes, and refuses a third", () => {
    const check = validatorFor(schema);
    const weekly = (answers["created"] as { body: { schedule: unknown } }).body.schedule;
    const interval = (answers["destructiveConfirmed"] as { body: { schedule: unknown } }).body
      .schedule;
    expect(check("schedule", weekly)).toBeNull();
    expect(check("schedule", interval)).toBeNull();
    expect(check("schedule", { kind: "cron", expr: "* * * * *" })).not.toBeNull();
  });

  it.each([
    ["actor", null],
    ["standingDuty", "no"],
    ["canOpenThread", "no"],
  ] as const)("types a routine's optional %s, refusing %j", (key, wrong) => {
    const check = validatorFor(schema);
    const sent = (answers["created"] as { body: object }).body;
    expect(check("routine", sent)).toBeNull();
    expect(check("routine", { ...sent, [key]: wrong })).not.toBeNull();
  });

  it.each([
    ["field", 1],
    ["code", null],
    ["params", "limit"],
  ] as const)("types a refusal's optional %s, refusing %j", (key, wrong) => {
    const check = validatorFor(schema);
    const sent = (answers["nameTooLong"] as { body: object }).body;
    expect(check("error", sent)).toBeNull();
    expect(check("error", { ...sent, [key]: wrong })).not.toBeNull();
  });

  it("takes each outcome of the contract on a firing, and refuses another", () => {
    const check = validatorFor(schema);
    const [firing] = (answers["runsFailed"] as { body: { runs: object[] } }).body.runs;
    for (const outcome of ["completed", "waiting", "cancelled", "timed_out", "error"]) {
      expect(check("runs", { runs: [{ ...firing, outcome }] })).toBeNull();
    }
    expect(check("runs", { runs: [{ ...firing, outcome: "failed" }] })).not.toBeNull();
    expect(check("runs", { runs: [{ ...firing, outcome: null }] })).not.toBeNull();
  });

  it.each([
    ["routine", "lastFiredAt"],
    ["error", "destructive"],
  ] as const)(
    "a schema requiring the %s key %s, which no recorded body carries, fails one",
    (def, key) => {
      const check = validatorFor(withRequired(schema, def, key));
      expect(cases.some((entry) => entry.def === def && check(def, entry.body) !== null)).toBe(
        true,
      );
    },
  );
});

describe("the component's parser accepts the recorded bodies", () => {
  it.each(cases.filter((entry) => entry.def === "list"))(
    "$key reads every routine and the grantable tools",
    async ({ body }) => {
      const sent = body as { routines: { id: string }[]; grantable: { name: string }[] };
      const result = await client(body).list();
      expect(result.ok && result.value.routines.map((one) => one.id)).toEqual(
        sent.routines.map((one) => one.id),
      );
      expect(result.ok && result.value.grantable?.map((one) => one.name)).toEqual(
        sent.grantable.map((one) => one.name),
      );
    },
  );

  it.each(cases.filter((entry) => entry.def === "routine"))(
    "$key reads as a routine",
    async ({ body }) => {
      const result = await client(body).setEnabled("1", true);
      expect(result.ok && result.value.id).toBe((body as { id: string }).id);
    },
  );

  it("reads the thread a run-now names", async () => {
    const body = answers["ranNow"]?.body as { threadId: string };
    const result = await client(body).runNow("1");
    expect(result.ok && result.value).toBe(body.threadId);
  });

  it.each(cases.filter((entry) => entry.def === "runs"))(
    "$key reads every firing",
    async ({ body }) => {
      const sent = body as { runs: { threadId: string; state: string; outcome?: string }[] };
      const result = await client(body).runs("1");
      expect(result.ok && result.value).toEqual(
        sent.runs.map(({ threadId, state, outcome = null }) => ({
          threadId,
          state,
          outcome,
          startedAt: null,
          finishedAt: null,
        })),
      );
    },
  );

  it("reads the destructive tools a 409 names", async () => {
    const refused = answers["destructiveUnconfirmed"] as { status: number; body: unknown };
    const request = async () =>
      new Response(JSON.stringify(refused.body), { status: refused.status });
    const result = await new RoutinesClient("/r/", request).create({
      name: "x",
      prompt: "y",
      schedule: { kind: "interval", every_hours: 1 },
      timezone: "UTC",
      enabled: true,
      preapprovedTools: ["drop_table"],
      confirmDestructive: [],
    });
    expect(result.ok ? null : result.destructive).toEqual(["drop_table"]);
  });
});
