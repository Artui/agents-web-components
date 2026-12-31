/**
 * What the history holds once a run is joined, over the real `HttpAgent`: the client merges a
 * snapshot into the messages it has, which the fake agent does not. The streams are django-ag-ui
 * 0.130.0's, recorded by `scripts/record_rejoin_fixture.py`.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AgUiClient,
  type AgUiClientConfig,
  type AgUiClientHandlers,
} from "../src/core/agui_client.js";
import { DetachedHttpAgent } from "../src/core/detached_http_agent.js";
import recorded from "./fixtures/rejoin.json";
import { json, type Live, live, sse } from "./helpers/detached_server.js";

type Answer = (init: RequestInit | undefined) => Response | Promise<Response>;

const { secondTurn } = recorded;
/** The messages of the replayed run, which the snapshot does not list. */
const REPLAYED = ["id-11", "id-12"];
const HELD = [
  "u-t-second-1",
  "id-6",
  "id-7",
  "id-8",
  "chart-sales",
  "id-9",
  "id-10",
  "u-t-second-2",
  ...REPLAYED,
];

afterEach(() => {
  vi.restoreAllMocks();
});

function user(id: string, content: string): Message {
  return { id, role: "user", content };
}

function ids(messages: readonly Message[]): string[] {
  return messages.map(({ id }) => id);
}

function textOf(messages: readonly Message[], id: string): unknown {
  return messages.find((message) => message.id === id)?.content;
}

/** The events of a recorded stream, and a stream of events. */
function eventsOf(stream: string): Record<string, unknown>[] {
  return stream
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>);
}

function streamOf(events: readonly Record<string, unknown>[]): string {
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
}

/** A stream whose connection is lost once `head` was read. */
function lost(head: string, cause: Error = new TypeError("network error")): Response {
  const chunks = [new TextEncoder().encode(head)];
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk === undefined) {
        controller.error(cause);
      } else {
        controller.enqueue(chunk);
      }
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const SNAPSHOT_IDS = ids(
  eventsOf(secondTurn.replay).find(({ type }) => type === "MESSAGES_SNAPSHOT")?.[
    "messages"
  ] as Message[],
);

const WITHOUT_SNAPSHOT = eventsOf(secondTurn.replay).filter(
  ({ type }) => type !== "MESSAGES_SNAPSHOT",
);

/** A client whose requests are answered in turn, and everything it saved and reported. */
function clientWith(messages: readonly Message[], ...answers: Answer[]) {
  return configuredClient({}, messages, ...answers);
}

function configuredClient(
  config: Partial<AgUiClientConfig>,
  messages: readonly Message[],
  ...answers: Answer[]
) {
  const saves: string[][] = [];
  const reported: string[] = [];
  const snapshots: boolean[] = [];
  const handedBack: unknown[] = [];
  const drawn: unknown[][] = [];
  const settled: string[] = [];
  const asked: { url: string; body: Record<string, unknown> | null }[] = [];
  const agent = new DetachedHttpAgent({
    url: "/agent/",
    threadId: "t-second",
    initialMessages: [...messages],
    eventsUrl: "/agent/threads/t-second/events/",
    fetch: async (url, init) => {
      const body = init?.body;
      asked.push({ url: String(url), body: body ? JSON.parse(String(body)) : null });
      const answer = answers.shift();
      if (answer === undefined) {
        throw new Error("no answer queued");
      }
      return answer(init);
    },
  });
  const handlers: AgUiClientHandlers = {
    onRunStart: () => {},
    onMessagesSnapshot: (messages, authoritative) => {
      snapshots.push(authoritative);
      drawn.push(messages.flatMap((message) => (message.role === "tool" ? [message.content] : [])));
    },
    onTurnRefused: (...turn) => handedBack.push(turn),
    onCustomEvent: () => {},
    onTextDelta: () => {},
    onTextEnd: () => {},
    onToolCall: () => {},
    onToolResult: (_toolCallId, content) => settled.push(content),
    onActivity: () => {},
    onActivityChanged: () => {},
    onReasoningStart: () => {},
    onReasoningDelta: () => {},
    onReasoningEnd: () => {},
    onSubAgentStarted: () => {},
    onSubAgentFinished: () => {},
    onSubAgentError: () => {},
    onRunEnd: () => {},
    onError: (message) => reported.push(message),
    onCancelled: () => reported.push("cancelled"),
    onSettled: () => {},
  };
  const client = new AgUiClient({
    agent,
    handlers,
    ...config,
    onPersist: (saved) => saves.push(ids(saved)),
  });
  return { agent, client, handlers, saves, reported, snapshots, handedBack, drawn, settled, asked };
}

