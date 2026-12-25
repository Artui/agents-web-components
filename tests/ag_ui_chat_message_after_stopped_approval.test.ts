/**
 * A conversation goes on after an approval that nobody answered.
 *
 * `@ag-ui/client` keeps the interrupts a run finished on and refuses the next request unless its
 * `resume` answers them, so this is driven over the real `HttpAgent`. The streams are django-ag-ui's,
 * recorded from a server with a gated tool and a scripted model.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { AgUiClient, type AgUiClientHandlers } from "../src/core/agui_client.js";
import { createHttpAgent } from "../src/core/create_http_agent.js";
import { defineChat } from "../src/core/define_chat.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";
import { shownThread } from "./helpers/shown_thread.js";

defineChat();

const DECLINED = "User declined the action.";
const NOT_FINISHED =
  "Not finished: the run ended or moved on before this tool call returned a result.";

type StreamEvent = Record<string, unknown>;

interface Posted {
  readonly url: string;
  readonly resume?: readonly { interruptId: string; status: string; payload?: unknown }[];
  readonly messages: readonly {
    role: string;
    content?: string;
    toolCallId?: string;
    toolCalls?: readonly { id: string }[];
  }[];
}

function asksToDelete(targets: readonly string[]): StreamEvent[] {
  return [
    { type: "RUN_STARTED", threadId: "t1", runId: "r1", protocolVersion: "1.0" },
    { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
    { type: "TEXT_MESSAGE_END", messageId: "a1" },
    ...targets.flatMap((target) => [
      {
        type: "TOOL_CALL_START",
        toolCallId: `call-${target}`,
        toolCallName: "delete_thing",
        parentMessageId: "a1",
      },
      { type: "TOOL_CALL_ARGS", toolCallId: `call-${target}`, delta: `{"target": "${target}"}` },
      { type: "TOOL_CALL_END", toolCallId: `call-${target}` },
    ]),
    {
      type: "RUN_FINISHED",
      threadId: "t1",
      runId: "r1",
      outcome: {
        type: "interrupt",
        interrupts: targets.map((target) => ({
          id: `int-call-${target}`,
          reason: "tool_call",
          message: `Approve delete_thing({"target":"${target}"})?`,
          toolCallId: `call-${target}`,
          metadata: { "x-confirm": "Delete it?" },
        })),
      },
    },
  ];
}

/** A run that asks about `ids` and names no tool call for any, after those `gated` by one. */
function asksWithoutCalls(ids: readonly string[], gated: readonly string[] = []): StreamEvent[] {
  const [start, ...events] = asksToDelete(gated);
  const finished = events.pop() as { outcome: { interrupts: StreamEvent[] } };
  const unnamed = ids.map((id) => ({
    id,
    reason: "confirmation",
    message: `Approve ${id}?`,
    metadata: { "x-confirm": "Go on?" },
  }));
  const interrupts = [...finished.outcome.interrupts, ...unnamed];
  const outcome = { type: "interrupt", interrupts };
  return [start as StreamEvent, ...events, { ...finished, outcome }];
}

function cancelled(...ids: readonly string[]): Posted["resume"] {
  return ids.map((interruptId) => ({ interruptId, status: "cancelled" }));
}

function answers(text: string): StreamEvent[] {
  return [
    { type: "RUN_STARTED", threadId: "t1", runId: "r2", protocolVersion: "1.0" },
    { type: "TEXT_MESSAGE_START", messageId: "a2", role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "a2", delta: text },
    { type: "TEXT_MESSAGE_END", messageId: "a2" },
    { type: "RUN_FINISHED", threadId: "t1", runId: "r2", outcome: { type: "success" } },
  ];
}

const fails: StreamEvent[] = [
  { type: "RUN_STARTED", threadId: "t1", runId: "r2", protocolVersion: "1.0" },
  { type: "RUN_ERROR", message: "The run failed.", code: "error" },
];

