/**
 * A restore whose request for the waiting approvals fails: "could not ask" is not "none waiting".
 */

import type { Interrupt, Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import {
  type ClientConversationStore,
  SessionStorageStore,
} from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import listedRows from "./fixtures/thread_status.json";
import { PARKED, ParkedThreadServer, parkedCard, THREADS } from "./helpers/parked_thread_server.js";

defineChat();

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

async function interval(): Promise<void> {
  await vi.advanceTimersByTimeAsync(5000);
  await settle();
}

const FOLLOWING = [
  {
    by: 'data-thread-status="stream"',
    attrs: { "data-detach-runs": "", "data-thread-status": "stream" },
    check: async (server: ParkedThreadServer): Promise<void> => {
      server.pushList();
      await settle();
    },
  },
  {
    by: 'data-thread-status="poll"',
    attrs: { "data-detach-runs": "", "data-thread-status": "poll" },
    check: interval,
  },
  {
    by: "data-poll-runs",
    attrs: { "data-detach-runs": "", "data-poll-runs": "" },
    check: interval,
  },
];

function connect(server: ParkedThreadServer, attrs: Record<string, string>): AgUiChat {
  vi.stubGlobal("fetch", vi.fn(server.handle));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", THREADS);
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  return el;
}

function transcript(el: AgUiChat): string {
  return el.shadowRoot?.querySelector(".messages")?.textContent ?? "";
}

describe.each(FOLLOWING)("a run found parked on the open thread, under $by", ({ attrs, check }) => {
  /** A chat showing the thread on its first turn, whose next run the server then parks. */
  async function parkedWhileOpen(): Promise<{ el: AgUiChat; server: ParkedThreadServer }> {
    const server = new ParkedThreadServer();
    const { row, messages } = server;
    server.end();
    server.log = { runId: "r1", status: "idle" };
    server.messages = [{ id: "u-r1", role: "user", content: "First question" }];
    const el = connect(server, attrs);
    await settle();
    await el.switchThread(PARKED);
    await settle();
    server.row = row;
    server.log = { runId: "r3", status: "waiting" };
    server.messages = [...server.messages, ...messages];
    return { el, server };
  }

  it("is offered at the next check when the request for its approvals fails once", async () => {
    const { el, server } = await parkedWhileOpen();
    const before = transcript(el);
    server.listDownAfterProbe = true;
    await check(server);
    expect(server.loads()).toBe(2);
    expect(transcript(el)).toBe(before);

    server.listDownAfterProbe = false;
    server.listDown = false;
    await check(server);
    expect(parkedCard(el).buttons).toEqual(["Deny", "Approve"]);
    expect(transcript(el)).not.toContain("Not finished");

    await check(server);
    expect(server.loads()).toBe(3);
  });
});

/** A host's own store holding `messages`, which answers for the approvals with `waiting`. */
function hosted(
  waiting: () => Promise<readonly Interrupt[]>,
  messages: readonly unknown[] = listedRows.approvalHistory,
): AgUiChat {
  const inner = new SessionStorageStore("unknown");
  inner.saveMessages(PARKED, messages as Message[]);
  inner.setActiveThread(PARKED);
  const store: ClientConversationStore = {
    threadId: () => inner.threadId(),
    newThread: () => inner.newThread(),
    loadMessages: (id) => inner.loadMessages(id),
    saveMessages: (id, saved) => inner.saveMessages(id, saved),
    loadCheckpoint: (id) => inner.loadCheckpoint(id),
    saveCheckpoint: (id, checkpoint) => inner.saveCheckpoint(id, checkpoint),
    clear: (id) => inner.clear(id),
    listThreads: () => Promise.resolve([]),
    setActiveThread: (id) => inner.setActiveThread(id),
    renameThread: (id, title) => inner.renameThread(id, title),
    waitingInterrupts: waiting,
  };
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.conversationStore = store;
  document.body.appendChild(el);
  return el;
}

describe("a host's own store asked what a run waits on", () => {
  it("leaves the card open when it rejects, saying nothing of how the run ended", async () => {
    const el = hosted(() => Promise.reject(new Error("down")));
    await settle();

    expect(parkedCard(el)).toMatchObject({ status: "pending", buttons: [] });
    expect(transcript(el)).not.toContain("Not finished");
    expect(el.running).toBe(false);
  });

  it("means none waiting when it resolves an empty list", async () => {
    const el = hosted(() => Promise.resolve([]));
    await settle();

    expect(parkedCard(el).status).toBe("interrupted");
    expect(parkedCard(el).text).toContain("Not finished: the run ended or moved on");
  });

  it("still settles a call from before the last question, which no run waits on", async () => {
    const [question, turn] = listedRows.approvalHistory;
    const earlier = {
      ...turn,
      id: "id-0",
      toolCalls: [
        { id: "call-0", type: "function", function: { name: "find_invoice", arguments: "{}" } },
      ],
    };
    const el = hosted(
      () => Promise.reject(new Error("down")),
      [{ id: "u-r2", role: "user", content: "Find it" }, earlier, question, turn],
    );
    await settle();

    const found = el.shadowRoot?.querySelector('[data-tool-name="find_invoice"]');
    expect(found?.getAttribute("data-status")).toBe("interrupted");
    expect(parkedCard(el).status).toBe("pending");
  });
});
