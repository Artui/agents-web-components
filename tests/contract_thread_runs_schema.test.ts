import { readFileSync } from "node:fs";
import { Ajv2020 } from "ajv/dist/2020.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../docs/contract/thread-runs.schema.json";
import { DetachedRuns } from "../src/core/detached_runs.js";
import { type TaskControlAction, TaskControls } from "../src/core/task_controls.js";
import detached from "./fixtures/detached_runs.json";
import tasks from "./fixtures/task_routes.json";

type Def = "eventsPage" | "taskSteer" | "taskAnswer" | "taskCancel" | "taskRefusal" | "error";
type Answer = { status: number; body: unknown };

const URL_ = "https://x/agent/threads/";

// Every top-level key of each fixture: the schema body it carries, or null when it is not a body
// of this surface (recorder metadata, SSE text, the run route's own answers, an unread 202).
const DETACHED: Record<string, Def | null> = {
  generator: null,
  djangoAgUi: null,
  agUiProtocol: null,
  canonicalized: null,
  liveUntilDetach: null,
  probeRunning: "eventsPage",
  pageRunning: "eventsPage",
  probeIdle: "eventsPage",
  probeNeverRan: "error",
  busyStart: null,
  replayFromStart: null,
  replayFromMidRun: null,
  cancelAccepted: null,
  cancelledReplay: null,
  cancelGone: "error",
  secondTurnReplay: null,
  toolRound: null,
  probeParked: "eventsPage",
  answerRound: null,
};

const TASKS: Record<string, Def | null> = {
  generator: null,
  djangoAgUi: null,
  pydanticAiHarness: null,
  canonicalized: null,
  listed: null,
  notLiveHere: "taskRefusal",
  steered: null,
  answerNotWaiting: "taskRefusal",
  steerBlank: "taskRefusal",
  cancelNotBoolean: "taskRefusal",
  steerUnknownTask: "taskRefusal",
  cancelForced: null,
  steerAfterRun: "taskRefusal",
  listNeverRan: "taskRefusal",
  listedAsking: null,
  answered: null,
};

function entries(
  fixture: Record<string, unknown>,
  map: Record<string, Def | null>,
): { key: string; def: Def; answer: Answer }[] {
  return Object.entries(map).flatMap(([key, def]) =>
    def === null ? [] : [{ key, def, answer: fixture[key] as Answer }],
  );
}

const bodies = [
  ...entries(detached as Record<string, unknown>, DETACHED),
  ...entries(tasks as Record<string, unknown>, TASKS),
];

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

const check = validator(schema);

describe("thread-runs.schema.json against the recorded django-ag-ui bodies", () => {
  it.each([
    ["detached_runs.json", detached, DETACHED],
    ["task_routes.json", tasks, TASKS],
  ] as const)(
    "names every key of %s, so a newly recorded body cannot go unchecked",
    (_, fixture, map) => {
      expect(Object.keys(map).sort()).toEqual(Object.keys(fixture).sort());
    },
  );

  it.each(bodies)("$key validates as $def", ({ def, answer }) => {
    expect(check(def, answer.body)).toBeNull();
  });

  const required = Object.entries(schema.$defs).flatMap(([def, body]) =>
    (body.required as string[]).map((key) => ({ def: def as Def, key })),
  );
  it.each(required.filter(({ def }) => bodies.some((entry) => entry.def === def)))(
    "a recorded $def without $key fails",
    ({ def, key }) => {
      const failed = bodies
        .filter((entry) => entry.def === def)
        .map(({ answer }) => {
          const copy = structuredClone(answer.body) as Record<string, unknown>;
          delete copy[key];
          return check(def, copy);
        });
      expect(failed.every((error) => error !== null)).toBe(true);
    },
  );
});

describe("the event stream the page quotes", () => {
  const stream = detached.replayFromMidRun;
  const seqs = [...stream.matchAll(/^id: (\d+)$/gm)].map(([, seq]) => Number(seq));
  const { after, events } = detached.pageRunning.body;

  it("starts over when it is asked for the events after the last one read", () => {
    expect(events.at(-1)?.seq).toBe(after);
    expect(seqs).toContain(after);
    expect(stream).toBe(detached.replayFromStart);
  });

  it("opens with one snapshot, which holds nothing the run wrote", () => {
    const sent = [...stream.matchAll(/^data: (.*)$/gm)].map(([, data]) => JSON.parse(String(data)));
    const snapshots = sent.filter(({ type }) => type === "MESSAGES_SNAPSHOT");
    expect(sent.slice(0, 2).map(({ type }) => type)).toEqual(["RUN_STARTED", "MESSAGES_SNAPSHOT"]);
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].messages.map(({ role }: { role: string }) => role)).toEqual(["user"]);
  });

  it("is on the page as it was recorded", () => {
    const page = readFileSync("docs/contract/thread-runs.md", "utf8");
    expect(page).toContain(`\`\`\`text\n${stream.trimEnd()}\n\`\`\``);
  });
});

describe("the component's requests and parsers agree with the schema", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(bodies.filter((entry) => entry.def === "eventsPage"))(
    "the probe reads run_id and status from $key",
    async ({ answer }) => {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(answer.body), { status: 200 }));
      const page = answer.body as { run_id: string; status: string };
      const probe = await new DetachedRuns(
        URL_,
        () => ({}),
        () => undefined,
      ).probe("t1");
      expect(probe).toEqual({ runId: page.run_id, status: page.status });
    },
  );

  it("the probe reads a recorded 404 as no run", async () => {
    const never = detached.probeNeverRan;
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(never.body), { status: 404 }));
    expect(
      await new DetachedRuns(
        URL_,
        () => ({}),
        () => undefined,
      ).probe("t-never"),
    ).toBeNull();
  });

  it.each(bodies.filter((entry) => entry.def === "taskRefusal"))(
    "a control refused as $key reads its reason",
    async ({ answer }) => {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify(answer.body), { status: answer.status }),
      );
      const controls = TaskControls.from(
        URL_,
        () => ({}),
        () => undefined,
      );
      const result = await controls?.send("t1", "task-1", { kind: "steer", message: "x" });
      const { reason } = answer.body as { reason: string };
      expect(result).toEqual({ ok: false, status: answer.status, reason });
    },
  );

  it.each([
    ["steered", tasks.steered],
    ["answered", tasks.answered],
    ["cancelForced", tasks.cancelForced],
  ] as const)("a control acknowledged as %s is accepted", async (_, answer) => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(answer.body), { status: answer.status }),
    );
    const controls = TaskControls.from(
      URL_,
      () => ({}),
      () => undefined,
    );
    expect(await controls?.send("t1", "task-1", { kind: "cancel", force: true })).toEqual({
      ok: true,
    });
  });

  it.each([
    ["taskSteer", { kind: "steer", message: "Only 2024." }],
    ["taskAnswer", { kind: "answer", questionId: "q-1", answer: "2024" }],
    ["taskCancel", { kind: "cancel", force: false }],
  ] as const satisfies readonly (readonly [Def, TaskControlAction])[])(
    "the component sends a %s body the schema accepts",
    async (def, action) => {
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }));
      await TaskControls.from(
        URL_,
        () => ({}),
        () => undefined,
      )?.send("t1", "task-1", action);
      const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect(check(def, JSON.parse(String(init.body)))).toBeNull();
    },
  );
});
