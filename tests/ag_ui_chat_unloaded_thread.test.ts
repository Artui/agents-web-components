/**
 * A thread that could not be loaded: the chat says so and sends nothing into it, because a run
 * posts the whole conversation and the server stores what it is posted. The server here does that.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, SUGGESTIONS_ACTIVITY_TYPE, THREAD_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";

const THREAD = "opened";
const UNAVAILABLE =
  "This conversation couldn't be loaded. You can send a message once it has loaded.";
const OUTDATED =
  "This conversation couldn't be loaded, so newer messages may be missing here. You can send a message once it has loaded.";
const NOT_FINISHED = DEFAULT_UI_STRINGS.callNotFinished;
const NOT_SENT =
  "The conversation couldn't be loaded from the server, so nothing was sent. Try again.";

const FAILURES: readonly (readonly [string, () => Response])[] = [
  ["a 503", () => new Response("down", { status: 503 })],
  ["a 401", () => new Response("{}", { status: 401 })],
  [
    "no connection",
    () => {
      throw new TypeError("Failed to fetch");
    },
  ],
  [
    "a page in place of JSON",
    () => new Response("<!doctype html><title>Sign in</title>", { status: 200 }),
  ],
];
const [[, down]] = FAILURES as readonly [readonly [string, () => Response]];

let server: FakeAgUiServer;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  sessionStorage.clear();
  server = new FakeAgUiServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

function chatOf(el: AgUiChat) {
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  const retry = () => root.querySelector<HTMLButtonElement>(".messages-wrap .load-failure-retry");
  return {
    el,
    root,
    input,
    retry,
    drawn: () => [...root.querySelectorAll(".message")].map((bubble) => bubble.textContent?.trim()),
    failure: () => root.querySelector(".messages-wrap .load-failure-text")?.textContent ?? null,
    said: () => root.querySelector('.sr-only[role="status"]')?.textContent,
    hint: () => {
      const hint = root.querySelector(".skill-hint") as HTMLElement;
      return hint.hidden ? null : hint.textContent;
    },
    queued: () => [...root.querySelectorAll(".queued-chip")].map((chip) => chip.textContent),
    press: () => (root.querySelector("button.send") as HTMLButtonElement).click(),
    type: async (text: string) => {
      input.value = text;
      (root.querySelector("button.send") as HTMLButtonElement).click();
      await settle();
    },
    tryAgain: async () => {
      retry()?.click();
      await settle();
    },
  };
}

function create(attributes: Record<string, string> = {}): AgUiChat {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", "/agent/threads/");
  el.setAttribute("data-runs-url", "/agent/runs/");
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  return el;
}

async function mount(attributes: Record<string, string> = {}) {
  const el = create(attributes);
  document.body.append(el);
  await settle();
  return chatOf(el);
}

/** A chat that opened a stored thread it has no copy of, while the server fails. */
async function openedWhile(fail: () => Response, attributes: Record<string, string> = {}) {
  server.seed(THREAD, "one", "first");
  server.seed(THREAD, "two", "second");
  const chat = await mount(attributes);
  server.threadsRefuse = fail;
  await chat.el.switchThread(THREAD);
  await settle();
  return chat;
}

/** A chat reloaded while the server fails, whose tab holds one turn of the two the server has. */
async function reloadedWhile(fail: () => Response, attributes: Record<string, string> = {}) {
  const before = await mount(attributes);
  await before.type("one");
  const threadId = before.el.threadId as string;
  server.seed(threadId, "two", "second");
  server.posts.length = 0;
  server.threadsRefuse = fail;
  return { threadId, ...(await mount(attributes)) };
}

const contents = (messages: readonly Message[] | undefined) =>
  messages?.map((message) => message.content);

