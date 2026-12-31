/**
 * A conversation whose capabilities document is unread, or could not be read: the chat does not know
 * whether the server keeps it, so this tab's copy may be an older one and nothing is sent from it.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAPABILITIES_ERROR_EVENT,
  ELEMENT_TAG,
  SUBMIT_EVENT,
  THREAD_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";

const DOC = "/agent/capabilities/";
const OTHER_DOC = "/other/capabilities/";
const {
  conversationUnavailable: UNAVAILABLE,
  conversationOutdated: OUTDATED,
  conversationNotLoaded: NOT_SENT,
} = DEFAULT_UI_STRINGS;

/** What the server holds once a second page has added a turn to the one this tab knows. */
const WHOLE = ["user: one", "assistant: ok", "user: two", "assistant: second"];
const THEN_THREE = [...WHOLE, "user: three", "assistant: ok"];

const document_ = (...surfaces: string[]) => Response.json({ contractVersion: 1, surfaces });
const up = async () => document_("threads", "runs");
const down = async () => new Response("down", { status: 503 });

let server: FakeAgUiServer;
let answer: () => Promise<Response>;
/** The document and each conversation asked for, in order. */
let asked: string[];
let warn: ReturnType<typeof vi.spyOn>;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  sessionStorage.clear();
  server = new FakeAgUiServer();
  answer = up;
  asked = [];
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (url === DOC) {
      asked.push("document");
      return answer();
    }
    if (url === OTHER_DOC) {
      asked.push("other document");
      return up();
    }
    if (/\/threads\/.+/.test(url)) {
      asked.push("conversation");
    }
    return server.fetch(url, init);
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/** An answer held back until `land` gives it. */
function held() {
  let land: (response: Response) => void = () => {};
  answer = () =>
    new Promise((resolve) => {
      land = resolve;
    });
  return async (response: Response): Promise<void> => {
    land(response);
    await settle();
    await settle();
  };
}

function create(attributes: Record<string, string> = {}): AgUiChat {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    endpoint: "/agent/",
    "data-threads-url": "/agent/threads/",
    "data-runs-url": "/agent/runs/",
    "data-capabilities-url": DOC,
    "data-start-open": "",
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  return el;
}

function chatOf(el: AgUiChat) {
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  const texts = (selector: string) =>
    [...root.querySelectorAll(selector)].map((each) => each.textContent?.trim());
  return {
    el,
    root,
    input,
    drawn: () => texts(".message"),
    queued: () => texts(".queued-chip"),
    failure: () => root.querySelector(".load-failure-text")?.textContent ?? null,
    hint: () => {
      const hint = root.querySelector(".skill-hint") as HTMLElement;
      return hint.hidden ? null : hint.textContent;
    },
    type: async (text: string) => {
      input.value = text;
      (root.querySelector("button.send") as HTMLButtonElement).click();
      await settle();
    },
    tryAgain: async () => {
      root.querySelector<HTMLButtonElement>(".load-failure-retry")?.click();
      await settle();
      await settle();
    },
  };
}

async function mount(attributes: Record<string, string> = {}) {
  const el = create(attributes);
  document.body.append(el);
  await settle();
  return chatOf(el);
}

const NO_COPY = { "data-threads-cache": "false" };
const COPIES: readonly (readonly [string, Record<string, string>])[] = [
  ["an older copy in the tab", {}],
  ["no copy in the tab", NO_COPY],
];

/** A conversation of one turn begun in this tab, to which another page then added one. */
async function begun(attributes: Record<string, string> = {}): Promise<string> {
  const before = answer;
  answer = up;
  const chat = await mount(attributes);
  await chat.type("one");
  const threadId = chat.el.threadId as string;
  server.seed(threadId, "two", "second");
  server.posts.length = 0;
  asked = [];
  answer = before;
  return threadId;
}

/** A conversation left by a tool that moved the page, whose run is still to be resumed. */
async function navigated(): Promise<{ threadId: string; toolCallId: string }> {
  const before = answer;
  answer = up;
  const chat = await mount();
  server.answers.push({ call: "go_there" });
  chat.el.registerTool({
    name: "go_there",
    description: "Go",
    parameters: { type: "object", properties: {} },
    handler: () => new Promise(() => {}),
  });
  await chat.type("one");
  const threadId = chat.el.threadId as string;
  const call = server.threads.get(threadId)?.at(-1) as { toolCalls?: { id: string }[] };
  const toolCallId = call.toolCalls?.[0]?.id as string;
  chat.el.conversationStore.saveCheckpoint(threadId, { toolCallId });
  chat.el.remove();
  server.posts.length = 0;
  asked = [];
  answer = before;
  return { threadId, toolCallId };
}