/** Stream the next of `runs` to each run posted, and return what each carried. */
function serve(...runs: readonly StreamEvent[][]): Posted[] {
  const posted: Posted[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: unknown, init?: RequestInit) => {
      if (init?.method !== "POST") {
        const run = { run_id: "r0", thread_id: shownThread(), parent_run_id: null };
        const listed = { ...run, started_at: "2026-07-27T12:00:00+00:00", continuable: true };
        return Promise.resolve(Response.json({ runs: [listed] }));
      }
      posted.push({ ...(JSON.parse(String(init.body)) as Posted), url: String(url) });
      const events = runs[posted.length - 1] ?? [];
      // A run with no events is one the server refuses before it starts.
      if (events.length === 0) {
        return Promise.resolve(new Response("refused", { status: 500 }));
      }
      const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
      return Promise.resolve(
        new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
      );
    }),
  );
  return posted;
}

/** Keep the next run's stream open after its last event, as a server slow to close it does. */
function holdOpen(): void {
  const answer = fetch;
  let held = false;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const response = await answer(url, init);
    if (init?.method !== "POST" || held) {
      return response;
    }
    held = true;
    const sent = new Uint8Array(await response.arrayBuffer());
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(sent);
        init.signal?.addEventListener("abort", () => controller.error(init.signal?.reason));
      },
    });
    return new Response(body, { headers: response.headers });
  });
}

/** What a request says became of each call, and the turns around them. */
function told(request: Posted | undefined): string[] {
  return (request?.messages ?? []).map(({ role, content, toolCallId, toolCalls }) =>
    toolCalls === undefined
      ? [role, toolCallId, content].filter((part) => part !== undefined).join(" ")
      : `calls ${toolCalls.map(({ id }) => id).join(" ")}`,
  );
}

function mount(): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-runs-url", "/agent/runs/");
  document.body.appendChild(el);
  return el;
}

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

async function offered(el: AgUiChat, count = 1): Promise<void> {
  await vi.waitFor(() => {
    expect(shadow(el).querySelectorAll(".approval-btn--approve")).toHaveLength(count);
  });
}

function approveFirst(el: AgUiChat): void {
  shadow(el).querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
}