describe("a thread that could not be loaded", () => {
  it.each(FAILURES)("sends nothing into it, and says so, after %s", async (_, fail) => {
    const chat = await openedWhile(fail);

    await chat.type("three");

    expect(server.posts).toEqual([]);
    expect(chat.input.value).toBe("three");
    expect(chat.hint()).toBe(NOT_SENT);
    expect(chat.failure()).toBe(UNAVAILABLE);
    expect(chat.el.hasAttribute("data-empty")).toBe(false);
  });

  it.each(FAILURES)(
    "sends nothing under the older copy this tab holds, after %s",
    async (_, fail) => {
      const chat = await reloadedWhile(fail);

      await chat.type("three");

      expect(server.posts).toEqual([]);
      expect(server.said(chat.threadId)).toHaveLength(4);
      expect(chat.drawn()).toEqual(["one", "ok"]);
      expect(chat.failure()).toBe(OUTDATED);
      expect(chat.root.querySelector(".message-action--retry")).toBeNull();
    },
  );

  it.each([
    ["with nothing in the tab", () => openedWhile(down), ["one", "first", "two", "second"]],
    ["with an older copy", () => reloadedWhile(down), ["one", "ok", "two", "second"]],
  ])("draws all of it once it loads, and sends all of it, %s", async (_, open, whole) => {
    const chat = await open();
    await chat.type("three");
    server.threadsRefuse = null;

    await chat.tryAgain();

    expect(chat.drawn()).toEqual(whole);
    expect(chat.failure()).toBeNull();
    expect(chat.hint()).toBeNull();
    expect(chat.el.threadTitle).toBe("one");
    expect(server.posts).toEqual([]);
    chat.press();
    await settle();
    expect(contents(server.posts[0]?.messages)).toEqual([...whole, "three"]);
  });

  it("lists the conversations again once it loads, since the list failed with it", async () => {
    const chat = await openedWhile(down);
    const rows = () => chat.root.querySelectorAll(".drawer-row").length;
    expect(rows()).toBe(0);

    server.threadsRefuse = null;
    await chat.tryAgain();

    expect(rows()).toBe(1);
  });

  it("keeps what is on screen, and the block, when it fails again", async () => {
    const chat = await reloadedWhile(down);
    const button = chat.retry();
    let answer = () => {};
    server.gate = new Promise((resolve) => {
      answer = resolve;
    });

    await chat.tryAgain();
    expect(button?.getAttribute("aria-busy")).toBe("true");
    expect(chat.drawn()).toEqual(["one", "ok"]);
    answer();
    await settle();

    expect(chat.retry()).toBe(button);
    expect(button?.getAttribute("aria-busy")).toBe("false");
    expect(chat.drawn()).toEqual(["one", "ok"]);
    await chat.type("three");
    expect(server.posts).toEqual([]);
  });

  it("announces each failure", async () => {
    const chat = await openedWhile(down);
    const region = chat.root.querySelector('.sr-only[role="status"]') as HTMLElement;
    const heard: string[] = [];
    new MutationObserver(() => heard.push(region.textContent ?? "")).observe(region, {
      childList: true,
    });
    expect(chat.said()).toBe(UNAVAILABLE);

    vi.useFakeTimers();
    chat.retry()?.click();
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();

    expect(heard).toContain(UNAVAILABLE);
  });

  it("is not announced behind a collapsed chat until that opens", async () => {
    const chat = await openedWhile(down, { collapsed: "" });
    expect(chat.el.collapsed).toBe(true);
    expect(chat.said()).toBe("");

    chat.el.setCollapsed(false);

    expect(chat.said()).toBe(UNAVAILABLE);
  });

  it("gives a keyboard's focus to the composer when the button goes", async () => {
    const chat = await openedWhile(down);
    server.threadsRefuse = null;
    const button = chat.retry() as HTMLButtonElement;
    button.focus();
    vi.spyOn(button, "matches").mockImplementation((selector) => selector === ":focus-visible");

    await chat.tryAgain();

    expect(chat.root.activeElement).toBe(chat.input);
  });

  it("leaves the focus alone for a pointer", async () => {
    const chat = await openedWhile(down);
    server.threadsRefuse = null;
    chat.input.blur();
    vi.spyOn(chat.retry() as HTMLButtonElement, "matches").mockReturnValue(false);

    await chat.tryAgain();

    expect(chat.drawn()).toHaveLength(4);
    expect(chat.root.activeElement).not.toBe(chat.input);
  });

  it("takes its words from the string table", async () => {
    const el = create();
    el.strings = {
      conversationUnavailable: "Nicht geladen",
      conversationTryAgain: "Erneut",
    };
    document.body.append(el);
    await settle();
    server.seed(THREAD, "one", "first");
    server.threadsRefuse = down;
    await el.switchThread(THREAD);
    const chat = chatOf(el);

    expect(chat.failure()).toBe("Nicht geladen");
    expect(chat.retry()?.textContent).toBe("Erneut");
  });
});

