import type { Message } from "@ag-ui/core";
import { describe, expect, it, vi } from "vitest";
import { AgUiClient, type AgUiClientHandlers } from "../src/core/agui_client.js";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";

/** Handlers that do nothing: what is under test is where a request goes. */
const handlers = new Proxy({}, { get: () => () => {} }) as AgUiClientHandlers;

const said = (messages: readonly Message[]) => messages.map((message) => message.content);

/** An agent that counts its requests, answering each with `script`. */
function counted(script: (emit: Emit) => void = (emit) => emit.runStarted("r")) {
  const runs = { count: 0 };
  const { agent } = makeFakeAgent({
    script: (emit) => {
      runs.count += 1;
      script(emit);
    },
  });
  return { agent, runs };
}

describe("AgUiClient followUp", () => {
  it("is asked before every request but the first, until it gives an agent", async () => {
    const first = counted();
    const next = counted();
    const followUp = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(next.agent);
    const client = new AgUiClient({ agent: first.agent, handlers, followUp });

    await client.send("one");
    expect(followUp).not.toHaveBeenCalled();
    await client.send("two");
    expect([first.runs.count, next.runs.count]).toEqual([2, 0]);
    await client.send("three");
    await client.send("four");
    expect([first.runs.count, next.runs.count]).toEqual([2, 2]);
    expect(followUp).toHaveBeenCalledTimes(2);
  });

  it("is told the history so far and that a run began", async () => {
    const asked: unknown[] = [];
    const followUp = async (messages: readonly Message[], started: boolean) => {
      asked.push([said(messages), started]);
      return null;
    };
    const client = new AgUiClient({ agent: counted().agent, handlers, followUp });
    await client.send("one");
    await client.send("two");
    expect(asked).toEqual([[["one", "two"], true]]);
  });

  it("is told when no run of the first request began", async () => {
    const started: boolean[] = [];
    const followUp = async (_: readonly Message[], began: boolean) => {
      started.push(began);
      return null;
    };
    const client = new AgUiClient({ agent: counted(() => {}).agent, handlers, followUp });
    await client.send("one");
    await client.send("two");
    expect(started).toEqual([false]);
  });

  it("reports the shared state of the agent it gave", async () => {
    const next = counted((emit) => emit.state({ board: "sprint-13" }));
    const onStateChanged = vi.fn();
    const client = new AgUiClient({
      agent: counted().agent,
      handlers,
      followUp: async () => next.agent,
      onStateChanged,
    });
    await client.send("one");
    await client.send("two");
    expect(onStateChanged).toHaveBeenCalledExactlyOnceWith({ board: "sprint-13" });
  });

  it("sends nothing when stopped while it was asked", async () => {
    const next = counted();
    const client: AgUiClient = new AgUiClient({
      agent: counted().agent,
      handlers,
      followUp: async () => {
        client.cancel();
        return next.agent;
      },
    });
    await client.send("one");
    await client.send("two");
    expect(next.runs.count).toBe(0);
  });

  it("is not waited for once stopped", async () => {
    const onCancelled = vi.fn();
    const getTools = vi.fn(() => []);
    const stoppable = new Proxy({} as AgUiClientHandlers, {
      get: (_, name) => (name === "onCancelled" ? onCancelled : () => {}),
    });
    const client = new AgUiClient({
      agent: counted().agent,
      handlers: stoppable,
      getTools,
      followUp: () => new Promise(() => {}),
    });
    await client.send("one");
    const second = client.send("two");
    await Promise.resolve();
    client.cancel();
    await second;
    expect(onCancelled).toHaveBeenCalledOnce();
    expect(getTools).toHaveBeenCalledOnce();
  });

  it("is not asked to rejoin a run", async () => {
    const followUp = vi.fn(async () => null);
    const { agent } = counted();
    const connectAgent = vi.fn(async () => ({ result: undefined, newMessages: [] }));
    Object.assign(agent, { connectAgent });
    const client = new AgUiClient({ agent, handlers, followUp });
    await client.send("one");
    await client.reattach();
    expect(connectAgent).toHaveBeenCalledOnce();
    expect(followUp).not.toHaveBeenCalled();
  });

  it("is not asked by a run stopped in its tool", async () => {
    const followUp = vi.fn(async () => null);
    const calling = counted((emit) => {
      emit.runStarted("r");
      emit.toolCall("c", "page_title", {});
    });
    const client: AgUiClient = new AgUiClient({
      agent: calling.agent,
      handlers,
      followUp,
      executeTool: async () => {
        client.cancel();
        return { content: "Board" };
      },
    });
    await client.send("one");
    expect(calling.runs.count).toBe(1);
    expect(followUp).not.toHaveBeenCalled();
  });

  it("has an older message's own keys moved into its metadata, as a seeded history has", async () => {
    const attachments = [{ id: "f", name: "a.txt", mime: "text/plain", size: 1 }];
    const next = counted();
    next.agent.setMessages([
      { id: "u", role: "user", content: "one", attachments } as unknown as Message,
    ]);
    const client = new AgUiClient({
      agent: counted().agent,
      handlers,
      followUp: async () => next.agent,
    });
    await client.send("one");
    await client.send("two");
    expect(client.messages[0]).toMatchObject({ metadata: { attachments } });
  });
});
