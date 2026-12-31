/** {@link AgUiClientConfig.stopping}: a `409` that names a run the host asked the server to stop. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AgUiClient,
  type AgUiClientConfig,
  type AgUiClientHandlers,
} from "../src/core/agui_client.js";
import { DetachedHttpAgent } from "../src/core/detached_http_agent.js";
import { finishedRun, json, sse } from "./helpers/detached_server.js";

const HELD = { error: "the thread has a run in progress", thread_id: "t1", run_id: "r1" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A client on `t1` whose run `r1` was stopped, with what it asked for and what it reported. */
function clientOver(
  answers: (() => Response)[],
  config: Partial<AgUiClientConfig> = {},
  onRunEnd: (client: AgUiClient) => void = () => {},
) {
  const asked: string[] = [];
  const reported: string[] = [];
  const agent = new DetachedHttpAgent({
    url: "/agent/",
    threadId: "t1",
    eventsUrl: "/agent/threads/t1/events/",
    fetch: (url) => {
      asked.push(String(url));
      const answer = answers.shift();
      return answer === undefined
        ? Promise.reject(new Error("no answer queued"))
        : Promise.resolve(answer());
    },
  });
  const told: Partial<AgUiClientHandlers> = {
    onRunEnd: () => onRunEnd(client),
    onError: (message) => void reported.push(message),
    onCancelled: () => void reported.push("cancelled"),
    onTurnRefused: (content) => void reported.push(`refused ${content}`),
    onSettled: () => void reported.push("settled"),
  };
  const handlers = new Proxy(told, {
    get: (table, name) => Reflect.get(table, name) ?? (() => {}),
  }) as AgUiClientHandlers;
  const client: AgUiClient = new AgUiClient({
    agent,
    handlers,
    detach: () => true,
    stopping: (runId) => runId === "r1",
    ...config,
  });
  return { client, asked, reported };
}

describe("a request refused by a run the host is stopping", () => {
  it("is made again until it is taken, and the turn is `waiting` meanwhile", async () => {
    const { client, asked, reported } = clientOver([
      () => json(409, HELD),
      () => sse(finishedRun("r2", "Hello.")),
    ]);
    const sent = client.send("Hi");
    expect(client.waiting).toBeNull();
    await vi.advanceTimersByTimeAsync(100);
    expect(client.waiting).toEqual({ content: "Hi", attachments: [], mentions: [] });
    await vi.advanceTimersByTimeAsync(200);
    await sent;

    expect(client.waiting).toBeNull();
    expect(asked).toEqual(["/agent/", "/agent/"]);
    expect(reported).toEqual(["settled"]);
    expect(client.messages.map(({ content }) => content)).toEqual(["Hi", "Hello."]);
  });

  it("leaves no timer behind a wait that a Stop ended early", async () => {
    const { client, reported } = clientOver([() => json(409, HELD)]);
    const sent = client.send("Hi");
    await vi.advanceTimersByTimeAsync(100);
    client.cancel();
    await sent;

    expect(reported).toEqual(["cancelled", "settled"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not wait when hearing of the refusal is what stopped it", async () => {
    const { client, asked, reported } = clientOver([() => json(409, HELD)], {}, (own) =>
      own.cancel(),
    );
    void client.send("Hi");
    await vi.advanceTimersByTimeAsync(20);

    expect(reported).toEqual(["cancelled", "settled"]);
    expect(asked).toEqual(["/agent/"]);
    expect(client.waiting).toBeNull();
  });

  it("is an error at once for a client that does not ask to detach", async () => {
    const { client, asked, reported } = clientOver([() => json(409, HELD)], {
      detach: () => false,
    });
    void client.send("Hi");
    await vi.advanceTimersByTimeAsync(20);

    expect(asked).toEqual(["/agent/"]);
    expect(reported.at(-1)).toBe("settled");
    expect(reported).toHaveLength(2);
  });

  it("is not made again for a replay, which joins the run rather than starting one", async () => {
    const { client, asked, reported } = clientOver([() => json(409, HELD)]);
    void client.reattach();
    await vi.advanceTimersByTimeAsync(20);

    expect(asked).toEqual(["/agent/threads/t1/events/?after=0"]);
    expect(reported).toHaveLength(2);
  });
});
