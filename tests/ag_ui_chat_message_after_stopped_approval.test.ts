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
import { defineChat } from "../src/core/define_chat.js";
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
      const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
      return Promise.resolve(
        new Response(body, { headers: { "Content-Type": "text/event-stream" } }),
      );
    }),
  );
  return posted;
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
});
