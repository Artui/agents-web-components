import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/threads.schema.json";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import recorded from "./fixtures/thread_status.json";

type Def = "list" | "row" | "detail" | "renamed" | "error";
type Answer = { status: number; body?: unknown };

const fixture = recorded as Record<string, unknown>;
const URL_ = "https://x/agent/threads/";

function streamBody(frame: unknown): unknown {
  const data = String(frame)
    .split("\n")
    .find((line) => line.startsWith("data: "));
  return JSON.parse(String(data).slice("data: ".length));
}

function answered(key: string): unknown {
  return (fixture[key] as Answer).body;
}

// Every top-level key of the fixture: the schema body it carries, or null when it is not a
// server body (recorder metadata, SSE text, the client's own request, an absent row).
const BODIES: Record<string, { def: Def; body: () => unknown } | null> = {
  generator: null,
  djangoAgUi: null,
  agUiProtocol: null,
  canonicalized: null,
  firstTurnReadWhileRunning: null,
  firstTurnRowWhileRunning: null,
  firstTurnRowAfterRunAway: { def: "row", body: () => fixture["firstTurnRowAfterRunAway"] },
  seenRun: null,
  rowAfterSeenRun: { def: "row", body: () => fixture["rowAfterSeenRun"] },
  markRead: null,
  rowAfterRead: { def: "row", body: () => fixture["rowAfterRead"] },
  rowWhileRunning: { def: "row", body: () => fixture["rowWhileRunning"] },
  rowAfterRunAway: { def: "row", body: () => fixture["rowAfterRunAway"] },
  markReadUnknown: { def: "error", body: () => answered("markReadUnknown") },
  parkedApprovalRun: null,
  listed: { def: "list", body: () => answered("listed") },
  notModified: null,
  approvalHistory: {
    def: "detail",
    body: () => ({ thread_id: "t-approve", messages: fixture["approvalHistory"] }),
  },
  resumeSent: null,
  resumedRun: null,
  listedAfterResume: { def: "list", body: () => answered("listedAfterResume") },
  detail: { def: "detail", body: () => answered("detail") },
  detailUnknown: { def: "error", body: () => answered("detailUnknown") },
  detailWithChart: { def: "detail", body: () => answered("detailWithChart") },
  rename: { def: "renamed", body: () => answered("rename") },
  renameEmpty: { def: "error", body: () => answered("renameEmpty") },
  renameUnknown: { def: "error", body: () => answered("renameUnknown") },
  delete: null,
  streamContentType: null,
  streamFrame: { def: "list", body: () => streamBody(fixture["streamFrame"]) },
  streamSkipped: null,
  wsgiStreamRequest: { def: "list", body: () => answered("wsgiStreamRequest") },
};

const bodies = Object.entries(BODIES).flatMap(([key, entry]) =>
  entry === null ? [] : [{ key, def: entry.def, body: entry.body() }],
);

function validator(source: object): (def: Def, body: unknown) => string | null {
  const ajv = new Ajv2020({ allErrors: true });
  ajv.addSchema(source);
  return (def, body) => {
    const validate = ajv.getSchema(`${schema.$id}#/$defs/${def}`);
    if (validate === undefined) {
      throw new Error(`no $defs/${def}`);
    }
    return validate(body) ? null : ajv.errorsText(validate.errors);
  };
}

function mutated(def: Def, key: string): object {
  const copy = structuredClone(schema) as { $defs: Record<Def, { required: string[] }> };
  copy.$defs[def].required.push(key);
  return copy;
}

describe("threads.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every key of the fixture, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(BODIES).sort()).toEqual(Object.keys(fixture).sort());
  });

  it.each(bodies)("$key validates as $def", ({ def, body }) => {
    expect(validator(schema)(def, body)).toBeNull();
  });

  it.each([
    ["row", "run_id"],
    ["row", "reason"],
    ["row", "interrupts"],
    ["detail", "guides_offered"],
  ] as const)(
    "a schema that requires the server-only %s key %s fails a recorded body",
    (def, key) => {
      const check = validator(mutated(def, key));
      const failures = bodies.filter((entry) => entry.def === def || entry.def === "list");
      expect(failures.some(({ def: each, body }) => check(each, body) !== null)).toBe(true);
    },
  );

  it("still validates rows that carry routine and parent as null, which a server may add", () => {
    const rows = bodies.filter((entry) => entry.def === "row");
    expect(rows.every(({ body }) => (body as Record<string, unknown>)["routine"] === null)).toBe(
      true,
    );
  });
});

describe("the component's parser accepts the recorded bodies", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    sessionStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(bodies.filter((entry) => entry.def === "list"))(
    "$key lists one conversation per row",
    async ({ body }) => {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json", ETag: '"e-1"' },
        }),
      );
      const metas = await new RemoteConversationStore(URL_).listThreads();
      const rows = (body as { threads: { thread_id: string }[] }).threads;
      expect(metas.map((meta) => meta.threadId)).toEqual(rows.map((row) => row.thread_id));
    },
  );

  it.each(bodies.filter((entry) => entry.def === "detail" && entry.key !== "approvalHistory"))(
    "$key loads every message",
    async ({ body }) => {
      const detail = body as { thread_id: string; messages: { id: string }[] };
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(detail), { status: 200 }));
      const store = new RemoteConversationStore(URL_);
      store.setActiveThread(detail.thread_id);
      const messages = await store.loadMessages(detail.thread_id);
      expect(messages?.map((message) => message.id)).toEqual(
        detail.messages.map((message) => message.id),
      );
    },
  );
});
