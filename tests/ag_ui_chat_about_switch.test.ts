/**
 * A widget given to `chatAbout` while the chat is on its way to another
 * conversation: it belongs to the one that arrives, not to the one left.
 */

import type { Context, Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentEntry } from "../src/agents/types.js";
import { AGENTS_TAG, ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { ThreadDetail } from "../src/core/events/thread_detail.js";
import { MemoryStore } from "../src/core/memory_store.js";
import type { WidgetReference } from "../src/ui/place/widget_reference.js";
import { type FakeRunParams, makeFakeAgent } from "./helpers/fake_agent.js";

const INVOICES: WidgetReference = { id: "42", title: "Open invoices", include: "both" };
const STOCK: WidgetReference = { id: "7", title: "Stock", include: "data" };

/** A store whose loads answer when the test says so, once `slow` is set. */
class SlowStore extends MemoryStore {
  slow = false;
  readonly #waiting = new Map<string, { answer: () => void; refuse: () => void }>();

  override async loadMessages(threadId: string): Promise<readonly Message[] | null> {
    if (this.slow) {
      await new Promise<void>((resolve, reject) => {
        this.#waiting.set(threadId, {
          answer: resolve,
          refuse: () => reject(new Error("the store is away")),
        });
      });
    }
    return super.loadMessages(threadId);
  }

  async answer(threadId: string): Promise<void> {
    this.#waiting.get(threadId)?.answer();
    await flush();
  }

  async refuse(threadId: string): Promise<void> {
    this.#waiting.get(threadId)?.refuse();
    await flush();
  }
}

let rounds: FakeRunParams[];
let shown: ThreadDetail[];

beforeEach(() => {
  defineChat();
  defineAgents();
  rounds = [];
  shown = [];
  document.body.replaceChildren();
  sessionStorage.clear();
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    await Promise.resolve();
  }
}

function create(): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit, params) => {
        rounds.push(params);
        emit.textEnd("ok");
        emit.runEnd();
      },
    }).agent;
  el.addEventListener("ag-ui-thread", (event) => {
    shown.push((event as CustomEvent<ThreadDetail>).detail);
  });
  return el;
}

function label(el: AgUiChat): string | null {
  const chip = el.shadowRoot?.querySelector(".reference") as HTMLElement;
  return chip.hidden ? null : (chip.querySelector(".reference-label")?.textContent ?? "");
}

async function widgetsSent(el: AgUiChat): Promise<unknown[]> {
  await el.sendMessage("what is this");
  await flush();
  return ((rounds.at(-1)?.context ?? []) as Context[])
    .filter(({ description }) => description === "widget")
    .map(({ value }) => JSON.parse(value) as unknown);
}

/** What the last thread event said, as whether it moved and why. */
function lastMove(): [boolean, string] {
  const { threadId, previousThreadId, reason } = shown.at(-1) as ThreadDetail;
  return [previousThreadId !== null && previousThreadId !== threadId, reason];
}

describe("a widget given as the page switches agent", () => {
  const entry = (id: string): AgentEntry => ({
    id,
    name: id,
    description: "",
    endpoint: `/${id}/`,
    tools_url: null,
    threads_url: null,
    runs_url: null,
    skills_url: null,
    skill_editor_url: null,
    attachments_url: null,
    transcribe_url: null,
  });

  async function home(): Promise<{ provider: AgUiAgents; chat: AgUiChat }> {
    const agents = [entry("desk"), entry("board"), entry("stock")];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ agents }), { status: 200 })),
    );
    const provider = document.createElement(AGENTS_TAG) as AgUiAgents;
    provider.setAttribute("data-agents-url", "/agents/");
    const chat = create();
    provider.append(chat);
    document.body.append(provider);
    await flush();
    expect(provider.agent).toBe("desk");
    return { provider, chat };
  }

  it("stays on the conversation the switch opens, and goes out with the next run", async () => {
    const { provider, chat } = await home();
    provider.agent = "board";
    chat.chatAbout(INVOICES);
    await flush();
    expect(lastMove()).toEqual([true, "restore"]);
    expect(label(chat)).toBe("Open invoices");
    expect(await widgetsSent(chat)).toEqual([INVOICES]);
  });

  it("goes when it was given before the switch", async () => {
    const { provider, chat } = await home();
    chat.chatAbout(INVOICES);
    provider.agent = "board";
    await flush();
    expect(label(chat)).toBeNull();
    expect(await widgetsSent(chat)).toEqual([]);
  });

  it("goes with the next switch of agent, or a new chat", async () => {
    const { provider, chat } = await home();
    provider.agent = "board";
    chat.chatAbout(INVOICES);
    await flush();
    provider.agent = "stock";
    await flush();
    expect(label(chat)).toBeNull();
    provider.agent = "board";
    chat.chatAbout(INVOICES);
    await flush();
    expect(label(chat)).toBe("Open invoices");
    chat.newChat();
    expect(label(chat)).toBeNull();
  });

  it("goes when another agent is asked for before the first one's conversation arrived", async () => {
    const { provider, chat } = await home();
    provider.agent = "board";
    chat.chatAbout(INVOICES);
    provider.agent = "stock";
    await flush();
    expect(label(chat)).toBeNull();
    provider.agent = "board";
    chat.chatAbout(INVOICES);
    // Back where the chat was: the event says nothing moved, but the widget was not for here.
    provider.agent = "stock";
    await flush();
    expect(lastMove()).toEqual([false, "restore"]);
    expect(label(chat)).toBeNull();
  });
});