describe("a thread opened again while its first load is out", () => {
  it.each([
    ["before the good answer", [0, 1]],
    ["after the good answer", [1, 0]],
  ])("is drawn and takes a send when the first load fails %s", async (_, order) => {
    server.seed(THREAD, "one", "first");
    const chat = await mount();
    const answers: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url === `/agent/threads/${THREAD}/`
        ? new Promise<Response>((resolve) => answers.push(resolve))
        : server.fetch(url, init),
    );
    for (const threadId of [THREAD, "other", THREAD]) {
      void chat.el.switchThread(threadId);
      await settle();
    }
    const replies = [down(), await server.fetch(`/agent/threads/${THREAD}/`)];

    for (const index of order) {
      answers[index]?.(replies[index] as Response);
      await settle();
    }

    expect(chat.failure()).toBeNull();
    expect(chat.drawn()).toEqual(["one", "first"]);
    await chat.type("two");
    expect(contents(server.posts[0]?.messages)).toEqual(["one", "first", "two"]);
  });
});

describe("every other way to send into it", () => {
  it("refuses a host's send, a run for an action and a retry", async () => {
    const chat = await reloadedWhile(down);

    await expect(chat.el.sendMessage("three")).resolves.toBe(false);
    await expect(chat.el.run({ forwardedProps: { pressed: "ok" } })).resolves.toBe(false);
    await expect(chat.el.retryLastTurn()).resolves.toBe(false);

    expect(server.posts).toEqual([]);
    expect(chat.drawn()).toEqual(["one", "ok"]);
    expect(chat.hint()).toBe(NOT_SENT);
  });

  it("refuses a host's send that waited for the load", async () => {
    server.seed(THREAD, "one", "first");
    const chat = await mount();
    server.threadsRefuse = down;
    const opening = chat.el.switchThread(THREAD);

    await expect(chat.el.sendMessage("three")).resolves.toBe(false);
    await opening;

    expect(server.posts).toEqual([]);
  });

  it("keeps a message queued behind the load, and sends it once the thread has loaded", async () => {
    server.seed(THREAD, "one", "first");
    const chat = await mount();
    server.threadsRefuse = down;
    const opening = chat.el.switchThread(THREAD);
    await chat.type("three");
    await opening;
    expect(chat.queued()).toEqual(["three"]);
    expect(server.posts).toEqual([]);

    server.threadsRefuse = null;
    await chat.tryAgain();

    expect(chat.queued()).toEqual([]);
    expect(server.posts.map(({ messages }) => contents(messages))).toEqual([
      ["one", "first", "three"],
    ]);
  });

  it("queues what is sent while a retry loads, and holds it when that fails too", async () => {
    const chat = await openedWhile(down, { "data-prompt-chips": "" });
    chat.el.setSkills([{ name: "sum", title: "Sum", chip: true }]);
    await vi.dynamicImportSettled();
    let answer = () => {};
    server.gate = new Promise((resolve) => {
      answer = resolve;
    });
    chat.retry()?.click();
    await chat.type("three");
    chat.root.querySelector<HTMLButtonElement>(".skill-chip")?.click();
    answer();
    await settle();

    expect(chat.queued()).toEqual(["three", "/sum"]);
    expect(server.posts).toEqual([]);

    server.threadsRefuse = null;
    await chat.tryAgain();
    await settle();
    expect(contents(server.posts.at(-1)?.messages)).toEqual([
      ...["one", "first", "two", "second"],
      ...["three", "ok", "/sum"],
    ]);
  });

  it("refuses a suggestion under the older copy", async () => {
    const before = await mount();
    await before.type("one");
    const store = before.el.conversationStore;
    const threadId = before.el.threadId as string;
    const kept = (await store.loadMessages(threadId)) ?? [];
    store.saveMessages(threadId, [
      ...kept,
      {
        id: "s",
        role: "activity",
        activityType: SUGGESTIONS_ACTIVITY_TYPE,
        content: { prompts: ["Tell me more"] },
      },
    ]);
    server.posts.length = 0;
    server.threadsRefuse = down;
    const chat = await mount();

    chat.root.querySelector<HTMLButtonElement>(".suggestion-chip")?.click();
    await settle();

    expect(chat.root.querySelector(".suggestion-chip")).not.toBeNull();
    expect(chat.hint()).toBe(NOT_SENT);
    expect(server.posts).toEqual([]);
  });

  it.each([
    ["one the server resolves", { name: "sum", title: "Sum", chip: true }, "", "/sum"],
    ["one over a draft", { name: "sum", title: "Sum", chip: true }, "a draft", "a draft"],
    ["one with a prompt", { name: "sum", title: "Sum", chip: true, prompt: "Add" }, "", "Add"],
  ])("refuses a skill and keeps its turn in the composer: %s", async (_, skill, typed, left) => {
    const chat = await openedWhile(down, { "data-prompt-chips": "" });
    chat.el.setSkills([skill]);
    await vi.dynamicImportSettled();
    chat.input.value = typed;

    chat.root.querySelector<HTMLButtonElement>(".skill-chip")?.click();
    await settle();

    expect(chat.hint()).toBe(NOT_SENT);
    expect(chat.input.value).toBe(left);
    expect(server.posts).toEqual([]);
  });

  it.each(["resume", "fork"])("refuses to %s a run from the checkpoints", async (verb) => {
    const chat = await openedWhile(down);
    server.threadsRefuse = null;
    chat.el.openCheckpoints();
    await settle();
    chat.input.value = "three";

    chat.root.querySelector<HTMLButtonElement>(`.checkpoint-${verb}`)?.click();
    await settle();

    expect(chat.hint()).toBe(NOT_SENT);
    expect(chat.input.value).toBe("three");
    expect(chat.el.threadId).toBe(THREAD);
    expect(server.posts).toEqual([]);
  });

  it("resumes no run a navigating tool left until the thread has loaded", async () => {
    const before = await mount();
    server.answers.push({ call: "go_there" });
    before.el.registerTool({
      name: "go_there",
      description: "Go",
      parameters: { type: "object", properties: {} },
      handler: () => new Promise(() => {}),
    });
    await before.type("one");
    const threadId = before.el.threadId as string;
    const call = server.threads.get(threadId)?.at(-1) as { toolCalls?: { id: string }[] };
    const toolCallId = call.toolCalls?.[0]?.id as string;
    before.el.conversationStore.saveCheckpoint(threadId, { toolCallId });
    server.posts.length = 0;
    server.threadsRefuse = down;
    const chat = await mount();
    await chat.tryAgain();
    expect(server.posts).toEqual([]);
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toEqual({ toolCallId });

    server.threadsRefuse = null;
    await chat.tryAgain();

    expect(server.posts).toHaveLength(1);
    expect(server.posts[0]?.messages.at(-1)).toMatchObject({ role: "tool", toolCallId });
  });

  it.each([
    ["New chat", (el: AgUiChat) => el.newChat()],
    ["another thread", (el: AgUiChat) => void el.switchThread("other")],
  ])("forgets the run left to resume when the person leaves for %s", async (_, leave) => {
    const before = await mount();
    await before.type("one");
    const threadId = before.el.threadId as string;
    before.el.conversationStore.saveCheckpoint(threadId, { toolCallId: "c" });
    server.threadsRefuse = down;
    const chat = await mount();
    expect(chat.el.conversationStore.loadCheckpoint(threadId)).not.toBeNull();

    leave(chat.el);

    expect(chat.el.conversationStore.loadCheckpoint(threadId)).toBeNull();
  });
});