const last = (messages: readonly Message[] | undefined) => messages?.at(-1);

describe.each(COPIES)("a conversation with %s, while the document is unread", (_, attributes) => {
  it("holds a message in its row, and sends it once onto the whole of it", async () => {
    const land = held();
    const threadId = await begun(attributes);
    const chat = await mount(attributes);

    await chat.type("three");
    expect(chat.queued()).toEqual(["three"]);
    expect(chat.input.value).toBe("");
    expect(chat.failure()).toBeNull();
    expect(server.posts).toEqual([]);

    await land(document_("threads"));
    expect(chat.queued()).toEqual([]);
    expect(server.posts).toHaveLength(1);
    expect(server.said(threadId)).toEqual(THEN_THREE);
    expect(chat.drawn()).toEqual(["one", "ok", "two", "second", "three", "ok"]);
  });

  it("has a host's send wait too, ahead of what was typed", async () => {
    const land = held();
    const threadId = await begun(attributes);
    const el = create(attributes);
    const submitted = vi.fn();
    el.addEventListener(SUBMIT_EVENT, submitted);
    document.body.append(el);
    const sent = el.sendMessage("three");
    await settle();
    await chatOf(el).type("four");
    expect(server.posts).toEqual([]);

    await land(document_("threads"));
    expect(await sent).toBe(true);
    await settle();
    expect(server.said(threadId)).toEqual([...THEN_THREE, "user: four", "assistant: ok"]);
    expect(submitted).toHaveBeenCalledTimes(2);
  });

  it("sends nothing after a failed read, and says so", async () => {
    answer = down;
    const threadId = await begun(attributes);
    const chat = await mount(attributes);
    expect(chat.failure()).toBe(attributes === NO_COPY ? UNAVAILABLE : OUTDATED);
    expect(chat.el.hasAttribute("data-restoring")).toBe(false);

    await chat.type("three");
    expect(chat.hint()).toBe(NOT_SENT);
    expect(chat.input.value).toBe("three");
    expect(await chat.el.sendMessage("three")).toBe(false);
    expect(await chat.el.run({ forwardedProps: {} })).toBe(false);
    expect(await chat.el.retryLastTurn()).toBe(false);
    expect(server.posts).toEqual([]);
    expect(server.said(threadId)).toEqual(WHOLE);
  });

  it("keeps a message that waited when the read fails, and sends it after Try again", async () => {
    const land = held();
    const threadId = await begun(attributes);
    const chat = await mount(attributes);
    await chat.type("three");
    await land(await down());
    expect(chat.failure()).not.toBeNull();
    expect(chat.queued()).toEqual(["three"]);
    expect(server.posts).toEqual([]);

    answer = up;
    asked = [];
    await chat.tryAgain();
    expect(asked.slice(0, 2)).toEqual(["document", "conversation"]);
    expect(chat.failure()).toBeNull();
    expect(chat.queued()).toEqual([]);
    expect(server.posts).toHaveLength(1);
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });
});