describe("a widget given while a thread loads", () => {
  /** A chat on the thread "a", whose store answers from now on only when told to. */
  async function onThreadA(): Promise<{ chat: AgUiChat; store: SlowStore }> {
    const store = new SlowStore();
    for (const id of ["a", "b", "c"]) {
      store.saveMessages(id, [{ id: `u-${id}`, role: "user", content: `in ${id}` }]);
    }
    store.setActiveThread("a");
    const chat = create();
    chat.conversationStore = store;
    document.body.append(chat);
    await flush();
    expect(chat.threadId).toBe("a");
    store.slow = true;
    return { chat, store };
  }

  it("stays on the thread that arrives, and goes out with the next run", async () => {
    const { chat, store } = await onThreadA();
    const arrived = chat.switchThread("b");
    chat.chatAbout(INVOICES);
    await store.answer("b");
    await arrived;
    expect(lastMove()).toEqual([true, "switch"]);
    expect(label(chat)).toBe("Open invoices");
    expect(await widgetsSent(chat)).toEqual([INVOICES]);
  });

  it("goes with the switch or the new chat after that", async () => {
    const { chat, store } = await onThreadA();
    void chat.switchThread("b");
    chat.chatAbout(INVOICES);
    await store.answer("b");
    void chat.switchThread("c");
    await store.answer("c");
    expect(label(chat)).toBeNull();
    void chat.switchThread("b");
    chat.chatAbout(INVOICES);
    chat.newChat();
    expect(label(chat)).toBeNull();
  });

  it("goes with the thread it was given for when a second switch overtakes the first", async () => {
    const { chat, store } = await onThreadA();
    void chat.switchThread("b");
    chat.chatAbout(INVOICES);
    void chat.switchThread("c");
    chat.chatAbout(STOCK);
    await store.answer("b");
    expect(label(chat)).toBe("Stock");
    await store.answer("c");
    expect(label(chat)).toBe("Stock");
    void chat.switchThread("b");
    chat.chatAbout(INVOICES);
    void chat.switchThread("c");
    await store.answer("c");
    expect(lastMove()).toEqual([false, "switch"]);
    expect(label(chat)).toBeNull();
  });

  it("stays through a remount of the chat while the thread loads", async () => {
    const { chat, store } = await onThreadA();
    void chat.switchThread("b");
    chat.chatAbout(INVOICES);
    const box = document.createElement("div");
    document.body.append(box);
    box.append(chat);
    await store.answer("b");
    expect(lastMove()).toEqual([true, "restore"]);
    expect(label(chat)).toBe("Open invoices");
  });

  it("stays on the thread on screen when the load fails, and goes with the next switch", async () => {
    const { chat, store } = await onThreadA();
    const refused = chat.switchThread("b").then(
      () => "arrived",
      () => "refused",
    );
    chat.chatAbout(INVOICES);
    await store.refuse("b");
    await store.answer("a");
    expect(await refused).toBe("refused");
    expect(chat.threadId).toBe("a");
    expect(label(chat)).toBe("Open invoices");
    void chat.reload();
    await store.answer("a");
    expect(label(chat)).toBe("Open invoices");
    // The thread it was first given for is a later switch by now.
    void chat.switchThread("b");
    await store.answer("b");
    expect(label(chat)).toBeNull();
  });

  it("is not held by a load that fails after a newer switch", async () => {
    const { chat, store } = await onThreadA();
    chat.switchThread("b").catch(() => undefined);
    chat.chatAbout(INVOICES);
    void chat.switchThread("c");
    await store.refuse("b");
    await store.answer("c");
    expect(chat.threadId).toBe("c");
    expect(label(chat)).toBeNull();
  });
});
