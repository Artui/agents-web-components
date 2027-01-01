/**
 * What the transcript says while a conversation loads: after a moment, once, and never beside what
 * takes its place.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../src/ui/ui_strings.js";

const LOADING = DEFAULT_UI_STRINGS.conversationLoading;
const said = (id: string): Message => ({ id, role: "user", content: id });

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

interface Load {
  readonly answer: (messages: readonly Message[] | null) => Promise<void>;
  readonly fail: () => Promise<void>;
}

/** A store whose loads wait to be answered, by thread. */
function heldStore(extra: Partial<ClientConversationStore> = {}) {
  const loads = new Map<string, Load>();
  const inner = new MemoryStore();
  inner.setActiveThread("t1");
  const store: ClientConversationStore = {
    threadId: () => inner.threadId(),
    setActiveThread: (id) => inner.setActiveThread(id),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: (id) => inner.clear(id),
    listThreads: async () => [],
    renameThread: () => {},
    loadMessages: (threadId) =>
      new Promise((resolve, reject) => {
        loads.set(threadId, {
          answer: async (messages) => {
            resolve(messages);
            await wait(0);
          },
          fail: async () => {
            reject(new Error("down"));
            await wait(0);
          },
        });
      }),
    ...extra,
  };
  return { store, load: (threadId: string) => loads.get(threadId) as Load };
}

function mount(
  store: ClientConversationStore | null,
  attributes: Record<string, string> = {},
  strings: Partial<UiStrings> = {},
) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  el.strings = strings;
  if (store !== null) {
    el.conversationStore = store;
  }
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  return {
    el,
    places: () => root.querySelectorAll(".conversation-loading").length,
    loading: () =>
      [...root.querySelectorAll(".conversation-loading > p")].map((p) => p.textContent),
    drawn: () => [...root.querySelectorAll(".message")].map((each) => each.textContent?.trim()),
    failure: () => root.querySelector(".load-failure-text")?.textContent ?? null,
    region: () => root.querySelector(".empty") as HTMLElement,
    tryAgain: () => root.querySelector<HTMLButtonElement>(".load-failure-retry")?.click(),
  };
}

describe("a conversation that takes a moment to load", () => {
  it("says so after 300 ms, as a status, until its messages are there", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await wait(299);
    expect(chat.loading()).toEqual([]);
    await wait(1);
    expect(chat.loading()).toEqual([LOADING]);
    const place = chat.region().querySelector('[part="conversation-loading"]');
    expect(place?.getAttribute("role")).toBe("status");
    expect(place?.querySelector('[part="spinner"]')).not.toBeNull();

    await held.load("t1").answer([said("one")]);

    expect(chat.places()).toBe(0);
    expect(chat.drawn()).toEqual(["one"]);
  });

  it("is not part of the transcript, which stays empty", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await wait(300);

    expect(chat.loading()).toEqual([LOADING]);
    expect(chat.el.hasAttribute("data-empty")).toBe(true);
    expect(chat.region().hidden).toBe(false);
  });

  it("gives way to what the page draws meanwhile", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await wait(300);

    chat.el.appendMessage("assistant", "from the page");

    expect(chat.region().querySelector(".conversation-loading")).not.toBeNull();
    expect(chat.region().hidden).toBe(true);
  });

  it("says nothing of a load that answers within 300 ms", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await wait(250);
    await held.load("t1").answer([said("one")]);
    await wait(1000);

    expect(chat.places()).toBe(0);
  });

  it("says nothing with the built-in store", async () => {
    const chat = mount(null);
    await wait(1000);

    expect(chat.places()).toBe(0);
  });

  it("gives an empty conversation back to the greeting", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await wait(300);
    await held.load("t1").answer(null);

    expect(chat.places()).toBe(0);
    expect(chat.el.hasAttribute("data-restoring")).toBe(false);
  });

  it("says it in the host's words", async () => {
    const held = heldStore();
    const chat = mount(held.store, {}, { conversationLoading: "Un momento..." });
    await wait(300);

    expect(chat.loading()).toEqual(["Un momento..."]);
  });

  it("goes on while the approvals its run waits for are read, as nothing is drawn yet", async () => {
    let answer: (waiting: []) => void = () => {};
    const held = heldStore({
      waitingInterrupts: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    const chat = mount(held.store);
    await wait(100);
    await held.load("t1").answer([said("one")]);
    await wait(200);
    expect(chat.loading()).toEqual([LOADING]);
    expect(chat.el.hasAttribute("data-restoring")).toBe(true);

    answer([]);
    await wait(0);

    expect(chat.places()).toBe(0);
    expect(chat.el.hasAttribute("data-restoring")).toBe(false);
    expect(chat.drawn()).toEqual(["one"]);
  });
});

