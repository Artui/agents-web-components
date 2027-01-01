import { describe, expect, it, vi } from "vitest";
import { RoutinesClient } from "../src/ui/routines/routines_client.js";
import recorded from "./fixtures/routines.json";

const { answers } = recorded;

/** What a refusal that names no field reads as. */
const UNNAMED = { field: null, code: null, params: {} };

function reply(answer: { status: number; body: unknown }): Response {
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { "Content-Type": "application/json" },
  });
}

function client(answer: { status: number; body: unknown } | Error) {
  const request = vi.fn(async (_url: string, _init: RequestInit) => {
    if (answer instanceof Error) {
      throw answer;
    }
    return reply(answer);
  });
  return { request, routines: new RoutinesClient("/agent/routines", request) };
}

const DRAFT = {
  name: "cleanup",
  prompt: "Drop the scratch tables.",
  schedule: { kind: "interval", every_hours: 6 },
  timezone: "Europe/Paris",
  enabled: true,
  preapprovedTools: ["drop_table"],
  confirmDestructive: ["drop_table"],
} as const;

describe("RoutinesClient", () => {
  it("reads the recorded list: each routine and the grantable tools with their flags", async () => {
    const { request, routines } = client(answers.list);
    const result = await routines.list();
    expect(request).toHaveBeenCalledWith("/agent/routines/", {
      method: "GET",
      signal: expect.any(AbortSignal),
    });
    if (!result.ok) {
      throw new Error("expected a list");
    }
    expect(result.value.grantable).toEqual([
      { name: "look", destructive: false },
      { name: "drop_table", destructive: true },
    ]);
    const [standup, cleanup] = result.value.routines;
    expect(standup).toMatchObject({
      id: "1",
      name: "standup",
      schedule: { kind: "weekly", weekdays: [0, 1, 2, 3, 4], at: "08:00" },
      timezone: "Europe/Paris",
      enabled: true,
      pausedReason: "",
      preapprovedTools: [{ name: "look", destructive: false }],
    });
    expect(standup?.nextFireAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(standup?.lastThreadId).toBe(answers.ranNow.body.threadId);
    expect(cleanup).toMatchObject({
      schedule: { kind: "interval", every_hours: 6 },
      preapprovedTools: [{ name: "drop_table", destructive: true }],
      lastThreadId: null,
    });
  });

  it("drops a malformed routine, a nameless tool and a non-integer weekday, and defaults the rest", async () => {
    const { routines } = client({
      status: 200,
      body: {
        routines: [
          null,
          { id: "9", name: "x", prompt: "p", timezone: "UTC", schedule: { kind: "monthly" } },
          {
            id: 1,
            name: "x",
            prompt: "p",
            timezone: "UTC",
            schedule: { kind: "interval", every_hours: 2 },
          },
          {
            id: "3",
            name: "bare",
            prompt: "p",
            timezone: "UTC",
            schedule: { kind: "weekly", weekdays: [0, "1", 2.5, 6], at: "07:30" },
            preapprovedTools: [{ name: "look" }, { destructive: true }, null],
          },
          {
            id: "4",
            name: "n",
            prompt: "p",
            timezone: "UTC",
            schedule: { kind: "interval", every_hours: 1 },
          },
        ],
      },
    });
    const result = await routines.list();
    expect(result).toEqual({
      ok: true,
      value: {
        grantable: [],
        canDelete: false,
        routines: [
          {
            id: "3",
            name: "bare",
            prompt: "p",
            schedule: { kind: "weekly", weekdays: [0, 6], at: "07:30" },
            timezone: "UTC",
            enabled: true,
            pausedReason: "",
            nextFireAt: null,
            preapprovedTools: [{ name: "look", destructive: false }],
            lastThreadId: null,
            canOpenThread: true,
          },
          expect.objectContaining({ id: "4", preapprovedTools: [] }),
        ],
      },
    });
  });

  it("refuses a list body without routines, and a 401 with the server's words", async () => {
    expect(await client({ status: 200, body: { grantable: [] } }).routines.list()).toEqual({
      ok: false,
      status: 200,
      message: null,
      ...UNNAMED,
      destructive: [],
    });
    expect(await client({ status: 401, body: { error: "Log in." } }).routines.list()).toEqual({
      ok: false,
      status: 401,
      message: "Log in.",
      ...UNNAMED,
      destructive: [],
    });
  });

  it("creates with a JSON POST and reads the 409's destructive names", async () => {
    const { request, routines } = client(answers.destructiveUnconfirmed);
    const result = await routines.create(DRAFT);
    const [url, init] = request.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/agent/routines/");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual(DRAFT);
    expect(result).toEqual({
      ok: false,
      status: 409,
      message: answers.destructiveUnconfirmed.body.error,
      ...UNNAMED,
      destructive: ["drop_table"],
    });
  });

  it("reads the field, the code and the values of a recorded 400, a list as one text", async () => {
    expect(await client(answers.nameTooLong).routines.create(DRAFT)).toEqual({
      ok: false,
      status: 400,
      message: answers.nameTooLong.body.error,
      field: "name",
      code: "name_too_long",
      params: { limit: 120 },
      destructive: [],
    });
    expect(await client(answers.toolUnknown).routines.create(DRAFT)).toMatchObject({
      field: "preapprovedTools",
      code: "tool_unknown",
      params: { tools: "missing, retired" },
    });
    expect(await client(answers.badSchedule).routines.create(DRAFT)).toMatchObject({
      field: "schedule",
      code: "schedule_malformed",
      params: {},
    });
  });

  it.each([
    [{ field: 1, code: {}, params: ["limit"] }, {}],
    [{ params: "limit" }, {}],
    [{ field: null, code: null, params: null }, {}],
    [
      { params: { limit: 5, on: true, none: null, deep: { a: 1 }, of: ["a", 2, null] } },
      { limit: 5, of: "a, 2" },
    ],
  ])("reads what it can of a refusal shaped %j", async (sent, params) => {
    const refused = { status: 400, body: { error: "e", ...sent } };
    expect(await client(refused).routines.create(DRAFT)).toEqual({
      ok: false,
      status: 400,
      message: "e",
      field: null,
      code: null,
      params,
      destructive: [],
    });
  });

  it("keeps only the string names of a 409's destructive list", async () => {
    const { routines } = client({ status: 409, body: { error: "e", destructive: ["a", 1] } });
    const result = await routines.create(DRAFT);
    expect(result.ok === false && result.destructive).toEqual(["a"]);
  });

  it("replaces with a PUT on the item, and pauses with a PATCH carrying only enabled", async () => {
    const put = client(answers.created);
    await put.routines.update("a/b", DRAFT);
    expect(put.request.mock.calls[0]?.[0]).toBe("/agent/routines/a%2Fb/");
    expect(put.request.mock.calls[0]?.[1].method).toBe("PUT");

    const patch = client(answers.paused);
    const result = await patch.routines.setEnabled("1", false);
    const [url, init] = patch.request.mock.calls[0] as [string, RequestInit];
    expect([url, init.method, init.body]).toEqual([
      "/agent/routines/1/",
      "PATCH",
      '{"enabled":false}',
    ]);
    expect(result.ok && result.value.enabled).toBe(false);
    expect(result.ok && result.value.nextFireAt).toBeNull();
  });

  it("runs now with a JSON POST, since the editor refuses a write that is not JSON", async () => {
    const { request, routines } = client(answers.ranNow);
    const result = await routines.runNow("1");
    const [url, init] = request.mock.calls[0] as [string, RequestInit];
    expect([url, init.method, init.body]).toEqual(["/agent/routines/1/run/", "POST", "{}"]);
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(result).toEqual({ ok: true, value: answers.ranNow.body.threadId });
    expect(await client({ status: 202, body: {} }).routines.runNow("1")).toMatchObject({
      ok: false,
      status: 202,
    });
    expect(await client(answers.busy).routines.runNow("1")).toMatchObject({
      ok: false,
      status: 409,
      message: answers.busy.body.error,
    });
  });

  it("reads the firings newest first, and a run with neither thread nor state", async () => {
    const { request, routines } = client(answers.runsFinished);
    expect(await routines.runs("1")).toEqual({
      ok: true,
      value: [
        {
          threadId: answers.ranNow.body.threadId,
          state: "finished",
          outcome: null,
          startedAt: null,
          finishedAt: null,
        },
      ],
    });
    expect(request.mock.calls[0]?.[0]).toBe("/agent/routines/1/runs/");
    expect(
      await client({
        status: 200,
        body: { runs: [{ runId: null, threadId: null, state: null }, null] },
      }).routines.runs("1"),
    ).toEqual({
      ok: true,
      value: [
        { threadId: null, state: null, outcome: null, startedAt: null, finishedAt: null },
        { threadId: null, state: null, outcome: null, startedAt: null, finishedAt: null },
      ],
    });
    expect(await client({ status: 200, body: {} }).routines.runs("1")).toMatchObject({ ok: false });
  });

  it.each([
    ["runsFailed", "error"],
    ["runsWaiting", "waiting"],
    ["runsFinished", null],
  ] as const)("reads how a recorded firing ended, from %s", async (key, outcome) => {
    const result = await client(answers[key]).routines.runs("1");
    expect(result.ok && result.value.map((run) => run.outcome)).toEqual([outcome]);
  });

  it("reads an outcome that is no string as absent", async () => {
    const runs = [{ threadId: "t", state: "finished", outcome: 7 }];
    const result = await client({ status: 200, body: { runs } }).routines.runs("1");
    expect(result.ok && result.value[0]?.outcome).toBeNull();
  });

  it("reads when a firing started and ended, and drops a date the browser cannot read", async () => {
    const started = "2026-12-18T07:00:00+00:00";
    const ended = "2026-12-18T07:02:10Z";
    const runs = [
      { threadId: "t", state: "finished", startedAt: started, finishedAt: ended },
      { threadId: "t", state: "pending", startedAt: "yesterday", finishedAt: null },
      { threadId: "t", state: "finished", startedAt: 1766041200, finishedAt: "" },
    ];
    const result = await client({ status: 200, body: { runs } }).routines.runs("1");
    expect(result.ok && result.value.map((run) => [run.startedAt, run.finishedAt])).toEqual([
      [started, ended],
      [null, null],
      [null, null],
    ]);
  });

  it("reads a thread as not the caller's only from a false canOpenThread", async () => {
    const [sent] = answers.list.body.routines;
    const sends = [{ canOpenThread: undefined }, { canOpenThread: true }, { canOpenThread: false }];
    const listed = sends.map((extra, index) => ({
      ...sent,
      ...extra,
      id: String(index),
    }));
    const { routines } = client({ status: 200, body: { routines: listed } });
    const result = await routines.list();
    expect(result.ok && result.value.routines.map((routine) => routine.canOpenThread)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("reads whether the server can delete, only from a true", async () => {
    const body = answers.list.body;
    for (const [canDelete, read] of [
      [true, true],
      [false, false],
      ["yes", false],
      [undefined, false],
    ] as const) {
      const result = await client({ status: 200, body: { ...body, canDelete } }).routines.list();
      expect(result.ok && result.value.canDelete).toBe(read);
    }
  });

  it("deletes with a DELETE on the item and no body, reading a 204 as done", async () => {
    const request = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }),
    );
    expect(await new RoutinesClient("/agent/routines", request).delete("a b")).toEqual({
      ok: true,
      value: true,
    });
    expect(request).toHaveBeenCalledWith("/agent/routines/a%20b/", { method: "DELETE" });
    const refused = { status: 409, body: { error: "Its last firing has not finished yet." } };
    expect(await client(refused).routines.delete("1")).toEqual({
      ok: false,
      status: 409,
      message: "Its last firing has not finished yet.",
      ...UNNAMED,
      destructive: [],
    });
  });

  it("answers status 0 when the request never got an answer, and reads a body that is not JSON", async () => {
    expect(await client(new TypeError("offline")).routines.list()).toEqual({
      ok: false,
      status: 0,
      message: null,
      ...UNNAMED,
      destructive: [],
    });
    const html = vi.fn(async () => new Response("<html>", { status: 200 }));
    expect(await new RoutinesClient("/r/", html).list()).toMatchObject({ ok: false, status: 200 });
    const request = vi.fn(async () => new Response("<html>", { status: 500 }));
    expect(await new RoutinesClient("/r/", request).list()).toEqual({
      ok: false,
      status: 500,
      message: null,
      ...UNNAMED,
      destructive: [],
    });
  });
});