describe("what is not a failed load", () => {
  it("greets in a new thread and sends at once, whatever the server answers", async () => {
    server.threadsRefuse = down;
    const chat = await mount();
    expect(chat.failure()).toBeNull();
    expect(chat.el.hasAttribute("data-empty")).toBe(true);

    await chat.type("one");

    expect(contents(server.posts[0]?.messages)).toEqual(["one"]);
  });

  it("sends into a thread the server answers it does not know", async () => {
    const before = await mount();
    await before.type("one");
    server.posts.length = 0;
    server.threads.clear();
    const chat = await mount();
    expect(chat.failure()).toBeNull();

    await chat.type("two");

    expect(contents(server.posts[0]?.messages)).toEqual(["one", "ok", "two"]);
  });

  it("lifts the block when a retry learns that the server does not know the thread", async () => {
    const chat = await reloadedWhile(down);
    server.threadsRefuse = null;
    server.threads.clear();

    await chat.tryAgain();
    expect(chat.failure()).toBeNull();
    await chat.type("two");

    expect(contents(server.posts[0]?.messages)).toEqual(["one", "ok", "two"]);
  });

  it("draws nothing of a retry that answers after the person has left", async () => {
    const chat = await openedWhile(down);
    server.threadsRefuse = null;
    let answer = () => {};
    server.gate = new Promise((resolve) => {
      answer = resolve;
    });
    chat.retry()?.click();
    chat.el.newChat();
    answer();
    await settle();

    expect(chat.drawn()).toEqual([]);
    expect(chat.failure()).toBeNull();
    await chat.type("fresh");
    expect(contents(server.posts[0]?.messages)).toEqual(["fresh"]);
    expect(server.said(THREAD)).toHaveLength(4);
  });

  it("tells the host which thread is on screen once, when it fails to load", async () => {
    const chat = await mount();
    const seen: string[] = [];
    chat.el.addEventListener(THREAD_EVENT, (event) => {
      const { threadId, reason } = (event as CustomEvent).detail;
      seen.push(`${reason} ${threadId}`);
    });
    server.seed(THREAD, "one", "first");
    server.threadsRefuse = down;
    await chat.el.switchThread(THREAD);
    server.threadsRefuse = null;
    await chat.tryAgain();

    expect(seen).toEqual([`switch ${THREAD}`]);
  });
});