describe("leaving a conversation that is still loading", () => {
  it("says it once for the one picked last, which is the one drawn", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await held.load("t1").answer([said("one")]);
    void chat.el.switchThread("t2");
    await wait(300);
    void chat.el.switchThread("t3");
    expect(chat.places()).toBe(1);
    await wait(300);
    expect(chat.loading()).toEqual([LOADING]);

    await held.load("t2").answer([said("two")]);
    expect(chat.loading()).toEqual([LOADING]);
    expect(chat.drawn()).toEqual([]);

    await held.load("t3").answer([said("three")]);
    expect(chat.places()).toBe(0);
    expect(chat.drawn()).toEqual(["three"]);
  });

  it("stops saying it in a new chat", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await wait(300);

    chat.el.newChat();
    expect(chat.places()).toBe(0);

    await held.load("t1").answer([said("one")]);
    expect(chat.places()).toBe(0);
  });

  it("says it once after the chat is moved", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await wait(300);

    document.body.append(chat.el);
    await wait(300);
    expect(chat.loading()).toEqual([LOADING]);

    await held.load("t1").answer([said("one")]);
    expect(chat.places()).toBe(0);
  });
});

describe("a conversation that does not load", () => {
  it("stops saying it when the store rejects", async () => {
    const held = heldStore();
    const chat = mount(held.store);
    await held.load("t1").answer([said("one")]);
    const picked = chat.el.switchThread("t2").catch((error: Error) => error.message);
    await wait(300);
    expect(chat.loading()).toEqual([LOADING]);

    await held.load("t2").fail();
    await held.load("t1").answer([said("one")]);

    expect(await picked).toBe("down");
    expect(chat.places()).toBe(0);
    expect(chat.drawn()).toEqual(["one"]);
  });

  it("is never said beside the line that it could not be loaded, nor while Try again loads", async () => {
    let failed = true;
    const held = heldStore({ loadFailed: () => failed });
    const chat = mount(held.store);
    await wait(300);
    expect(chat.loading()).toEqual([LOADING]);

    await held.load("t1").answer(null);
    expect(chat.failure()).toBe(DEFAULT_UI_STRINGS.conversationUnavailable);
    expect(chat.places()).toBe(0);

    chat.tryAgain();
    await wait(1000);
    expect(chat.places()).toBe(0);

    failed = false;
    await held.load("t1").answer([said("one")]);
    expect(chat.failure()).toBeNull();
    expect(chat.drawn()).toEqual(["one"]);
  });
});

describe("a conversation the server may keep, while the chat does not know yet", () => {
  const THREADS = {
    "data-threads-url": "/agent/threads/",
    "data-capabilities-url": "/agent/capabilities/",
  };
  let land: (response: Response) => void;

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", (url: string) =>
      url === THREADS["data-capabilities-url"]
        ? new Promise((resolve) => {
            land = resolve;
          })
        : Promise.resolve(Response.json([])),
    );
  });

  const unread = async () => {
    land(new Response("down", { status: 503 }));
    await wait(0);
    await wait(0);
  };

  it("says it until the chat does, where this tab has no copy", async () => {
    const held = heldStore();
    const chat = mount(held.store, THREADS);
    await held.load("t1").answer(null);
    await wait(300);
    expect(chat.loading()).toEqual([LOADING]);

    await unread();

    expect(chat.places()).toBe(0);
    expect(chat.failure()).toBe(DEFAULT_UI_STRINGS.conversationUnavailable);
  });

  it("stops saying it over this tab's copy, though the restore goes on", async () => {
    const held = heldStore();
    const chat = mount(held.store, THREADS);
    await wait(300);
    await held.load("t1").answer([said("one")]);

    expect(chat.el.hasAttribute("data-restoring")).toBe(true);
    expect(chat.drawn()).toEqual(["one"]);
    expect(chat.places()).toBe(0);
  });

  it("stops saying it when that copy failed to load too", async () => {
    const held = heldStore({ loadFailed: () => true });
    const chat = mount(held.store, THREADS);
    await wait(300);
    expect(chat.loading()).toEqual([LOADING]);
    await held.load("t1").answer(null);

    expect(chat.failure()).toBe(DEFAULT_UI_STRINGS.conversationUnavailable);
    expect(chat.places()).toBe(0);
  });
});