describe("while the document is unread", () => {
  it("draws the tab's copy at once, without a Retry to press, and then the server's", async () => {
    const land = held();
    const threadId = await begun();
    const el = create();
    const threads: string[] = [];
    el.addEventListener(THREAD_EVENT, (event) => {
      threads.push((event as CustomEvent<{ threadId: string }>).detail.threadId);
    });
    document.body.append(el);
    await settle();
    const chat = chatOf(el);
    expect(chat.drawn()).toEqual(["one", "ok"]);
    expect(threads).toEqual([threadId]);
    expect(el.hasAttribute("data-restoring")).toBe(true);
    expect(await el.retryLastTurn()).toBe(false);

    await land(document_("threads"));
    expect(chat.drawn()).toEqual(["one", "ok", "two", "second"]);
    expect(el.hasAttribute("data-restoring")).toBe(false);
    expect(server.posts).toEqual([]);
  });

  it("offers no run from the checkpoints, whose route the document has yet to name", async () => {
    held();
    await begun();
    expect(server.runs).not.toEqual([]);
    const chat = await mount();
    chat.el.openCheckpoints();
    await settle();
    expect(chat.root.querySelector(".checkpoint-row")).toBeNull();
  });

  it("does not resume the run a navigating tool left, until the server's copy is there", async () => {
    const { threadId, toolCallId } = await navigated();
    const land = held();
    const chat = await mount();
    expect(server.posts).toEqual([]);
    expect(await chat.el.sendMessage("no")).toBe(false);
    await chat.el.stop();
    await chat.type("after");
    expect(chat.queued()).toEqual(["after"]);

    await land(await down());
    expect(server.posts).toEqual([]);
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toEqual({ toolCallId });

    answer = up;
    await chat.tryAgain();
    expect(last(server.posts[0]?.messages)).toMatchObject({ role: "tool", toolCallId });
    expect(server.posts).toHaveLength(2);
    expect(last(server.posts[1]?.messages)).toMatchObject({ content: "after" });
  });

  it("forgets that run when a new chat is started from the failed load", async () => {
    const threadId = await begun();
    answer = down;
    const store = (await mount()).el.conversationStore;
    store.saveCheckpoint(threadId, { toolCallId: "call" });
    const chat = await mount();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).not.toBeNull();
    chat.el.newChat();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toBeNull();
  });

  it("goes on holding after a Stop, which ends the send that waited", async () => {
    const land = held();
    const threadId = await begun();
    const chat = await mount();
    const sent = chat.el.sendMessage("three");
    await chat.el.stop();
    await chat.type("four");
    expect(chat.queued()).toEqual(["four"]);
    expect(server.posts).toEqual([]);

    await land(document_("threads"));
    expect(await sent).toBe(false);
    expect(server.said(threadId)).toEqual([...WHOLE, "user: four", "assistant: ok"]);
  });

  it("drops the send that waited when a new chat is started, which sends at once", async () => {
    const land = held();
    const threadId = await begun();
    const chat = await mount();
    const sent = chat.el.sendMessage("three");
    chat.el.newChat();
    expect(await sent).toBe(false);
    expect(chat.el.hasAttribute("data-restoring")).toBe(false);
    await chat.type("hello");
    expect(server.posts.map((post) => last(post.messages)?.content)).toEqual(["hello"]);

    await land(document_("threads"));
    expect(server.posts).toHaveLength(1);
    expect(server.said(threadId)).toEqual(WHOLE);
  });

  it("drops the send that waited when the host starts a new chat after the remount", async () => {
    const land = held();
    const threadId = await begun();
    const chat = await mount();
    let open = () => {};
    server.gate = new Promise((resolve) => {
      open = resolve;
    });
    const sent = chat.el.sendMessage("three");
    await land(document_("threads"));
    // The server's copy is still loading, so the restore that waited for the document leaves this.
    expect(chat.el.hasAttribute("data-restoring")).toBe(true);
    chat.el.newChat();
    open();
    expect(await sent).toBe(false);
    expect(server.said(threadId)).toEqual(WHOLE);
  });

  it("draws nothing into a new chat when the read then fails", async () => {
    const land = held();
    await begun();
    const chat = await mount();
    chat.el.newChat();
    await land(await down());
    expect(chat.failure()).toBeNull();
    expect(chat.drawn()).toEqual([]);
  });

  it("holds on after the chat is moved", async () => {
    const land = held();
    const threadId = await begun();
    const chat = await mount();
    document.body.appendChild(document.createElement("div")).append(chat.el);
    await settle();
    await chat.type("three");
    expect(chat.queued()).toEqual(["three"]);
    await land(document_("threads"));
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("holds a conversation the person switches to", async () => {
    const land = held();
    const threadId = await begun();
    const chat = await mount();
    chat.el.newChat();
    void chat.el.switchThread(threadId);
    await settle();
    await chat.type("three");
    expect(chat.queued()).toEqual(["three"]);
    await land(document_("threads"));
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("takes the document up when it lands before a slow store has answered", async () => {
    const land = held();
    const threadId = await begun();
    const el = create();
    const store = new MemoryStore();
    store.setActiveThread(threadId);
    store.loadMessages = () => new Promise(() => {});
    el.conversationStore = store;
    document.body.append(el);
    await settle();
    await chatOf(el).type("three");
    await land(document_("threads"));
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("lets go when the tab's own copy cannot be read", async () => {
    held();
    const el = create();
    const store = new MemoryStore();
    store.setActiveThread("kept");
    store.loadMessages = () => Promise.reject(new Error("no"));
    el.conversationStore = store;
    vi.spyOn(store, "threadId").mockReturnValue("kept");
    const thrown = vi.fn();
    process.once("unhandledRejection", thrown);
    document.body.append(el);
    await settle();
    expect(el.hasAttribute("data-restoring")).toBe(false);
  });
});

describe("the run a navigating tool left, while the document is unread", () => {
  const refuse = () => new Response("down", { status: 500 });

  /** Hold each read of a conversation until the returned function is called. */
  function slowServer(): () => Promise<void> {
    let open: () => void = () => {};
    server.gate = new Promise((resolve) => {
      open = resolve;
    });
    return async () => {
      open();
      await settle();
      await settle();
    };
  }

  function move(el: AgUiChat): void {
    el.remove();
    document.body.append(el);
  }

  /** That it is resumed, once, and that two loads of the page after it post nothing more. */
  async function expectResumedOnce(toolCallId: string): Promise<void> {
    expect(server.posts).toHaveLength(1);
    expect(last(server.posts[0]?.messages)).toMatchObject({ role: "tool", toolCallId });
    await mount();
    await settle();
    await mount();
    await settle();
    expect(server.posts).toHaveLength(1);
  }

  type Until = (el: AgUiChat) => void;
  it.each<[string, Until]>([
    ["at once", () => {}],
    ["after a move in the page", move],
    [
      "after two moves in the page",
      (el) => {
        move(el);
        move(el);
      },
    ],
    ["after the page called reload()", (el) => void el.reload()],
  ])("outlives a conversation that fails to load, the document read %s", async (_, meanwhile) => {
    const { threadId, toolCallId } = await navigated();
    const land = held();
    const chat = await mount();
    meanwhile(chat.el);
    await settle();
    server.threadsRefuse = refuse;
    await land(document_("threads", "runs"));
    expect(chat.failure()).not.toBeNull();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toEqual({ toolCallId });
    expect(server.posts).toEqual([]);

    server.threadsRefuse = null;
    await chat.tryAgain();
    expect(chat.failure()).toBeNull();
    await expectResumedOnce(toolCallId);
  });

  it("outlives a load of the page while the conversation loads", async () => {
    const { threadId, toolCallId } = await navigated();
    const land = held();
    const chat = await mount();
    const open = slowServer();
    await land(document_("threads", "runs"));
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toEqual({ toolCallId });

    answer = up;
    await mount();
    expect(server.posts).toEqual([]);
    await open();
    await expectResumedOnce(toolCallId);
  });

  it("outlives a failed read, and then a Try again whose conversation fails to load", async () => {
    answer = down;
    const { threadId, toolCallId } = await navigated();
    const chat = await mount();
    answer = up;
    server.threadsRefuse = refuse;
    await chat.tryAgain();
    expect(chat.failure()).not.toBeNull();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toEqual({ toolCallId });

    server.threadsRefuse = null;
    await chat.tryAgain();
    await expectResumedOnce(toolCallId);
  });

  it("outlives a move in the page, when the read then fails", async () => {
    const { threadId, toolCallId } = await navigated();
    const land = held();
    const chat = await mount();
    move(chat.el);
    await land(await down());
    expect(chat.failure()).not.toBeNull();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toEqual({ toolCallId });

    answer = up;
    await chat.tryAgain();
    await expectResumedOnce(toolCallId);
  });

  it("outlives a move in the page while the conversation loads, without a document", async () => {
    const { threadId, toolCallId } = await navigated();
    const open = slowServer();
    server.threadsRefuse = refuse;
    const chat = await mount({ "data-capabilities-url": "" });
    move(chat.el);
    await open();
    expect(asked).toEqual(["conversation", "conversation"]);
    expect(chat.failure()).not.toBeNull();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toEqual({ toolCallId });

    server.threadsRefuse = null;
    await chat.tryAgain();
    await expectResumedOnce(toolCallId);
  });

  it("outlives a move over a store of the page's own, which the server's threads wrap", async () => {
    const { toolCallId } = await navigated();
    const store = new MemoryStore();
    const [threadId] = [...server.threads.keys()] as [string];
    store.setActiveThread(threadId);
    store.saveMessages(threadId, server.threads.get(threadId) as Message[]);
    store.saveCheckpoint(threadId, { toolCallId });
    const land = held();
    const el = create();
    el.conversationStore = store;
    document.body.append(el);
    await settle();
    server.threadsRefuse = refuse;
    await land(document_("threads"));
    expect(chatOf(el).failure()).not.toBeNull();
    expect(store.loadCheckpoint(threadId)).toEqual({ toolCallId });
  });

  it("is there for the next page when the chat was taken off this one", async () => {
    const { toolCallId } = await navigated();
    const land = held();
    const chat = await mount();
    chat.el.remove();
    await land(document_("threads", "runs"));
    expect(server.posts).toEqual([]);

    answer = up;
    await mount();
    await settle();
    await expectResumedOnce(toolCallId);
  });

  type Leave = (el: AgUiChat) => void;
  const LEAVING: readonly (readonly [string, Leave])[] = [
    ["a new chat", (el) => el.newChat()],
    ["another conversation", (el) => void el.switchThread("elsewhere")],
  ];

  it.each(LEAVING)("ends with %s begun while the document is unread", async (_, leave) => {
    const { threadId } = await navigated();
    const land = held();
    const chat = await mount();
    leave(chat.el);
    move(chat.el);
    await land(document_("threads", "runs"));
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toBeNull();
    await chat.el.switchThread(threadId);
    await settle();
    expect(server.posts).toEqual([]);
  });

  it.each(LEAVING)("ends with %s begun while the conversation loads", async (_, leave) => {
    const { threadId } = await navigated();
    const land = held();
    const chat = await mount();
    const open = slowServer();
    await land(document_("threads", "runs"));
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).not.toBeNull();
    leave(chat.el);
    await open();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toBeNull();
    await chat.el.switchThread(threadId);
    await settle();
    expect(server.posts).toEqual([]);
  });

  it("ends with a Stop once it is resumed", async () => {
    const { threadId, toolCallId } = await navigated();
    const land = held();
    const chat = await mount();
    server.answers.push({ hang: true, started: true });
    await land(document_("threads", "runs"));
    expect(server.posts).toHaveLength(1);
    await chat.el.stop();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toBeNull();
    answer = up;
    await expectResumedOnce(toolCallId);
  });
});

describe("a promise of the page's, when the document lands during it", () => {
  type Open = (el: AgUiChat, threadId: string) => Promise<void>;
  const OPEN: readonly (readonly [string, Open])[] = [
    ["reload()", (el) => el.reload()],
    [
      "switchThread()",
      (el, threadId) => {
        el.newChat();
        return el.switchThread(threadId);
      },
    ],
  ];

  /** The document has named the threads, and the conversation is still being read. */
  async function opened(open: Open, refuse: (() => Response) | null = null) {
    const threadId = await begun();
    const land = held();
    const chat = await mount();
    let answerRead: () => void = () => {};
    server.gate = new Promise((resolve) => {
      answerRead = resolve;
    });
    server.threadsRefuse = refuse;
    const settled = vi.fn();
    const done = open(chat.el, threadId).finally(settled);
    await land(document_("threads"));
    expect(settled).not.toHaveBeenCalled();
    expect(chat.el.hasAttribute("data-restoring")).toBe(true);
    return { chat, done, answerRead, settled };
  }

  it.each(OPEN)("%s resolves with the server's copy on screen", async (_, open) => {
    const { chat, done, answerRead } = await opened(open);
    answerRead();
    await done;
    expect(chat.drawn()).toEqual(["one", "ok", "two", "second"]);
    expect(chat.el.hasAttribute("data-restoring")).toBe(false);
  });

  it.each(OPEN)(
    "%s resolves when that could not be loaded, and the chat says so",
    async (_, open) => {
      const { chat, done, answerRead } = await opened(
        open,
        () => new Response("down", { status: 500 }),
      );
      answerRead();
      await done;
      expect(chat.failure()).not.toBeNull();
      expect(chat.el.hasAttribute("data-restoring")).toBe(false);
    },
  );

  it.each(OPEN)("%s waits through a move that follows", async (_, open) => {
    const { chat, done, answerRead, settled } = await opened(open);
    let answerNext: () => void = () => {};
    server.gate = new Promise((resolve) => {
      answerNext = resolve;
    });
    chat.el.remove();
    document.body.append(chat.el);
    answerRead();
    await settle();
    expect(settled).not.toHaveBeenCalled();
    answerNext();
    await done;
    expect(chat.drawn()).toEqual(["one", "ok", "two", "second"]);
  });
});

describe("a document the page names after the chat connected", () => {
  /** A chat that connected without either URL, and has both by now. */
  async function mountThenName() {
    const el = create();
    el.removeAttribute("data-threads-url");
    el.removeAttribute("data-capabilities-url");
    document.body.append(el);
    await settle();
    el.setAttribute("data-threads-url", "/agent/threads/");
    el.setAttribute("data-capabilities-url", DOC);
    asked = [];
    return chatOf(el);
  }

  it("is read, once, by the load that needs it", async () => {
    const threadId = await begun();
    const chat = await mountThenName();
    await chat.el.reload();
    expect(asked).toEqual(["document", "conversation"]);
    expect(chat.failure()).toBeNull();
    expect(chat.drawn()).toEqual(["one", "ok", "two", "second"]);
    await chat.type("three");
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("is read again by Try again when that read failed", async () => {
    await begun();
    const chat = await mountThenName();
    answer = down;
    await chat.el.reload();
    expect(chat.failure()).toBe(OUTDATED);
    expect(asked).toEqual(["document"]);
    answer = up;
    await chat.tryAgain();
    expect(asked).toEqual(["document", "document", "conversation"]);
    expect(chat.drawn()).toEqual(["one", "ok", "two", "second"]);
  });

  it.each<[string, () => Promise<Response>]>([
    ["names the threads", up],
    ["names none", async () => document_("tools")],
    ["could not be read", down],
  ])("is waited for in place of one asked for already that %s", async (_, first) => {
    const threadId = await begun();
    const land = held();
    const chat = await mount();
    asked = [];
    await chat.type("three");
    chat.el.setAttribute("data-capabilities-url", OTHER_DOC);
    await land(await first());
    expect(asked).toEqual(["other document", "conversation"]);
    expect(chat.failure()).toBeNull();
    expect(server.posts).toHaveLength(1);
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("holds a conversation until it is read, though the one before named no threads", async () => {
    const threadId = await begun();
    answer = async () => document_("tools");
    const chat = await mount();
    chat.el.setAttribute("data-capabilities-url", OTHER_DOC);
    asked = [];
    await chat.el.reload();
    expect(asked).toEqual(["other document", "conversation"]);
    await chat.type("three");
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });
});

describe("a conversation begun on this page, drawn again after a refused approval", () => {
  it("is not held, though the document could not be read", async () => {
    answer = down;
    const chat = await mount();
    server.answers.push({ approval: "delete_card" }, { refuse: 409 });
    await chat.type("delete it");
    (chat.root.querySelector(".approval-btn--approve") as HTMLButtonElement).click();
    await settle();
    await settle();
    expect(chat.failure()).toBeNull();
    await chat.type("go on");
    expect(server.posts.map((post) => last(post.messages)?.content).at(-1)).toBe("go on");
  });
});

describe("data-threads-url set on the page, without a document", () => {
  it("holds nothing", async () => {
    const el = create({ "data-capabilities-url": "" });
    el.removeAttribute("data-threads-url");
    document.body.append(el);
    await settle();
    const chat = chatOf(el);
    await chat.type("one");
    const store = el.conversationStore;
    el.setAttribute("data-threads-url", "/agent/threads/");
    await el.reload();
    // Nor is the chat put on the page again, which would build the store anew.
    expect(el.conversationStore).toBe(store);
    expect(chat.failure()).toBeNull();
    await chat.type("two");
    expect(server.posts).toHaveLength(2);
  });
});

describe("a document that lands while the chat is busy", () => {
  it("cuts no run short in a conversation begun while another waited for it", async () => {
    const threadId = await begun();
    const land = held();
    const chat = await mount();
    chat.el.newChat();
    server.answers.push({ hang: true, started: true });
    await chat.type("hello");
    await land(document_("threads"));
    expect(chat.el.running).toBe(true);

    await chat.el.switchThread(threadId);
    await settle();
    expect(chat.failure()).toBeNull();
    await chat.type("three");
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("is taken up by the restore of the conversation opened next", async () => {
    const threadId = await begun();
    const land = held();
    const el = create();
    // A new conversation that a store of the host's is slow to say is empty.
    const store = new MemoryStore();
    const load = store.loadMessages.bind(store);
    let open = () => {};
    store.loadMessages = async (id) => {
      await new Promise<void>((resolve) => {
        open = resolve;
      });
      return load(id);
    };
    store.saveMessages(threadId, [{ id: "u", role: "user", content: "one" }]);
    store.newThread();
    el.conversationStore = store;
    document.body.append(el);
    await settle();
    await land(document_("threads"));

    void el.switchThread(threadId);
    const chat = chatOf(el);
    await chat.type("three");
    open();
    await settle();
    await settle();
    expect(chat.failure()).toBeNull();
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });
});

describe("a document that could not be read", () => {
  it("is asked for again by Try again, which fails again and holds what was sent meanwhile", async () => {
    answer = down;
    const threadId = await begun();
    const chat = await mount();
    const line = chat.root.querySelector(".load-failure");
    asked = [];
    const land = held();
    await chat.tryAgain();
    await chat.type("three");
    expect(chat.queued()).toEqual(["three"]);
    await land(await down());
    expect(asked).toEqual(["document"]);
    expect(chat.root.querySelector(".load-failure")).toBe(line);
    expect(chat.queued()).toEqual(["three"]);
    expect(server.posts).toEqual([]);

    answer = up;
    await chat.tryAgain();
    expect(server.posts).toHaveLength(1);
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("stops asking for it once the person has left", async () => {
    answer = down;
    await begun();
    const chat = await mount();
    const land = held();
    await chat.tryAgain();
    chat.el.newChat();
    await chat.type("hello");
    await land(document_("tools"));
    expect(chat.failure()).toBeNull();
    expect(chat.drawn()).toEqual(["hello", "ok"]);
  });

  it("is asked for once by two calls, and a send that waits outlives the second", async () => {
    answer = down;
    const threadId = await begun();
    const chat = await mount();
    asked = [];
    const land = held();
    void chat.el.retryCapabilities();
    const sent = chat.el.sendMessage("three");
    void chat.el.retryCapabilities();
    await land(document_("threads"));
    expect(await sent).toBe(true);
    expect(asked.filter((each) => each === "document")).toHaveLength(1);
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("leaves a conversation begun on this page as it is when it is read again", async () => {
    answer = down;
    const chat = await mount();
    await chat.type("one");
    await chat.el.retryCapabilities();
    await settle();
    expect(chat.failure()).toBeNull();
    expect(chat.drawn()).toEqual(["one", "ok"]);
  });

  it.each<[string, (el: AgUiChat) => Promise<unknown>]>([
    ["retryCapabilities()", (el) => el.retryCapabilities()],
    ["getCapabilities({ retry: true })", (el) => el.getCapabilities({ retry: true })],
    ["reload()", (el) => el.reload()],
  ])("lets go of the conversation when %s reads it", async (_, again) => {
    answer = down;
    const threadId = await begun();
    const chat = await mount();
    expect(chat.failure()).toBe(OUTDATED);
    await again(chat.el);
    expect(chat.failure()).toBe(OUTDATED);

    answer = up;
    await again(chat.el);
    await settle();
    expect(chat.failure()).toBeNull();
    await chat.type("three");
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  it("lets go when a listener of the event has it read again", async () => {
    answer = down;
    const threadId = await begun();
    const el = create();
    let land: (response: Response) => Promise<void> = async () => {};
    el.addEventListener(CAPABILITIES_ERROR_EVENT, () => {
      land = held();
      void el.retryCapabilities();
    });
    document.body.append(el);
    await settle();
    expect(chatOf(el).failure()).toBeNull();
    await chatOf(el).type("three");
    expect(chatOf(el).queued()).toEqual(["three"]);
    await land(document_("threads"));
    expect(server.said(threadId)).toEqual(THEN_THREE);
  });

  type Again = (chat: ReturnType<typeof chatOf>) => Promise<unknown>;
  const press: Again = (chat) => chat.tryAgain();
  const call: Again = (chat) => chat.el.retryCapabilities();

  it.each<[string, string, () => Response, Again]>([
    ["names no threads", "Try again", () => document_("tools"), press],
    ["names no threads", "the page", () => document_("tools"), call],
    ["is not there", "Try again", () => new Response("", { status: 404 }), press],
  ])(
    "leaves the tab's conversation in use when one that %s is read by %s",
    async (_, __, later, again) => {
      answer = down;
      await begun();
      const chat = await mount();
      await chat.type("three");
      answer = async () => later();
      await again(chat);
      await settle();
      expect(chat.failure()).toBeNull();
      expect(chat.drawn()).toEqual(["one", "ok"]);
      await chat.type("four");
      expect(last(server.posts[0]?.messages)).toMatchObject({ content: "four" });
    },
  );

  it("gives a keyboard's focus to the composer when the button goes", async () => {
    answer = down;
    await begun();
    const chat = await mount();
    const button = chat.root.querySelector(".load-failure-retry") as HTMLButtonElement;
    button.focus();
    vi.spyOn(button, "matches").mockReturnValue(true);
    answer = up;
    await chat.tryAgain();
    expect(chat.root.activeElement).toBe(chat.input);
  });

  it("keeps the line while a store fails by itself, whatever the document then says", async () => {
    answer = down;
    const el = create();
    const store = new MemoryStore();
    vi.spyOn(store, "threadId").mockReturnValue("kept");
    el.conversationStore = Object.assign(store, { loadFailed: () => true });
    document.body.append(el);
    await settle();
    answer = async () => document_("tools");
    await chatOf(el).tryAgain();
    expect(chatOf(el).failure()).toBe(UNAVAILABLE);
  });

  it("is not asked for again for a store that failed by itself where there is none", async () => {
    answer = async () => new Response("", { status: 404 });
    const el = create();
    const store = new MemoryStore();
    vi.spyOn(store, "threadId").mockReturnValue("kept");
    el.conversationStore = Object.assign(store, { loadFailed: () => true });
    document.body.append(el);
    await settle();
    asked = [];
    await chatOf(el).tryAgain();
    expect(chatOf(el).failure()).toBe(UNAVAILABLE);
    expect(asked).toEqual([]);
  });
});

describe("a read that never answers", () => {
  it("ends as failed after ten seconds, and a late answer changes nothing", async () => {
    let signal: AbortSignal | null | undefined;
    const threadId = await begun();
    const land = held();
    const inner = fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (url === DOC) {
        ({ signal } = init as RequestInit);
      }
      return inner(url, init);
    });
    const failures = vi.fn();
    vi.useFakeTimers();
    const el = create();
    el.addEventListener(CAPABILITIES_ERROR_EVENT, (event) => {
      failures((event as CustomEvent).detail);
    });
    document.body.append(el);
    const chat = chatOf(el);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(chat.failure()).toBeNull();
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(chat.failure()).toBe(OUTDATED);
    expect(signal?.aborted).toBe(true);
    expect(failures.mock.calls).toEqual([[{ url: DOC, status: 0 }]]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("within 10 seconds"));

    vi.useRealTimers();
    await land(document_("threads"));
    expect(chat.failure()).toBe(OUTDATED);
    expect(chat.drawn()).toEqual(["one", "ok"]);
    await chat.type("three");
    expect(server.said(threadId)).toEqual(WHOLE);
  });
});

describe("what sends at once", () => {
  it.each<[string, () => Promise<Response>]>([
    ["is unread", () => new Promise(() => {})],
    ["could not be read", down],
  ])("a new conversation, whose document %s, turn after turn", async (_, unread) => {
    answer = unread;
    const chat = await mount();
    await chat.type("one");
    await chat.type("two");
    expect(chat.failure()).toBeNull();
    expect(server.said(chat.el.threadId as string)).toEqual([
      "user: one",
      "assistant: ok",
      "user: two",
      "assistant: ok",
    ]);
  });

  it.each<[string, Record<string, string>, () => Promise<Response>]>([
    ["the document answers 404", {}, async () => new Response("", { status: 404 })],
    ["the document names no threads", {}, async () => document_("tools")],
    ["the chat has no data-threads-url", { "data-threads-url": "" }, down],
    ["the chat has no data-capabilities-url", { "data-capabilities-url": "" }, down],
  ])("a conversation when %s", async (_, attributes, unread) => {
    await begun();
    answer = unread;
    const el = create(attributes);
    if (attributes["data-threads-url"] === "") {
      el.removeAttribute("data-threads-url");
    }
    document.body.append(el);
    await settle();
    const chat = chatOf(el);
    expect(chat.failure()).toBeNull();
    expect(el.hasAttribute("data-restoring")).toBe(false);
    await chat.type("three");
    expect(server.posts).toHaveLength(1);
    expect(last(server.posts[0]?.messages)).toMatchObject({ content: "three" });
  });

  it("what waited for a document that then names no threads", async () => {
    const land = held();
    await begun();
    const chat = await mount();
    await chat.type("three");
    const told = vi.fn();
    chat.el.addEventListener(THREAD_EVENT, told);
    await land(document_());
    expect(told).not.toHaveBeenCalled();
    expect(chat.queued()).toEqual([]);
    expect(server.posts).toHaveLength(1);
    expect(chat.drawn()).toEqual(["one", "ok", "three", "ok"]);
  });
});