describe("a message after an approval nobody answered", () => {
  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reaches the agent after a Stop, which declined the call", async () => {
    const posted = serve(asksToDelete(["a"]), answers("Answer to: hello"));
    const el = mount();
    void el.sendMessage("delete it");
    await offered(el);
    await el.stop();
    await el.sendMessage("hello");

    expect(shadow(el).textContent).toContain("Answer to: hello");
    expect(posted).toHaveLength(2);
    expect(posted[1]?.resume).toBeUndefined();
    expect(told(posted[1])).toEqual([
      "user delete it",
      "calls call-a",
      `tool call-a ${DECLINED}`,
      "user hello",
    ]);
  });

  it("approves nothing when one of two was approved before the Stop", async () => {
    const posted = serve(asksToDelete(["a", "b"]), answers("Answer to: hello"));
    const el = mount();
    void el.sendMessage("delete both");
    await offered(el, 2);
    approveFirst(el);
    await el.stop();
    await el.sendMessage("hello");

    expect(posted).toHaveLength(2);
    expect(posted[1]?.resume).toBeUndefined();
    expect(told(posted[1])).toEqual([
      "user delete both",
      "calls call-a call-b",
      `tool call-b ${DECLINED}`,
      `tool call-a ${NOT_FINISHED}`,
      "user hello",
    ]);
  });

  it("says the same after a reload between the Stop and the message", async () => {
    const posted = serve(asksToDelete(["a"]), answers("Answer to: hello"));
    const left = mount();
    void left.sendMessage("delete it");
    await offered(left);
    await left.stop();
    left.remove();
    const el = mount();
    await el.sendMessage("hello");

    expect(shadow(el).textContent).toContain("Answer to: hello");
    expect(posted[1]?.resume).toBeUndefined();
    expect(told(posted[1])).toContain(`tool call-a ${DECLINED}`);
  });

  it("reaches the agent when the run an approval resumed failed", async () => {
    const posted = serve(asksToDelete(["a"]), fails, answers("Answer to: hello"));
    const el = mount();
    void el.sendMessage("delete it");
    await offered(el);
    approveFirst(el);
    await vi.waitFor(() => expect(shadow(el).textContent).toContain("The response failed."));
    await el.sendMessage("hello");

    expect(posted[1]?.resume?.map(({ status }) => status)).toEqual(["resolved"]);
    expect(posted[2]?.resume).toBeUndefined();
    expect(told(posted[2])).toContain(`tool call-a ${NOT_FINISHED}`);
    expect(shadow(el).textContent).toContain("Answer to: hello");
  });

  it("reaches the agent after a Stop in a thread forked from the checkpoints", async () => {
    const posted = serve(answers("Picked up"), asksToDelete(["a"]), answers("Answer to: hello"));
    const el = mount();
    shadow(el).querySelector<HTMLButtonElement>(".header-btn--checkpoints")?.click();
    const fork = await vi.waitFor(() => {
      const button = shadow(el).querySelector<HTMLButtonElement>(".checkpoint-fork");
      expect(button).not.toBeNull();
      return button;
    });
    (shadow(el).querySelector("textarea") as HTMLTextAreaElement).value = "go on";
    fork?.click();
    await vi.waitFor(() => expect(shadow(el).textContent).toContain("Picked up"));
    await vi.waitFor(() => expect(el.running).toBe(false));
    void el.sendMessage("delete it");
    await offered(el);
    await el.stop();
    await el.sendMessage("hello");

    expect(posted.map(({ url }) => url)).toEqual(["/agent/fork/r0/", "/agent/", "/agent/"]);
    expect(told(posted[2])).toContain(`tool call-a ${DECLINED}`);
    expect(shadow(el).textContent).toContain("Answer to: hello");
  });

  it("answers a stopped interrupt that names no call as cancelled, once", async () => {
    const posted = serve(asksWithoutCalls(["int-x"]), answers("One"), answers("Two"));
    const el = mount();
    void el.sendMessage("deploy");
    await offered(el);
    await el.stop();
    await el.sendMessage("hello");
    await el.sendMessage("again");

    expect(posted.map(({ resume }) => resume)).toEqual([undefined, cancelled("int-x"), undefined]);
    expect(shadow(el).textContent).toContain("Two");
  });

  it("cancels one that was approved before the Stop too", async () => {
    const posted = serve(asksWithoutCalls(["int-x", "int-y"]), answers("Answer to: hello"));
    const el = mount();
    void el.sendMessage("deploy");
    await offered(el, 2);
    approveFirst(el);
    await el.stop();
    await el.sendMessage("hello");

    expect(posted[1]?.resume).toEqual(cancelled("int-x", "int-y"));
  });

  it("sends only the interrupt that names no call when another names one", async () => {
    const posted = serve(asksWithoutCalls(["int-x"], ["a"]), answers("Answer to: hello"));
    const el = mount();
    void el.sendMessage("delete and deploy");
    await offered(el, 2);
    await el.stop();
    await el.sendMessage("hello");

    expect(posted[1]?.resume).toEqual(cancelled("int-x"));
    expect(told(posted[1])).toContain(`tool call-a ${DECLINED}`);
  });

  it("answers it again when the request that carried it was refused", async () => {
    const posted = serve(asksWithoutCalls(["int-x"]), [], answers("Answer to: again"));
    const el = mount();
    void el.sendMessage("deploy");
    await offered(el);
    await el.stop();
    await el.sendMessage("hello");
    await el.sendMessage("again");

    expect(posted.map(({ resume }) => resume)).toEqual([
      undefined,
      cancelled("int-x"),
      cancelled("int-x"),
    ]);
  });

  it("cancels one whose stream was still open, so that no card had been offered", async () => {
    const posted = serve(asksWithoutCalls(["int-x"]), answers("Answer to: hello"));
    holdOpen();
    const el = mount();
    void el.sendMessage("deploy");
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(shadow(el).querySelector(".approval-btn--approve")).toBeNull();
    await el.stop();
    await el.sendMessage("hello");

    expect(posted[1]?.resume).toEqual(cancelled("int-x"));
    expect(shadow(el).textContent).toContain("Answer to: hello");
  });

  it("still cancels it after a Stop on the request that carried it, before that run started", async () => {
    const posted = serve(asksWithoutCalls(["int-x"]), answers("One"), answers("Two"));
    const el = mount();
    void el.sendMessage("deploy");
    await offered(el);
    await el.stop();
    const answer = fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (init?.method !== "POST") {
        return answer(url, init);
      }
      void answer(url, init);
      return new Promise((_, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    });
    void el.sendMessage("hello");
    await vi.waitFor(() => expect(posted).toHaveLength(2));
    await el.stop();
    vi.stubGlobal("fetch", answer);
    await el.sendMessage("again");

    expect(posted[1]?.resume).toEqual(cancelled("int-x"));
    expect(posted[2]?.resume).toEqual(cancelled("int-x"));
  });

  it("sends none when the stopped turn is retried", async () => {
    const posted = serve(asksWithoutCalls(["int-x"]), answers("Answer to: deploy"));
    const el = mount();
    void el.sendMessage("deploy");
    await offered(el);
    await el.stop();
    await el.retryLastTurn();

    expect(posted).toHaveLength(2);
    expect(posted[1]?.resume).toBeUndefined();
    expect(shadow(el).textContent).toContain("Answer to: deploy");
  });
});

