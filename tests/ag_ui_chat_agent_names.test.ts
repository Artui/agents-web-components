/**
 * What a chat calls the agent behind a child session: on the link of the card that started
 * it, and on the card of what it sent back. The run is `scripts/record_delegate_to_fixture.py`'s,
 * where the person mentioned `researcher`, which runs on the configuration `assistant`.
 */

import type { Message } from "@ag-ui/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, OPEN_THREAD_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore, ThreadMeta } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { OpenThreadDetail } from "../src/core/events/open_thread_detail.js";
import fixture from "./fixtures/delegate_to.json";
import {
  DELEGATE_RECEIPT_CONTENT,
  DELEGATE_THREAD_ID,
  RECEIPT_CONTENT,
} from "./helpers/child_session_fixture.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

const STORED = fixture.stored as unknown as readonly Message[];
/** The same task, which the person approved for `writer`: only the receipt says so. */
const APPROVED = fixture.approvedForAnother as unknown as readonly Message[];
/** The thread the recorded call started, and the one the recorded `start_session` receipt names. */
const DELEGATED = "child-1";
const STARTED = "child-thread-1";

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Store = ClientConversationStore & { push: (threads: readonly ThreadMeta[]) => void };

function store(messages: readonly Message[]): Store {
  let active = "t1";
  let watcher: ((threads: readonly ThreadMeta[]) => void) | null = null;
  return {
    push: (threads) => watcher?.(threads),
    watchThreads: (listener) => {
      watcher = listener;
      return () => {
        watcher = null;
      };
    },
    threadId: () => active,
    setActiveThread: (threadId) => {
      active = threadId;
    },
    loadMessages: (threadId) =>
      Promise.resolve(threadId === "t1" && messages.length > 0 ? messages : null),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function mount(held: ClientConversationStore, before?: (el: AgUiChat) => void): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("data-thread-status", "poll");
  el.conversationStore = held;
  before?.(el);
  document.body.appendChild(el);
  return el;
}

async function reloaded(messages: readonly Message[] = STORED): Promise<AgUiChat> {
  const el = mount(store(messages));
  await settle();
  return el;
}

function text(el: AgUiChat, selector: string): (string | null)[] {
  return Array.from(el.shadowRoot?.querySelectorAll(selector) ?? [], (node) => node.textContent);
}

const links = (el: AgUiChat) => text(el, ".child-session-link");
const reports = (el: AgUiChat) => text(el, ".child-report-title, .child-report-link");

/** `messages` as a server of before the receipt held a `handle` stored them. */
function older(messages: readonly Message[]): readonly Message[] {
  const content = DELEGATE_RECEIPT_CONTENT.replace(DELEGATE_THREAD_ID, DELEGATED);
  return messages.map((message) =>
    message.role === "tool" && message.toolCallId === "c1" ? { ...message, content } : message,
  );
}

/** The recorded thread, its call's arguments replaced by `args`. */
function calledWith(args: string): readonly Message[] {
  const recorded = '"{\\"handle\\":\\"researcher\\",\\"task\\":\\"Check the March invoices\\"}"';
  const thread = JSON.stringify(STORED);
  expect(thread).toContain(recorded);
  return JSON.parse(thread.replace(recorded, () => JSON.stringify(args))) as readonly Message[];
}

/** A thread whose `start_session` call has a `handle` too, which is no part of that tool. */
const STARTING = [
  { id: "u1", role: "user", content: "research the invoices" },
  {
    id: "a1",
    role: "assistant",
    content: "",
    toolCalls: [
      {
        id: "tc1",
        type: "function",
        function: { name: "start_session", arguments: '{"agent":"researcher","handle":"ana"}' },
      },
    ],
  },
  { id: "r1", role: "tool", toolCallId: "tc1", content: RECEIPT_CONTENT },
] as Message[];

describe("a link to work handed to a mentioned agent", () => {
  it("shows the handle once the receipt streams in, and nothing while the call does", async () => {
    let send = (_text: string): void => {};
    let close = (): void => {};
    const bytes = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        send = (chunk) => controller.enqueue(bytes.encode(chunk));
        close = () => controller.close();
      },
    });
    const headers = { "Content-Type": "text/event-stream" };
    vi.stubGlobal("fetch", () => Promise.resolve(new Response(body, { headers })));
    const el = mount(store([]));
    await settle();
    const sent = el.sendMessage("@researcher check the March invoices");

    const events = fixture.sse.split(/(?<=\n\n)/);
    expect(events.filter((event) => event.includes("TOOL_CALL_ARGS")).length).toBeGreaterThan(2);
    const seen: (string | null)[][] = [];
    for (const event of events) {
      send(event);
      await settle();
      seen.push(links(el));
    }
    close();
    await sent;
    await settle();

    const result = events.findIndex((event) => event.includes("TOOL_CALL_RESULT"));
    expect(seen.slice(0, result).flat()).toEqual([]);
    expect(new Set(seen.slice(result).flat())).toEqual(new Set(["Open the researcher task"]));
    expect(reports(el)).toEqual(["Report from researcher", "Open the researcher task"]);
  });

  it("shows the handle after a reload, on the report that came back too", async () => {
    const el = await reloaded();
    expect(links(el)).toEqual(["Open the researcher task"]);
    expect(reports(el)).toEqual(["Report from researcher", "Open the researcher task"]);
  });

  it("shows the handle the work was given to after a reload, not the one proposed", async () => {
    const el = await reloaded(APPROVED);
    expect(links(el)).toEqual(["Open the writer task"]);
    expect(reports(el)).toEqual(["Report from writer", "Open the writer task"]);
  });

  it("shows the proposed handle where an older server's receipt names none", async () => {
    const el = await reloaded(older(APPROVED));
    expect(links(el)).toEqual(["Open the researcher task"]);
    expect(reports(el)).toEqual(["Report from researcher", "Open the researcher task"]);
  });

  it("shows the receipt's handle where the call's arguments cannot be read", async () => {
    expect(links(await reloaded(calledWith("{")))).toEqual(["Open the researcher task"]);
  });

  it("shows the handle while the agent waits on a person", async () => {
    const held = store(STORED);
    const el = mount(held);
    await settle();
    held.push([
      { threadId: DELEGATED, title: "Invoices", updatedAt: 0, preview: "", status: "waiting" },
    ]);
    expect(links(el)).toEqual(["The researcher task needs you"]);
  });

  it.each([
    ["has none", '{"task":"x"}'],
    ["has a blank one", '{"handle":"  ","task":"x"}'],
    ["has one that is no text", '{"handle":7,"task":"x"}'],
    ["has arguments that are no JSON", '{"handle":"resea'],
  ])("shows the agent id where the receipt has no handle and the call %s", async (_, args) => {
    const el = await reloaded(older(calledWith(args)));
    expect(links(el)).toEqual(["Open the assistant task"]);
    expect(reports(el)).toEqual(["Report from assistant", "Open the assistant task"]);
  });

  it("shows the handle a person put in place of the proposed one when they approved", async () => {
    const receipt = DELEGATE_RECEIPT_CONTENT;
    const report = {
      messages: [
        {
          id: "m5",
          role: "user",
          metadata: {
            origin: "task_output",
            task: { threadId: DELEGATE_THREAD_ID, agentName: "assistant", outcome: "ok", body: "" },
          },
          content: "",
        },
      ],
    };
    const handle = makeFakeAgent({
      script: (emit, params) => {
        emit.runStart();
        if (params.resume === undefined) {
          emit.toolCall("tc1", "delegate_to", { handle: "researcher", task: "x" });
          emit.interrupt([{ id: "int-tc1", reason: "tool_call", toolCallId: "tc1" } as never]);
          return;
        }
        emit.toolResult("tc1", receipt);
        emit.activity("pydantic_ai_enqueued_messages", report);
        emit.runEnd();
      },
    });
    const el = mount(store([]), (chat) => {
      chat.approveWithEdits = true;
      chat.agentFactory = () => handle.agent;
    });
    await settle();
    const sent = el.sendMessage("@researcher check the March invoices");
    await settle();
    const root = el.shadowRoot as ShadowRoot;
    root.querySelector<HTMLButtonElement>(".approval-mode--json")?.click();
    const field = root.querySelector(".approval-args") as HTMLTextAreaElement;
    field.value = field.value.replace('"researcher"', '"writer"');
    root.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await sent;
    await settle();

    expect(links(el)).toEqual(["Open the writer task"]);
    expect(reports(el)).toEqual(["Report from writer", "Open the writer task"]);
  });

  it("takes no handle from a card of the conversation that was left", async () => {
    const report = STORED.at(-2) as Message;
    const held = store(STORED);
    const load = held.loadMessages;
    held.loadMessages = (threadId) =>
      threadId === "t2" ? Promise.resolve([report]) : load(threadId);
    const el = mount(held);
    await settle();
    expect(reports(el)).toEqual(["Report from researcher", "Open the researcher task"]);

    await el.switchThread("t2");
    await settle();

    expect(reports(el)).toEqual(["Report from assistant", "Open the assistant task"]);
  });

  it("shows the agent id on a start_session link, whatever its arguments hold", async () => {
    expect(links(await reloaded(STARTING))).toEqual(["Open the researcher task"]);
  });
});

