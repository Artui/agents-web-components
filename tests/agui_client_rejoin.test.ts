/**
 * What the history holds once a run is joined, over the real `HttpAgent`: the client merges a
 * snapshot into the messages it has, which the fake agent does not. The streams are django-ag-ui
 * 0.128.0's, recorded by `scripts/record_rejoin_fixture.py`.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgUiClient, type AgUiClientHandlers } from "../src/core/agui_client.js";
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
function lost(head: string): Response {
  const chunks = [new TextEncoder().encode(head)];
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk === undefined) {
        controller.error(new TypeError("network error"));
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
  const saves: string[][] = [];
  const reported: string[] = [];
  const snapshots: boolean[] = [];
  const agent = new DetachedHttpAgent({
    url: "/agent/",
    threadId: "t-second",
    initialMessages: [...messages],
    eventsUrl: "/agent/threads/t-second/events/",
    fetch: async (_url, init) => {
      const answer = answers.shift();
      if (answer === undefined) {
        throw new Error("no answer queued");
      }
      return answer(init);
    },
  });
  const handlers: AgUiClientHandlers = {
    onRunStart: () => {},
    onMessagesSnapshot: (_messages, authoritative) => snapshots.push(authoritative),
    onCustomEvent: () => {},
    onTextDelta: () => {},
    onTextEnd: () => {},
    onToolCall: () => {},
    onToolResult: () => {},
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
    onPersist: (saved) => saves.push(ids(saved)),
  });
  return { agent, client, saves, reported, snapshots };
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