describe("a forked thread read back after a reload", () => {
  it("is blocked until it has loaded, then sent whole", async () => {
    const before = await mount();
    await before.type("one");
    before.el.openCheckpoints();
    await settle();
    before.input.value = "instead";
    before.root.querySelector<HTMLButtonElement>(".checkpoint-fork")?.click();
    await settle();
    const threadId = before.el.threadId as string;
    server.posts.length = 0;
    server.threadsRefuse = down;
    const chat = await mount();

    await chat.type("go on");
    expect(server.posts).toEqual([]);

    server.threadsRefuse = null;
    await chat.tryAgain();
    chat.press();
    await settle();
    expect(server.posts[0]).toMatchObject({ threadId, path: "/agent/" });
    expect(contents(server.posts[0]?.messages)).toEqual(["one", "ok", "instead", "ok", "go on"]);
  });
});

describe("a host's own store", () => {
  /** A store whose one thread fails to load while `fails` is set, as `loadFailed` says or by rejecting. */
  function hostStore(says: boolean) {
    const store = new MemoryStore();
    const state = { fails: true, rejects: false };
    store.setActiveThread(THREAD);
    store.saveMessages(THREAD, [{ id: "u", role: "user", content: "one" }]);
    const load = store.loadMessages.bind(store);
    const host: ClientConversationStore = Object.assign(store, {
      loadMessages: async (threadId: string) => {
        if (state.rejects) {
          throw new Error("offline");
        }
        return state.fails ? null : load(threadId);
      },
      ...(says ? { loadFailed: () => state.fails } : {}),
    });
    return { host, state };
  }

  async function mountOver(host: ClientConversationStore) {
    const el = create();
    el.removeAttribute("data-threads-url");
    el.conversationStore = host;
    document.body.append(el);
    await settle();
    return chatOf(el);
  }

  it("is blocked as the server's is when it says that the load failed", async () => {
    const { host, state } = hostStore(true);
    const chat = await mountOver(host);
    expect(chat.failure()).toBe(UNAVAILABLE);
    await expect(chat.el.sendMessage("two")).resolves.toBe(false);

    // A load that rejects, asked for from the line, has not loaded it either.
    state.rejects = true;
    await chat.tryAgain();
    expect(chat.failure()).toBe(UNAVAILABLE);
    expect(chat.retry()?.getAttribute("aria-busy")).toBe("false");

    Object.assign(state, { rejects: false, fails: false });
    await chat.tryAgain();
    expect(chat.drawn()).toEqual(["one"]);
  });

  it("leaves the calls its older copy ends on open, since their results may not have come", async () => {
    const { host } = hostStore(true);
    const call = {
      id: "c1",
      type: "function" as const,
      function: { name: "look", arguments: "{}" },
    };
    host.loadMessages = async () => [
      { id: "u", role: "user", content: "one" },
      { id: "a", role: "assistant", content: "", toolCalls: [call] },
    ];
    const chat = await mountOver(host);

    expect(chat.failure()).toBe(OUTDATED);
    const card = chat.root.querySelector('[part~="tool-card"]');
    expect(card?.textContent).toContain("running");
    expect(card?.textContent).not.toContain(NOT_FINISHED);
  });

  it("is taken at its word when it says nothing", async () => {
    const { host } = hostStore(false);
    const chat = await mountOver(host);
    expect(chat.failure()).toBeNull();

    await chat.type("two");

    expect(contents(server.posts[0]?.messages)).toEqual(["two"]);
  });

  describe("with a message waiting behind the failed load", () => {
    const DOC = "/agent/capabilities/";

    /** Two messages sent while the thread loads, which then fails, the capabilities unread. */
    async function waiting() {
      let land = () => {};
      const document_ = new Promise<Response>((resolve) => {
        land = () => resolve(Response.json({ contractVersion: 1, surfaces: ["skills"] }));
      });
      vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
        String(url) === DOC ? document_ : server.fetch(url, init),
      );
      const { host, state } = hostStore(true);
      const load = host.loadMessages.bind(host);
      let open = () => {};
      const gate = new Promise<void>((resolve) => {
        open = resolve;
      });
      host.loadMessages = async (threadId) => {
        await gate;
        return load(threadId);
      };
      const el = create({ "data-capabilities-url": DOC, "data-skills-url": "/agent/skills/" });
      el.removeAttribute("data-threads-url");
      el.conversationStore = host;
      document.body.append(el);
      await settle();
      const chat = chatOf(el);
      await chat.type("three");
      await chat.type("four");
      open();
      await settle();
      expect(chat.queued()).toEqual(["three", "four"]);
      /** The document lands, and names a surface the chat lacks, so the chat remounts. */
      const remount = async (): Promise<void> => {
        const removed = vi.spyOn(el, "remove");
        land();
        await settle();
        expect(removed).toHaveBeenCalledTimes(1);
      };
      return { chat, state, remount };
    }

    const asked = () => server.posts.map(({ messages }) => contents(messages)?.at(-1));

    it("keeps its place in the row when the capabilities document remounts the chat", async () => {
      const { chat, state, remount } = await waiting();
      const chips = [...chat.root.querySelectorAll(".queued-chip")];

      await remount();

      expect(chat.failure()).toBe(UNAVAILABLE);
      // The same chips, so one that held the focus still does.
      expect([...chat.root.querySelectorAll(".queued-chip")]).toEqual(chips);
      expect(chat.queued()).toEqual(["three", "four"]);
      state.fails = false;
      await chat.tryAgain();
      await settle();
      expect(asked()).toEqual(["three", "four"]);
    });

    it("goes out when the load the remount asks for succeeds", async () => {
      const { chat, state, remount } = await waiting();
      state.fails = false;

      await remount();
      await settle();

      expect(asked()).toEqual(["three", "four"]);
      expect(chat.queued()).toEqual([]);
    });

    it("is dropped when the host moves the chat, as before", async () => {
      const { chat, state } = await waiting();
      state.fails = false;

      document.body.appendChild(document.createElement("div")).append(chat.el);
      await settle();

      expect(chat.queued()).toEqual([]);
      expect(server.posts).toEqual([]);
    });
  });
});
