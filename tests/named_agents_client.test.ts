import { afterEach, describe, expect, it, vi } from "vitest";
import { NamedAgentsClient } from "../src/named_agents/named_agents_client.js";
import type { NamedAgentDraft, NamedAgentLimitsDraft } from "../src/named_agents/types.js";
import recorded from "./fixtures/named_agents.json";

/**
 * The client against what django-ag-ui answered (`scripts/record_named_agents_fixture.py`): each
 * call sends the request the recording sent, and reads the answer it got.
 */

const A = recorded.answers;
const DRAFT: NamedAgentDraft = A.created.request.body;

interface Sent {
  readonly url: string;
  readonly method: string | undefined;
  readonly body: unknown;
}

/** A client whose every request is answered with `status` and `body`, and what it sent. */
function client(
  status: number,
  body: unknown,
  url = "/named-agents/",
): { readonly to: NamedAgentsClient; readonly sent: Sent[] } {
  const sent: Sent[] = [];
  const to = new NamedAgentsClient(url, async (asked, init) => {
    sent.push({
      url: asked,
      method: init.method,
      body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
    });
    const type = new Headers(init.headers).get("Content-Type");
    expect(type).toBe(init.body === undefined ? null : "application/json");
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  });
  return { to, sent };
}

type Call = (to: NamedAgentsClient) => Promise<unknown>;

const LIMITS: NamedAgentLimitsDraft = A.limited.request.body.limits;

describe("NamedAgentsClient against the recorded server", () => {
  it.each([
    ["listEditor", (to) => to.list(), A.listEditor.body],
    ["listReader", (to) => to.list(), { ...A.listReader.body, grantable: [] }],
    ["created", (to) => to.create(DRAFT), A.created.body],
    ["replaced", (to) => to.replace("16", A.replaced.request.body), A.replaced.body],
    ["limited", (to) => to.setLimits("12", LIMITS), A.limited.body],
    ["disabled", (to) => to.setEnabled("12", false), A.disabled.body],
    ["answeredForIt", (to) => to.setEnabled("12", true, true), A.answeredForIt.body],
  ] as readonly (readonly [keyof typeof A, Call, unknown])[])(
    "%s: sends the request, and keeps the whole answer",
    async (name, call, value) => {
      const { request, status, body } = A[name];
      const { to, sent } = client(status, body);

      expect(await call(to)).toEqual({ ok: true, value });
      expect(sent).toEqual([
        {
          url: `/${request.path}`,
          method: request.method,
          body: "body" in request ? request.body : undefined,
        },
      ]);
    },
  );

  it.each([
    ["needsSteward", (to) => to.setEnabled("12", true), { code: "needs_steward" }],
    [
      "nameTooLong",
      (to) => to.create(A.nameTooLong.request.body),
      { field: "name", code: "name_too_long", params: { limit: 120 } },
    ],
    [
      "instructionsFlagged",
      (to) => to.create(A.instructionsFlagged.request.body),
      { field: "instructions" },
    ],
    ["createRefused", (to) => to.create(DRAFT), {}],
    ["writeRefused", (to) => to.setEnabled("12", false), {}],
    ["notFound", (to) => to.replace("999", A.notFound.request.body), {}],
  ] as readonly (readonly [keyof typeof A, Call, object])[])(
    "%s: sends the request, and keeps the sentence for the person",
    async (name, call, rest) => {
      const { request, status, body } = A[name];
      const { to, sent } = client(status, body);

      expect(await call(to)).toEqual({
        ok: false,
        status,
        message: (body as { error: string }).error,
        field: null,
        code: null,
        params: {},
        ...rest,
      });
      expect(sent[0]).toMatchObject({ url: `/${request.path}`, method: request.method });
      expect(sent[0]?.body).toEqual("body" in request ? request.body : undefined);
    },
  );
});

describe("NamedAgentsClient and an answer it cannot trust", () => {
  const [row = A.created.body] = A.listEditor.body.agents;
  const listed = async (...rows: unknown[]): Promise<unknown> => {
    const answer = await client(200, { agents: rows }).to.list();
    return answer.ok ? answer.value.agents : answer;
  };

  it("adds the trailing slash, and encodes the id", async () => {
    const { to, sent } = client(200, row, "/named-agents");
    await to.setEnabled("a/b c", false);
    expect(sent[0]?.url).toBe("/named-agents/a%2Fb%20c/");
  });

  it.each([
    null,
    "x",
    { ...row, id: 12 },
    { ...row, handle: undefined },
    { ...row, state: "busy" },
  ])("leaves out a row without what every row has: %o", async (bad) => {
    expect(await listed(bad, row)).toEqual([row]);
  });

  it("reads an optional key it cannot read as absent, and keeps every key it does not know", async () => {
    const own = { acme_team: { name: "Finance" }, constructor: 0, isPrototypeOf: 1 };
    const bad = {
      shownName: 1,
      pausedReason: null,
      steward: 7,
      ownTools: ["a", 2],
      canMention: "true",
      canWrite: 1,
      canSetLimits: null,
      limits: { runUsd: 5, dayUsd: null },
    };
    const { id, handle, name, description, instructions, state } = row;
    expect(await listed({ ...row, ...bad, ...own })).toEqual([
      { id, handle, name, description, instructions, state, ...own },
    ]);
  });

  it("is not stopped by a key named as an object's own", async () => {
    const answer = `{"agents": [${JSON.stringify(row).replace("{", '{"__proto__": {"canWrite": true}, ')}]}`;
    const read = await client(200, answer).to.list();
    expect(read).toMatchObject({ ok: true, value: { agents: [{ id: "12" }] } });
  });

  it("reads the tools on offer that have a name, and asks for each that is not known to be safe", async () => {
    const grantable = [{ name: "a", destructive: true }, { name: "b" }, { destructive: true }, 3];
    expect(await client(200, { agents: [], grantable, canCreate: "yes" }).to.list()).toEqual({
      ok: true,
      value: {
        agents: [],
        canCreate: false,
        grantable: [
          { name: "a", destructive: true },
          { name: "b", destructive: false },
        ],
      },
    });
  });

  it.each([
    [200, { agents: {} }],
    [200, "<html>"],
    [200, "null"],
    [503, { error: "stack trace" }],
  ])("reads a %i of %o as a failure, with no words of the server's", async (status, body) => {
    const answer = await client(status, body).to.list();
    expect(answer).toMatchObject({ ok: false, status, message: null });
  });

  it("keeps of a refusal only what it can show", async () => {
    const body = { error: "", field: 3, code: "", params: { limit: 5, who: "Ana", more: [1] } };
    expect(await client(400, body).to.create(DRAFT)).toEqual({
      ok: false,
      status: 400,
      message: null,
      field: null,
      code: null,
      params: { limit: 5, who: "Ana" },
    });
  });
});

describe("NamedAgentsClient without an answer", () => {
  afterEach(() => vi.useRealTimers());

  const nothing = { ok: false, status: 0, message: null, field: null, code: null, params: {} };

  it("says so when the request fails", async () => {
    const to = new NamedAgentsClient("/n/", () => Promise.reject(new TypeError("offline")));
    expect(await to.create(DRAFT)).toEqual(nothing);
  });

  it("gives up on a list, and never on a write, which the server may still keep", async () => {
    vi.useFakeTimers();
    const to = new NamedAgentsClient("/n/", () => new Promise(() => undefined));
    const over = vi.fn();
    const saved = vi.fn();
    void to.list().then(over);
    void to.create(DRAFT).then(saved);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(over).toHaveBeenCalledWith(nothing);
    expect(saved).not.toHaveBeenCalled();
  });
});