describe("formatAgentName", () => {
  /** Both kinds of child, and the report of a third, which no card here started. */
  function family(): readonly Message[] {
    const recorded = STORED.at(-2) as Message;
    const report = JSON.stringify({ ...recorded, id: "m9" }).replaceAll(DELEGATED, "elsewhere");
    return [...STORED, ...STARTING.slice(1), JSON.parse(report) as Message];
  }

  it("renames what is drawn when it is set, and null puts the ids back", async () => {
    const el = await reloaded(family());
    const plain = ["Open the researcher task", "Open the researcher task"];
    expect(links(el)).toEqual(plain);
    const asked: string[] = [];
    el.formatAgentName = (agentId) => {
      asked.push(agentId);
      return { researcher: "Ada", assistant: "House assistant" }[agentId] ?? agentId;
    };
    // The first link is the mentioned handle, which is not the hook's to name.
    expect(links(el)).toEqual(["Open the researcher task", "Open the Ada task"]);
    expect(reports(el)).toEqual([
      "Report from researcher",
      "Open the researcher task",
      "Report from House assistant",
      "Open the House assistant task",
    ]);
    expect(asked).toEqual(["researcher", "assistant"]);

    el.formatAgentName = null;
    expect(el.formatAgentName).toBeNull();
    expect(links(el)).toEqual(plain);
    expect(reports(el).slice(2)).toEqual(["Report from assistant", "Open the assistant task"]);
  });

  it("takes undefined, as a framework hands an unset property, for none", async () => {
    const el = await reloaded(STARTING);
    el.formatAgentName = () => "Ada";
    el.formatAgentName = undefined as unknown as null;
    expect(el.formatAgentName).toBeNull();
    expect(links(el)).toEqual(["Open the researcher task"]);
  });

  it("names what is drawn after it is set, on a chat not on the page yet too", async () => {
    const el = mount(store(STARTING), (chat) => {
      chat.formatAgentName = () => "Ada";
    });
    await settle();
    expect(links(el)).toEqual(["Open the Ada task"]);
  });

  it("names the agent of a question a child asks", async () => {
    const question = JSON.stringify(STORED.at(-2))
      .replaceAll(DELEGATED, "elsewhere")
      .replaceAll("task_output", "task_question");
    const el = await reloaded([STORED[0] as Message, JSON.parse(question) as Message]);
    el.formatAgentName = () => "Ada";
    expect(reports(el)).toEqual(["Question from Ada", "Open the Ada task"]);
  });

  it("leaves a card a host's renderer drew under the same class as it is", async () => {
    const el = mount(
      store([...STORED, { id: "m9", role: "activity", activityType: "note", content: {} }]),
      (chat) => {
        chat.registerActivityRenderer({
          type: "note",
          render: () => {
            const card = document.createElement("div");
            card.className = "child-report";
            card.innerHTML = '<div class="child-report-title">From the host</div>';
            return card;
          },
        });
      },
    );
    await settle();
    el.formatAgentName = () => "Ada";
    expect(reports(el)).toEqual([
      "Report from researcher",
      "Open the researcher task",
      "From the host",
    ]);
  });

  it.each([
    ["an empty name", () => ""],
    ["a blank one", () => " \n"],
    ["nothing", () => undefined],
    ["a promise", () => Promise.resolve("Ada")],
  ])("keeps the id where the hook gives %s", async (_, format) => {
    const el = await reloaded(STARTING);
    el.formatAgentName = format as unknown as (agentId: string) => string;
    expect(links(el)).toEqual(["Open the researcher task"]);
  });

  it("keeps the id, and says why, where the hook throws", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = await reloaded(STARTING);
    const failure = new Error("no directory");
    el.formatAgentName = () => {
      throw failure;
    };
    expect(links(el)).toEqual(["Open the researcher task"]);
    expect(warned).toHaveBeenCalledWith("ag-ui-chat: formatAgentName threw", failure);
  });

  it("leaves the attribute and the event with the server's id", async () => {
    const el = await reloaded(family());
    el.formatAgentName = () => "Ada";
    const opened: OpenThreadDetail[] = [];
    el.addEventListener(OPEN_THREAD_EVENT, (event) => {
      event.preventDefault();
      opened.push((event as CustomEvent<OpenThreadDetail>).detail);
    });
    const buttons = el.shadowRoot?.querySelectorAll<HTMLElement>(
      ".child-session-link, .child-report-link",
    );
    for (const button of buttons ?? []) {
      button.click();
      expect(button.getAttribute("data-agent-id")).toBe(opened.at(-1)?.agentId);
    }
    expect(opened).toEqual([
      { agentId: "assistant", threadId: DELEGATED },
      { agentId: "assistant", threadId: DELEGATED },
      { agentId: "researcher", threadId: STARTED },
      { agentId: "assistant", threadId: "elsewhere" },
    ]);
  });

  it("asks for nothing once another conversation is on screen", async () => {
    const el = await reloaded(family());
    el.newChat();
    await settle();
    const format = vi.fn(() => "Ada");
    el.formatAgentName = format;
    expect(format).not.toHaveBeenCalled();
  });
});