/** A page that streamed the first turn, then left the second mid-answer, about to join it. */
async function leftMidAnswer(...answers: Answer[]) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const page = clientWith(
    [user("u-t-second-1", "Draw it")],
    () => sse(secondTurn.drew),
    () => sse(secondTurn.live),
    ...answers,
  );
  await page.client.resume();
  page.agent.addMessage(user("u-t-second-2", "Tell me the rest"));
  await page.client.resume();
  expect(ids(page.client.messages)).toEqual(HELD);
  page.saves.length = 0;
  page.reported.length = 0;
  return page;
}

describe("the history of a joined run", () => {
  it.each(["replay", "ended"] as const)("starts over from the snapshot (%s)", async (stream) => {
    const { client, saves, reported } = await leftMidAnswer(() => sse(secondTurn[stream]));
    await client.reattach();

    const whole = [...SNAPSHOT_IDS, ...REPLAYED];
    expect(ids(client.messages)).toEqual(whole);
    expect(ids(client.messages)).toEqual(ids(secondTurn.stored as Message[]));
    expect(textOf(client.messages, "id-12")).toBe("partial answer and the rest");
    expect(saves).toEqual([whole]);
    expect(reported).toEqual([]);
  });

  it("is in the thread's order when this page held only part of the thread", async () => {
    const { client } = clientWith(
      [user("u-t-second-1", "Draw it"), user("u-t-second-2", "Tell me the rest")],
      () => sse(secondTurn.replay),
    );
    await client.reattach();

    expect(ids(client.messages)).toEqual([...SNAPSHOT_IDS, ...REPLAYED]);
  });

  it("is kept until the snapshot, whoever reads it", async () => {
    let stream: Live | undefined;
    const { client, saves } = await leftMidAnswer((init) => {
      stream = live(init, "");
      return stream.response;
    });
    const joined = client.reattach();
    await vi.waitFor(() => expect(stream).toBeDefined());
    expect(ids(client.messages)).toEqual(HELD);

    const [start, ...rest] = eventsOf(secondTurn.replay);
    stream?.push(streamOf(start === undefined ? [] : [start]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ids(client.messages)).toEqual(HELD);
    expect(saves).toEqual([]);

    stream?.push(streamOf(rest));
    stream?.end();
    await joined;
    expect(ids(client.messages)).toEqual([...SNAPSHOT_IDS, ...REPLAYED]);
  });
});

it("a joined run's replay is a round, and the limit is reported at its end", async () => {
  const limits: number[] = [];
  const calls = WITHOUT_SNAPSHOT.slice(0, 1).concat(
    { type: "TOOL_CALL_START", toolCallId: "page-1", toolCallName: "fill_field" },
    { type: "TOOL_CALL_END", toolCallId: "page-1" },
    WITHOUT_SNAPSHOT.slice(-1),
  );
  const { client, handlers } = configuredClient(
    { executeTool: async () => ({ content: "ok" }), maxToolRounds: 1 },
    [user("u-t-second-1", "Draw it")],
    () => sse(streamOf(calls)),
  );
  handlers.onRoundLimit = (limit) => limits.push(limit);
  await client.reattach();

  expect(limits).toEqual([1]);
});

describe("the history when a replay has no opening snapshot", () => {
  it("is kept, and the run is written into it", async () => {
    const { client, saves } = await leftMidAnswer(() => sse(streamOf(WITHOUT_SNAPSHOT)));
    await client.reattach();

    expect(ids(client.messages)).toEqual(HELD);
    expect(saves).toEqual([HELD]);
  });

  it("takes the turn the run's start names", async () => {
    const [start, ...rest] = WITHOUT_SNAPSHOT;
    const messages = [user("u-elsewhere", "Asked in another tab")];
    const input = { threadId: "t-second", runId: "r", messages, tools: [], context: [] };
    const { client } = clientWith([user("u-t-second-1", "Draw it")], () =>
      sse(streamOf([{ ...start, input }, ...rest])),
    );
    await client.reattach();

    expect(ids(client.messages)).toEqual(["u-t-second-1", "u-elsewhere", ...REPLAYED]);
  });

  it.each<[string, Record<string, unknown>[]]>([
    ["text", eventsOf(secondTurn.replay).filter(({ messageId }) => messageId === "id-12")],
    ["thought", eventsOf(secondTurn.replay).filter(({ messageId }) => messageId === "id-11")],
    ["call", eventsOf(secondTurn.drew).filter(({ type }) => String(type).startsWith("TOOL_CALL"))],
    ["chart", eventsOf(secondTurn.drew).filter(({ type }) => type === "ACTIVITY_SNAPSHOT")],
  ])("is kept when a snapshot of the run's own follows its %s", async (_, wrote) => {
    const own = { type: "MESSAGES_SNAPSHOT", messages: [user("u-t-second-1", "Draw it")] };
    const [start, end] = [WITHOUT_SNAPSHOT.at(0), WITHOUT_SNAPSHOT.at(-1)];
    const { client, snapshots } = await leftMidAnswer(() =>
      sse(streamOf([{ ...start }, ...wrote, own, { ...end }])),
    );
    await client.reattach();

    expect(wrote).not.toEqual([]);
    expect(snapshots).toEqual([true]);
    expect(ids(client.messages)).toContain("chart-sales");
  });
});

it("the history is not started over by the snapshot that opens an ordinary run", async () => {
  const { client, snapshots } = await leftMidAnswer(() => sse(secondTurn.replay));
  await client.resume();

  expect(snapshots).toEqual([false]);
  expect(ids(client.messages)).toContain("chart-sales");
});

describe("the history when joining fails", () => {
  const start = streamOf(eventsOf(secondTurn.replay).slice(0, 1));
  const malformed = streamOf([{ type: "MESSAGES_SNAPSHOT", messages: "none" }]);

  it.each<[string, Answer]>([
    ["is refused", () => json(503, { error: "down" })],
    ["finds the thread has no run", () => json(404, recorded.neverRan.body)],
    ["never reaches the server", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["finds a run that logged nothing", () => sse(recorded.logless)],
    ["is answered with nothing", () => sse("")],
    ["is cut off before the snapshot", () => lost(start)],
    ["is sent a snapshot that is not one", () => sse(start + malformed)],
  ])("is kept when it %s", async (_, answer) => {
    const { client, saves, reported } = await leftMidAnswer(answer);
    await client.reattach();

    expect(reported).toHaveLength(1);
    expect(ids(client.messages)).toEqual(HELD);
    expect(textOf(client.messages, "id-12")).toBe("partial answer");
    for (const saved of saves) {
      expect(saved).toEqual(HELD);
    }
  });

  it.each([
    ["before any event", ""],
    ["before the snapshot", start],
  ])("is kept and saved by a Stop %s", async (_, head) => {
    let asked = false;
    const { client, saves, reported } = await leftMidAnswer((init) => {
      asked = true;
      return live(init, head).response;
    });
    const joined = client.reattach();
    await vi.waitFor(() => expect(asked).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    client.cancel();
    await joined;

    expect(reported).toEqual(["cancelled"]);
    expect(ids(client.messages)).toEqual(HELD);
    expect(saves.length).toBeGreaterThan(0);
    for (const saved of saves) {
      expect(saved).toEqual(HELD);
    }
  });

  it("is what was replayed, as the screen is, when it fails after the snapshot", async () => {
    const events = eventsOf(secondTurn.replay);
    const cut = events.findIndex(({ type }) => type === "TEXT_MESSAGE_CONTENT");
    const { client, reported } = await leftMidAnswer(() =>
      lost(streamOf(events.slice(0, cut + 1))),
    );
    await client.reattach();

    expect(reported).toEqual(["network error"]);
    expect(ids(client.messages)).toEqual([...SNAPSHOT_IDS, ...REPLAYED]);
  });

  it("is what was replayed when the run itself failed", async () => {
    const { client, reported } = clientWith([], () => sse(recorded.failed.replay));
    await client.reattach();

    expect(reported).toEqual(["The run failed. The failure has been recorded."]);
    expect(textOf(client.messages, "id-26")).toBe("partial answer");
  });
});

describe("a question asked again and refused because a run holds the thread", () => {
  const busy = () => json(409, { error: "busy", thread_id: "t-second", run_id: "t-second-2" });
  const asked = user("u-asked", "Which one?");
  const snapshot = eventsOf(secondTurn.replay).find(({ type }) => type === "MESSAGES_SNAPSHOT");
  const holding = {
    ...snapshot,
    messages: [asked, ...((snapshot?.["messages"] ?? []) as Message[])],
  };

  function detachingClient(messages: readonly Message[], ...answers: Answer[]) {
    const executeTool = () => Promise.resolve({ content: "done" });
    return configuredClient({ detach: () => true, executeTool }, messages, ...answers);
  }

  function heldReplay(): string {
    return streamOf(
      eventsOf(secondTurn.replay).map((event) =>
        event["type"] === "MESSAGES_SNAPSHOT" ? holding : event,
      ),
    );
  }

  it("is handed back once, out of the history, when the snapshot lacks it", async () => {
    const { client, handedBack, reported } = detachingClient([asked], busy, () =>
      sse(secondTurn.replay),
    );

    await client.resume();

    expect(handedBack).toEqual([["Which one?", [], []]]);
    expect(ids(client.messages)).toEqual([...SNAPSHOT_IDS, ...REPLAYED]);
    expect(reported).toEqual([]);
  });

  it("is kept after the snapshot, and not handed back, when drawing that stops the run", async () => {
    const { client, handlers, handedBack, saves, reported } = detachingClient(
      [user("u-t-second-1", "Draw it"), asked],
      busy,
      (init) => live(init, streamOf(eventsOf(secondTurn.replay).slice(0, 2))).response,
    );
    const redrawn: string[][] = [];
    handlers.onMessagesSnapshot = (messages) => {
      redrawn.push(ids(messages));
      client.cancel();
    };

    await client.resume();

    expect(redrawn).toEqual([SNAPSHOT_IDS, [...SNAPSHOT_IDS, "u-asked"]]);
    expect(saves.at(-1)).toEqual([...SNAPSHOT_IDS, "u-asked"]);
    expect(handedBack).toEqual([]);
    expect(reported).toEqual(["cancelled"]);
  });

  it("is not handed back when the snapshot holds it", async () => {
    const { client, handedBack } = detachingClient([asked], busy, () => sse(heldReplay()));

    await client.resume();

    expect(handedBack).toEqual([]);
    expect(ids(client.messages)).toEqual(["u-asked", ...SNAPSHOT_IDS, ...REPLAYED]);
  });

  it("stays in the history when the replay has no snapshot", async () => {
    const { client, handedBack } = detachingClient([asked], busy, () =>
      sse(streamOf(WITHOUT_SNAPSHOT)),
    );

    await client.resume();

    expect(handedBack).toEqual([]);
    expect(ids(client.messages)).toEqual(["u-asked", ...REPLAYED]);
  });

  it("leaves the history when the snapshot comes after the run's first messages", async () => {
    const late = [...WITHOUT_SNAPSHOT.slice(0, -1), snapshot ?? {}, ...WITHOUT_SNAPSHOT.slice(-1)];
    const { client, handedBack } = detachingClient([asked], busy, () => sse(streamOf(late)));

    await client.resume();

    expect(handedBack).toHaveLength(1);
    expect(ids(client.messages)).not.toContain("u-asked");
  });

  it("is handed back by the opening snapshot alone, not by a later one", async () => {
    const [started = {}, , ...events] = eventsOf(secondTurn.replay);
    const twice = [started, holding, ...events.slice(0, -1), snapshot ?? {}, ...events.slice(-1)];
    const { client, handedBack, snapshots } = detachingClient([asked], busy, () =>
      sse(streamOf(twice)),
    );

    await client.resume();

    expect(snapshots).toEqual([true, false]);
    expect(handedBack).toEqual([]);
  });

  it("is not handed back when a later round is the one refused", async () => {
    const called = eventsOf(secondTurn.drew).filter(
      ({ type, toolCallId }) =>
        ["RUN_STARTED", "RUN_FINISHED"].includes(String(type)) ||
        (toolCallId === "call-draw" && type !== "TOOL_CALL_RESULT"),
    );
    const { client, handedBack } = detachingClient(
      [asked],
      () => sse(streamOf(called)),
      busy,
      () => sse(heldReplay()),
    );

    await client.resume();

    expect(client.messages.at(-1)?.id).toBe(REPLAYED.at(-1));
    expect(handedBack).toEqual([]);
  });

  it("hands nothing back when what was refused is a call's result", async () => {
    const { client, handedBack, reported } = detachingClient([asked], busy, () =>
      sse(secondTurn.replay),
    );
    client.addToolResult("call-nav", "landed");

    await client.resume();

    expect(ids(client.messages)).toEqual([...SNAPSHOT_IDS, ...REPLAYED]);
    expect(handedBack).toEqual([]);
    expect(reported).toEqual([]);
  });
});

describe("the result of a page tool whose request is refused because a run holds the thread", () => {
  const busy = () => json(409, { error: "busy", thread_id: "t-second", run_id: "t-second-2" });
  const CALL = "call-pick";
  const RESULT = { role: "tool", toolCallId: CALL, content: "picked" };
  const ran = (runId: string, ...events: Record<string, unknown>[]) =>
    streamOf([
      { type: "RUN_STARTED", threadId: "t-second", runId },
      ...events,
      { type: "RUN_FINISHED", threadId: "t-second", runId },
    ]);
  const called = ran(
    "r1",
    { type: "TOOL_CALL_START", toolCallId: CALL, toolCallName: "pick", parentMessageId: "m-call" },
    { type: "TOOL_CALL_END", toolCallId: CALL },
  );
  const calling = (id: string, callId: string): Message => ({
    id,
    role: "assistant",
    toolCalls: [{ id: callId, type: "function", function: { name: "pick", arguments: "{}" } }],
  });
  const answered = (toolCallId: string, outcome?: string): Message => ({
    id: `server-${toolCallId}`,
    role: "tool",
    content: "as the server has it",
    toolCallId,
    ...(outcome === undefined ? {} : { metadata: { outcome } }),
  });
  const snapshotOf = (...messages: Message[]) => ({ type: "MESSAGES_SNAPSHOT", messages });
  const theirs = user("u-theirs", "Another tab's question");

  /** A question sent, its tool run, and the round carrying the result refused; then `replay`. */
  async function refused(replay: string, ...answers: Answer[]) {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let runs = 0;
    const executeTool = () => {
      runs += 1;
      return Promise.resolve({ content: runs === 1 ? "picked" : "picked again" });
    };
    const page = configuredClient(
      { detach: () => true, executeTool },
      [],
      () => sse(called),
      busy,
      () => sse(replay),
      ...answers,
    );
    await page.client.send("Pick one");
    return page;
  }

  function resultsIn(messages: readonly Message[]): Message[] {
    return messages.filter(({ role }) => role === "tool");
  }

  it("is kept after the call the snapshot leaves open, and saved", async () => {
    const { client, saves, handedBack } = await refused(
      ran("r2", snapshotOf(calling("m-call", CALL), theirs)),
    );

    expect(client.messages).toMatchObject([{ id: "m-call" }, RESULT, { id: "u-theirs" }]);
    expect(saves.at(-1)).toEqual(ids(client.messages));
    expect(handedBack).toHaveLength(1);
  });

  it("stays with its question, which is not handed back, when the replay has no snapshot", async () => {
    const { client, handedBack } = await refused(ran("r2"));

    expect(client.messages).toMatchObject([{ content: "Pick one" }, { id: "m-call" }, RESULT]);
    expect(handedBack).toEqual([]);
  });

  it("takes the place of the not-finished one another tab sent for the call", async () => {
    const { client } = await refused(
      ran("r2", snapshotOf(calling("m-call", CALL), answered(CALL, "interrupted"), theirs)),
    );

    expect(client.messages).toMatchObject([{ id: "m-call" }, RESULT, { id: "u-theirs" }]);
  });

  it("gives way to a result the server has", async () => {
    const { client } = await refused(
      ran("r2", snapshotOf(calling("m-call", CALL), answered(CALL))),
    );

    expect(resultsIn(client.messages)).toEqual([answered(CALL)]);
  });

  const replayed = [
    { type: "TOOL_CALL_START", toolCallId: CALL, toolCallName: "pick", parentMessageId: "m-call" },
    { type: "TOOL_CALL_END", toolCallId: CALL },
  ];
  const resultEvent = (outcome?: string) => ({
    type: "TOOL_CALL_RESULT",
    toolCallId: CALL,
    messageId: `server-${CALL}`,
    role: "tool",
    content: "as the server has it",
    ...(outcome === undefined ? {} : { metadata: { outcome } }),
  });

  /** The request after `replay`: what it posts, and what the page then holds and saved. */
  async function afterwards(replay: string) {
    let posted: Message[] = [];
    const next: Answer = (init) => {
      posted = (JSON.parse(String(init?.body)) as { messages: Message[] }).messages;
      return sse(ran("r3"));
    };
    const page = await refused(replay, next);
    if (posted.length === 0) {
      await page.client.send("And then?");
    }
    return { ...page, posted };
  }

  it.each([
    ["a result the server streams", resultEvent(), "as the server has it"],
    ["not a not-finished one it streams", resultEvent("interrupted"), "picked"],
  ])("gives one result for the call: %s", async (_name, event, content) => {
    const snapshot = snapshotOf(calling("m-call", CALL), theirs);
    const { client, saves, posted } = await afterwards(ran("r2", snapshot, event));

    const thread = [{ id: "m-call" }, { ...RESULT, content }, { id: "u-theirs" }];
    expect(client.messages).toMatchObject([...thread, { content: "And then?" }]);
    expect(posted).toMatchObject([...thread, { content: "And then?" }]);
    expect(saves.at(-1)).toEqual(ids(client.messages));
  });

  it("does not draw the thread again for the one streamed, over what is on screen since", async () => {
    const snapshot = snapshotOf(calling("m-call", CALL), theirs);
    const { drawn, settled } = await refused(ran("r2", snapshot, resultEvent()));

    expect(drawn).toEqual([["picked"]]);
    expect(settled).toEqual(["as the server has it"]);
  });

  it("keeps what is drawn when the one streamed is not finished", async () => {
    const snapshot = snapshotOf(calling("m-call", CALL), theirs);
    const { drawn, settled } = await refused(ran("r2", snapshot, resultEvent("interrupted")));

    expect(drawn).toEqual([["picked"]]);
    expect(settled).toEqual([]);
  });

  it("takes a not-finished one streamed for a call this page did not run", async () => {
    const snapshot = snapshotOf(calling("m-call", CALL), calling("m-other", "call-other"));
    const event = { ...resultEvent("interrupted"), toolCallId: "call-other" };
    const { client, settled } = await refused(ran("r2", snapshot, event));

    expect(resultsIn(client.messages)).toMatchObject([RESULT, { toolCallId: "call-other" }]);
    expect(settled).toEqual(["as the server has it"]);
  });

  it.each([
    ["by the replayed call", []],
    ["after a not-finished one the server streams", [resultEvent("interrupted")]],
  ])("gives way to the tool run again %s", async (_name, events) => {
    const asked = user("u-asked", "Pick one");
    const after = snapshotOf(asked, calling("m-call", CALL), theirs);
    const { client, saves, posted, settled } = await afterwards(
      ran("r1", snapshotOf(asked), ...replayed, after, ...events),
    );

    const again = { ...RESULT, content: "picked again" };
    const thread = [{ id: "u-asked" }, { id: "m-call" }, again, { id: "u-theirs" }];
    expect(posted).toMatchObject(thread);
    expect(client.messages).toMatchObject(thread);
    expect(saves.at(-1)).toEqual(ids(client.messages));
    expect(settled).toEqual([]);
  });

  it("leaves the other calls of the snapshot as they are", async () => {
    const others = [calling("m-other", "call-other"), answered("call-other", "interrupted")];
    const open = calling("m-open", "call-open");
    const { client } = await refused(
      ran("r2", snapshotOf(...others, calling("m-call", CALL), theirs, open)),
    );

    expect(client.messages).toMatchObject([
      ...others,
      { id: "m-call" },
      RESULT,
      { id: "u-theirs" },
      { id: "m-open" },
    ]);
  });

  it("is kept by a later snapshot of the joined run too", async () => {
    const snapshot = snapshotOf(calling("m-call", CALL), theirs);
    const { client } = await refused(ran("r2", snapshot, snapshot));

    expect(resultsIn(client.messages)).toMatchObject([RESULT]);
  });

  it("is kept when the run joined after a refused next question lacks it too", async () => {
    const replay = ran("r2", snapshotOf(calling("m-call", CALL), theirs));
    const again = () => json(409, { error: "busy", thread_id: "t-second", run_id: "t-second-3" });
    const { client } = await refused(replay, again, () => sse(replay));
    await client.send("And then?");

    expect(resultsIn(client.messages)).toMatchObject([RESULT]);
  });

  it("is the server's to state once a run was started with it", async () => {
    const replay = ran("r2", snapshotOf(calling("m-call", CALL), theirs));
    const { client } = await refused(
      replay,
      () => sse(ran("r3")),
      () => sse(replay),
    );
    await client.send("And then?");
    expect(resultsIn(client.messages)).toMatchObject([RESULT]);
    await client.reattach();

    expect(resultsIn(client.messages)).toEqual([]);
  });

  it("is kept when a page load gave it, for a call that left the page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { client } = configuredClient(
      { detach: () => true },
      [calling("m-call", CALL)],
      busy,
      () => sse(ran("r2", snapshotOf(calling("m-call", CALL), theirs))),
    );
    client.addToolResult(CALL, "picked");
    await client.resume();

    expect(resultsIn(client.messages)).toMatchObject([RESULT]);
  });
});

describe("a round refused by the very run this page has streamed to its end", () => {
  const POST = "/agent/";
  const JOIN = "/agent/threads/t-second/events/?after=0";
  const refusedBy = (runId: string) => () =>
    json(409, { error: "the thread is busy", thread_id: "t-second", run_id: runId });
  const run = (runId: string, ...events: Record<string, unknown>[]) => {
    const ends = events.some(({ type }) => type === "RUN_FINISHED");
    return streamOf([
      { type: "RUN_STARTED", threadId: "t-second", runId },
      ...events,
      ...(ends ? [] : [{ type: "RUN_FINISHED", threadId: "t-second", runId }]),
    ]);
  };
  const call = [
    { type: "TOOL_CALL_START", toolCallId: "call-1", toolCallName: "pick", parentMessageId: "m-1" },
    { type: "TOOL_CALL_END", toolCallId: "call-1" },
  ];
  const picked = { role: "tool", toolCallId: "call-1", content: "picked" };
  /** The run that calls the page's tool: streamed to a start, replayed to a join. */
  const calls: Answer = () => sse(run("r1", ...call));
  const callsOrGoesOn: Answer = (init) =>
    init?.method === "POST" ? sse(run("r2")) : sse(run("r1", ...call));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function paging(config: Partial<AgUiClientConfig>, ...answers: Answer[]) {
    const executeTool = vi.fn(() => Promise.resolve({ content: "picked" }));
    const page = configuredClient(
      { detach: () => true, executeTool, ...config },
      [user("u-1", "Pick one")],
      ...answers,
    );
    return { ...page, executeTool };
  }

  /** `sending` to its end, past any wait for the server to let go of the thread. */
  async function through(sending: Promise<void>): Promise<void> {
    await vi.advanceTimersByTimeAsync(2000);
    await sending;
  }

  it("is posted again with the tool's result, the tool run once and nothing joined", async () => {
    const { client, asked, executeTool, reported, snapshots } = paging(
      {},
      calls,
      refusedBy("r1"),
      callsOrGoesOn,
      callsOrGoesOn,
    );
    await through(client.resume());

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(asked.map(({ url }) => url)).toEqual([POST, POST, POST]);
    expect(asked[2]?.body?.["messages"]).toMatchObject([{ id: "u-1" }, { id: "m-1" }, picked]);
    expect(asked[2]?.body?.["messages"]).toEqual(asked[1]?.body?.["messages"]);
    expect(snapshots).toEqual([]);
    expect(reported).toEqual([]);
  });

  it("is an error once the server refuses it a second time, and is not posted again", async () => {
    const { client, asked, executeTool, reported } = paging(
      {},
      calls,
      ...Array.from({ length: 6 }, () => refusedBy("r1")),
    );
    await through(client.resume());

    expect(asked.map(({ url }) => url)).toEqual([POST, POST, POST]);
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(reported).toEqual([expect.stringContaining("the thread is busy")]);
    expect(client.messages).toMatchObject([{ id: "u-1" }, { id: "m-1" }, picked]);
  });

  it("joins the run at once when the refusal names another", async () => {
    const { client, asked, executeTool, reported } = paging({}, calls, refusedBy("r9"), () =>
      sse(run("r9")),
    );
    await client.resume();

    expect(asked.map(({ url }) => url)).toEqual([POST, POST, JOIN]);
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(reported).toEqual([]);
  });

  it("joins the other run that took the thread while it waited", async () => {
    const { client, asked, reported } = paging({}, calls, refusedBy("r1"), refusedBy("r9"), () =>
      sse(run("r9")),
    );
    await through(client.resume());

    expect(asked.map(({ url }) => url)).toEqual([POST, POST, POST, JOIN]);
    expect(reported).toEqual([]);
  });

  it("is not posted again when a Stop comes while it waits", async () => {
    const { client, asked, reported } = paging({}, calls, refusedBy("r1"), callsOrGoesOn);
    const resumed = client.resume();
    await vi.advanceTimersByTimeAsync(100);
    client.cancel();
    // At once, not at the end of the wait: the page may already be starting something else.
    await vi.advanceTimersByTimeAsync(0);
    expect(reported).toEqual(["cancelled"]);
    await through(resumed);

    expect(asked.map(({ url }) => url)).toEqual([POST, POST]);
    expect(reported).toEqual(["cancelled"]);
  });

  it("is posted again after a joined run called the tool", async () => {
    const { client, asked, executeTool, reported } = paging(
      {},
      calls,
      refusedBy("r1"),
      callsOrGoesOn,
    );
    await through(client.reattach());

    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(asked.map(({ url }) => url)).toEqual([JOIN, POST, POST]);
    expect(asked[2]?.body?.["messages"]).toEqual(asked[1]?.body?.["messages"]);
    expect(reported).toEqual([]);
  });

  it("carries the same answer to an approval", async () => {
    const outcome = { type: "interrupt", interrupts: [{ id: "int-1", reason: "approval" }] };
    const asks = { type: "RUN_FINISHED", threadId: "t-second", runId: "r1", outcome };
    const resolveInterrupts = vi.fn(() =>
      Promise.resolve({ "int-1": { status: "resolved" as const, payload: { approved: true } } }),
    );
    const { client, asked, reported } = paging(
      { resolveInterrupts },
      () => sse(run("r1", asks)),
      refusedBy("r1"),
      (init) => sse(init?.method === "POST" ? run("r2") : run("r1", asks)),
      () => sse(run("r3")),
    );
    await through(client.resume());

    expect(resolveInterrupts).toHaveBeenCalledTimes(1);
    expect(asked.map(({ url }) => url)).toEqual([POST, POST, POST]);
    expect(asked[2]?.body?.["resume"]).toMatchObject([{ interruptId: "int-1" }]);
    expect(asked[2]?.body?.["resume"]).toEqual(asked[1]?.body?.["resume"]);
    expect(reported).toEqual([]);
  });

  it("joins that run when this page lost its stream before the end", async () => {
    const { client, asked } = paging(
      {},
      () => lost(streamOf([{ type: "RUN_STARTED", threadId: "t-second", runId: "r1" }])),
      refusedBy("r1"),
      () => sse(run("r1")),
    );
    await client.resume();
    await client.resume();

    expect(asked.map(({ url }) => url)).toEqual([POST, POST, JOIN]);
  });

  it("does not join again a run whose replay was cut off", async () => {
    const { client, asked } = paging(
      {},
      refusedBy("r9"),
      () => lost(streamOf([{ type: "RUN_STARTED", threadId: "t-second", runId: "r9" }])),
      ...Array.from({ length: 4 }, () => refusedBy("r9")),
    );
    await client.resume();
    await through(client.resume());

    expect(asked.map(({ url }) => url)).toEqual([POST, JOIN, POST, POST]);
  });

  it("is an error at once for a chat that does not ask to detach", async () => {
    const { client, asked, reported } = paging(
      { detach: () => false },
      calls,
      refusedBy("r1"),
      callsOrGoesOn,
    );
    await client.resume();

    expect(asked.map(({ url }) => url)).toEqual([POST, POST]);
    expect(reported).toEqual([expect.stringContaining("the thread is busy")]);
  });

  describe("when that end was an error", () => {
    const started = streamOf([{ type: "RUN_STARTED", threadId: "t-second", runId: "r1" }]);
    const failed = started + streamOf([{ type: "RUN_ERROR", message: "the model gave up" }]);
    const answer = run(
      "r2",
      { type: "TEXT_MESSAGE_START", messageId: "m-2", role: "assistant" },
      { type: "TEXT_MESSAGE_CONTENT", messageId: "m-2", delta: "Here it is." },
      { type: "TEXT_MESSAGE_END", messageId: "m-2" },
    );
    /** The answer to a request that starts a run, and the failed run again to a join. */
    const answersOrFails: Answer = (init) => sse(init?.method === "POST" ? answer : failed);

    it.each<[string, (client: AgUiClient) => Promise<void>, string]>([
      ["streamed", (client) => client.resume(), POST],
      ["joined", (client) => client.reattach(), JOIN],
    ])(
      "is not joined again after it was %s: the error shows once and the message is answered",
      async (_how, read, first) => {
        const { client, asked, reported, handedBack } = paging(
          {},
          () => sse(failed),
          refusedBy("r1"),
          answersOrFails,
          answersOrFails,
        );
        await read(client);
        await through(client.send("Try again"));

        expect(asked.map(({ url }) => url)).toEqual([first, POST, POST]);
        expect(asked[2]?.body?.["messages"]).toEqual(asked[1]?.body?.["messages"]);
        expect(asked[2]?.body?.["messages"]).toContainEqual(
          expect.objectContaining({ role: "user", content: "Try again" }),
        );
        expect(reported).toEqual(["the model gave up"]);
        expect(handedBack).toEqual([]);
        expect(textOf(client.messages, "m-2")).toBe("Here it is.");
      },
    );

    it("is joined when the person stopped it, which says nothing of the server's run", async () => {
      const { client, asked, reported } = paging(
        {},
        (init) => live(init, started).response,
        refusedBy("r1"),
        () => sse(run("r1")),
      );
      const stopped = client.resume();
      await vi.advanceTimersByTimeAsync(10);
      client.cancel();
      await stopped;
      await through(client.resume());

      expect(asked.map(({ url }) => url)).toEqual([POST, POST, JOIN]);
      expect(reported).toEqual(["cancelled"]);
    });

    it("is joined when its request was aborted by something other than a Stop", async () => {
      const { client, asked } = paging(
        {},
        () => lost(started, new DOMException("The operation was aborted.", "AbortError")),
        refusedBy("r1"),
        () => sse(run("r1")),
      );
      await client.resume();
      await through(client.resume());

      expect(asked.map(({ url }) => url)).toEqual([POST, POST, JOIN]);
    });
  });
});

it("a refused question stopped by the save that takes it out is handed back before that save", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const order: string[] = [];
  const page = configuredClient({ detach: () => true }, [], () =>
    json(409, { error: "busy", thread_id: "t-second", run_id: "t-second-2" }),
  );
  page.handlers.onTurnRefused = (content) => order.push(`handed back ${content}`);
  page.saves.push = (...saved) => {
    order.push(`saved ${saved[0]?.length}`);
    if (order.length > 1) {
      page.client.cancel();
    }
    return 0;
  };
  await page.client.send("Which one?");

  expect(order.slice(0, 3)).toEqual(["saved 1", "handed back Which one?", "saved 0"]);
  expect(page.reported).toEqual(["cancelled"]);
});