describe("a replay after a Stop on an interrupt that names no call", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("carries no answer, and leaves it for the next request", async () => {
    const posted = serve(asksWithoutCalls(["int-x"]), answers("Answer to: hello"));
    const post = fetch;
    const replay = answers("Replayed");
    const body = replay.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? post(url, init)
        : Promise.resolve(new Response(body, { headers: { "Content-Type": "text/event-stream" } })),
    );
    const agent = createHttpAgent({
      endpoint: "/agent/",
      threadId: "t1",
      eventsUrl: "/agent/threads/t1/events/",
    });
    const connect = vi.spyOn(agent, "connectAgent");
    const started = vi.fn();
    const client: AgUiClient = new AgUiClient({
      agent,
      handlers: new Proxy({} as AgUiClientHandlers, {
        get: (_target, name) => (name === "onRunStart" ? started : () => {}),
      }),
      resolveInterrupts: () => {
        client.cancel();
        return Promise.resolve({ "int-x": { status: "cancelled" as const } });
      },
    });

    await client.send("deploy");
    await client.reattach();
    await client.send("hello");

    expect(started).toHaveBeenCalledTimes(3);
    expect(connect.mock.calls[0]?.[0]).not.toHaveProperty("resume");
    expect(posted[1]?.resume).toEqual(cancelled("int-x"));
  });
});

/** The fake agent other tests drive approvals with has to refuse what the real client refuses. */
describe("makeFakeAgent", () => {
  const gate = { id: "int-x", reason: "confirmation" };
  const answer = { resume: [{ interruptId: "int-x", status: "resolved" }] };

  it("refuses a message after a resumed run that failed", async () => {
    let round = 0;
    const { agent } = makeFakeAgent({
      script: (emit) => {
        round += 1;
        if (round === 1) {
          emit.interrupt([gate]);
        } else {
          emit.error("The run failed.");
        }
      },
    });
    await agent.runAgent({}, {});
    await agent.runAgent(answer as never, {});

    await expect(agent.runAgent({}, {})).rejects.toThrow("pending interrupt");
  });

  it("takes one after a resumed run that finished", async () => {
    let round = 0;
    const { agent } = makeFakeAgent({
      script: (emit) => {
        round += 1;
        if (round === 1) {
          emit.interrupt([gate]);
        }
      },
    });
    await agent.runAgent({}, {});
    await agent.runAgent(answer as never, {});

    await expect(agent.runAgent({}, {})).resolves.toBeDefined();
  });
});
