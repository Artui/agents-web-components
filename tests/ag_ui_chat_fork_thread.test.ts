import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ELEMENT_TAG,
  RUN_FINISHED_EVENT,
  SUBMIT_EVENT,
  THREAD_EVENT,
  THREAD_TITLE_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { ThreadDetail } from "../src/core/events/thread_detail.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";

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

const THREE_TURNS = [
  "user: one",
  "assistant: first",
  "user: two",
  "assistant: second",
  "user: three",
  "assistant: third",
];

/** Mount over the fake server, with three turns stored in the thread on screen. */
async function mount({ threads = true, uploads = false } = {}) {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-runs-url", "/agent/runs/");
  if (threads) {
    el.setAttribute("data-threads-url", "/agent/threads/");
  }
  if (uploads) {
    el.uploadHandler = async (file) => ({ id: "f", name: file.name, mime: file.type, size: 1 });
  }
  document.body.appendChild(el);
  await settle();
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  const threadsSeen: ThreadDetail[] = [];
  el.addEventListener(THREAD_EVENT, (event) => {
    threadsSeen.push((event as CustomEvent<ThreadDetail>).detail);
  });
  return {
    el,
    root,
    input,
    threadsSeen,
    drawn: () =>
      [...root.querySelectorAll(".message")].map((bubble) => {
        const shown = bubble.cloneNode(true) as HTMLElement;
        shown.querySelector(".message-actions")?.remove();
        return shown.textContent?.trim() ?? "";
      }),
    /** Each listed run's words and the actions its row offers. */
    offered: async () => {
      el.openCheckpoints();
      await settle();
      return [...root.querySelectorAll(".checkpoint-row")].map((row) => [
        row.querySelector(".checkpoint-label")?.textContent,
        ...[...row.querySelectorAll(".checkpoint-action")].map((button) => button.textContent),
      ]);
    },
    hint: () => root.querySelector(".skill-hint")?.textContent,
    say: async (text: string) => {
      input.value = text;
      (root.querySelector("button.send") as HTMLButtonElement).click();
      await settle();
    },
    /** Open the panel and press `verb` on the row whose words are `preview`. */
    pick: async (verb: "resume" | "fork", preview: string, text: string) => {
      el.openCheckpoints();
      await settle();
      input.value = text;
      const row = [...root.querySelectorAll(".checkpoint-row")].find(
        (each) => each.querySelector(".checkpoint-label")?.textContent === preview,
      );
      row?.querySelector<HTMLButtonElement>(`.checkpoint-${verb}`)?.click();
      await settle();
    },
  };
}

/** An element whose thread holds three stored turns, drawn as a returning visit draws them. */
async function mountWithTurns(options: { threads?: boolean; uploads?: boolean } = {}) {
  const first = await mount(options);
  // A send makes the thread one the store knows is real; the server's copy is then the three turns.
  const threadId = first.el.threadId as string;
  await first.say("one");
  server.threads.clear();
  server.runs.length = 0;
  server.posts.length = 0;
  const oldest = server.seed(threadId, "one", "first");
  server.seed(threadId, "two", "second");
  const newest = server.seed(threadId, "three", "third");
  return { threadId, oldest, newest, ...(await mount(options)) };
}

/** Act on `el` from inside the thread event a fork fires, and from no other. */
function onFork(el: AgUiChat, act: (el: AgUiChat) => void): void {
  el.addEventListener(THREAD_EVENT, (event) => {
    if ((event as CustomEvent<ThreadDetail>).detail.reason === "fork") {
      act(el);
    }
  });
}

/** Press Send on `text` from inside the submit of `turn`, which parks it behind that turn's run. */
function typeWhileSending(
  { el, root, input }: { el: AgUiChat; root: ShadowRoot; input: HTMLTextAreaElement },
  turn: string,
  text: string,
): void {
  el.addEventListener(SUBMIT_EVENT, (event) => {
    if ((event as CustomEvent).detail.content === turn) {
      input.value = text;
      (root.querySelector("button.send") as HTMLButtonElement).click();
    }
  });
}

describe("forking a run", () => {
  it("leaves the thread it was picked from whole, after a reload too", async () => {
    const chat = await mountWithTurns();
    await chat.pick("fork", "one", "instead");

    expect(server.said(chat.threadId)).toEqual(THREE_TURNS);

    const again = await mount();
    await again.el.switchThread(chat.threadId);
    expect(again.drawn()).toEqual(["one", "first", "two", "second", "three", "third"]);
  });

  it.each([
    ["can be read", false],
    ["is down", true],
  ])("comes back whole after a reload while the server %s", async (_, down) => {
    const chat = await mountWithTurns();
    await chat.pick("fork", "one", "instead");
    server.threadsDown = down;

    const again = await mount();
    expect(again.el.threadId).toBe(chat.el.threadId);
    expect(again.drawn()).toEqual(["one", "first", "instead", "ok"]);
    await again.say("go on");
    expect(server.posts.at(-1)?.messages.map((message) => message.content)).toEqual([
      "one",
      "first",
      "instead",
      "ok",
      "go on",
    ]);
  });

  it("opens it as its own thread, which the host hears of and the list shows", async () => {
    const chat = await mountWithTurns();
    chat.threadsSeen.length = 0;
    await chat.pick("fork", "one", "instead");

    const fork = chat.el.threadId as string;
    expect(fork).not.toBe(chat.threadId);
    expect(chat.threadsSeen).toEqual([expect.objectContaining({ threadId: fork, reason: "fork" })]);
    expect(server.posts).toEqual([
      expect.objectContaining({ path: `/agent/fork/${chat.oldest}/`, threadId: fork }),
    ]);
    expect(server.said(fork)).toEqual([
      "user: one",
      "assistant: first",
      "user: instead",
      "assistant: ok",
    ]);
    (chat.root.querySelector(".header-btn--history") as HTMLButtonElement).click();
    await settle();
    expect(chat.root.querySelectorAll(".drawer-row")).toHaveLength(2);
  });

  it("draws the turns it was forked from, and sends them with the next turn", async () => {
    const chat = await mountWithTurns();
    await chat.pick("fork", "one", "instead");
    expect(chat.drawn()).toEqual(["one", "first", "instead", "ok"]);

    await chat.say("go on");
    expect(server.posts.at(-1)).toMatchObject({ path: "/agent/", threadId: chat.el.threadId });
    expect(server.said(chat.el.threadId as string)).toEqual([
      "user: one",
      "assistant: first",
      "user: instead",
      "assistant: ok",
      "user: go on",
      "assistant: ok",
    ]);
  });

  it("forks a run of another thread, which is left whole too", async () => {
    const chat = await mountWithTurns();
    server.seed("elsewhere", "other", "answer");
    await chat.pick("fork", "other", "instead");

    expect(server.said("elsewhere")).toEqual(["user: other", "assistant: answer"]);
    expect(chat.drawn()).toEqual(["other", "answer", "instead", "ok"]);
    expect(server.said(chat.threadId)).toEqual(THREE_TURNS);
  });

  it("is titled by the turn it begins with, once that is drawn", async () => {
    const chat = await mountWithTurns();
    const titles: string[] = [];
    chat.el.addEventListener(THREAD_TITLE_EVENT, (event) => {
      titles.push((event as CustomEvent).detail.title);
    });
    await chat.pick("fork", "one", "instead");
    expect(titles.at(-1)).toBe("one");
  });

  it("announces the turn as a submit, once", async () => {
    const chat = await mountWithTurns();
    const submitted: unknown[] = [];
    chat.el.addEventListener(SUBMIT_EVENT, (event) => {
      submitted.push((event as CustomEvent).detail);
    });
    await chat.pick("fork", "one", "instead");
    expect(submitted).toEqual([{ content: "instead", attachments: [] }]);
  });

  it("answers a page tool through the ordinary endpoint, with the whole thread", async () => {
    // The run's snapshot holds no such call, so the fork endpoint refuses its answer.
    const chat = await mountWithTurns();
    chat.el.registerTool({
      name: "page_title",
      description: "The page's title",
      parameters: { type: "object", properties: {} },
      handler: () => "Board",
    });
    server.answers.push({ call: "page_title" }, { text: "the board" });
    await chat.pick("fork", "one", "what page is this?");

    expect(server.posts.map((post) => post.path)).toEqual([
      `/agent/fork/${chat.oldest}/`,
      "/agent/",
    ]);
    expect(server.posts.at(-1)?.messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
      "tool",
    ]);
    expect(chat.drawn().slice(0, 3)).toEqual(["one", "first", "what page is this?"]);
    expect(chat.drawn().at(-1)).toBe("the board");
  });

  it("answers an approval through the ordinary endpoint", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ approval: "delete_card" }, { text: "deleted" });
    await chat.pick("fork", "one", "delete it");
    (chat.root.querySelector(".approval-btn--approve") as HTMLButtonElement).click();
    await settle();

    expect(server.posts.map((post) => post.path)).toEqual([
      `/agent/fork/${chat.oldest}/`,
      "/agent/",
    ]);
    expect(server.posts.at(-1)?.resume).toHaveLength(1);
    expect(server.said(chat.el.threadId as string).slice(0, 3)).toEqual([
      "user: one",
      "assistant: first",
      "user: delete it",
    ]);
  });

  it("asks the fork again while the turns it was forked from cannot be read", async () => {
    // Posted to the ordinary endpoint, the server would store the fork without them for good.
    const chat = await mountWithTurns();
    // The refusal names the run forked from, which a client that detaches must not join.
    chat.el.setAttribute("data-detach-runs", "");
    chat.el.registerTool({
      name: "page_title",
      description: "The page's title",
      parameters: { type: "object", properties: {} },
      handler: () => {
        server.threadsDown = true;
        return "Board";
      },
    });
    server.answers.push({ call: "page_title" });
    await chat.pick("fork", "one", "what page is this?");
    expect(server.posts.map((post) => post.path)).toEqual([
      `/agent/fork/${chat.oldest}/`,
      `/agent/fork/${chat.oldest}/`,
    ]);
    expect(chat.root.querySelector(".messages")?.textContent).toContain(
      DEFAULT_UI_STRINGS.conversationNotLoaded,
    );
    expect(server.said(chat.el.threadId as string)).toHaveLength(4);

    server.threadsDown = false;
    await chat.say("go on");
    expect(server.posts.at(-1)?.path).toBe("/agent/");
    expect(server.said(chat.el.threadId as string).slice(0, 3)).toEqual([
      "user: one",
      "assistant: first",
      "user: what page is this?",
    ]);
  });

  it("says the server's own words when it refuses the fork again for another reason", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ refuse: 500 }, { refuse: 500 });
    await chat.pick("fork", "one", "instead");
    await chat.el.retryLastTurn();
    await settle();
    const shown = chat.root.querySelector(".messages")?.textContent;
    expect(shown).toContain("500");
    expect(shown).not.toContain(DEFAULT_UI_STRINGS.conversationNotLoaded);
  });

  it("keeps a turn sent before the server stored the fork it was told to stop", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ hang: true, started: true });
    await chat.pick("fork", "one", "instead");
    server.stoppedSaveMs = 10;
    server.runMs = 40;
    await chat.el.stop();
    await chat.say("go on");
    await vi.waitFor(() => expect(chat.drawn().at(-1)).toBe("ok"));
    expect(server.runs.length).toBe(5);
    expect(server.said(chat.el.threadId as string)).toEqual([
      "user: one",
      "assistant: first",
      "user: instead",
      "user: go on",
      "assistant: ok",
    ]);
  });

  it("goes on with the earlier turns when the server never stored the run", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ error: "The model is down.", unstored: true });
    await chat.pick("fork", "one", "instead");
    await chat.say("go on");
    await chat.say("and on");
    expect(server.posts.map((post) => post.path)).toEqual([
      `/agent/fork/${chat.oldest}/`,
      `/agent/fork/${chat.oldest}/`,
      "/agent/",
    ]);
    expect(server.said(chat.el.threadId as string)).toEqual([
      "user: one",
      "assistant: first",
      "user: instead",
      "user: go on",
      "assistant: ok",
      "user: and on",
      "assistant: ok",
    ]);
    expect(chat.drawn()).toEqual(["one", "first", "instead", "go on", "ok", "and on", "ok"]);
  });

  it.each([
    [true, ["one", "first", "instead", "ok"]],
    [false, ["instead", "ok"]],
  ])(
    "asks the fork again on Retry when refused, with a list of threads: %s",
    async (threads, drawn) => {
      const chat = await mountWithTurns({ threads });
      server.answers.push({ refuse: 500 });
      await chat.pick("fork", "one", "instead");
      expect(server.said(chat.el.threadId as string)).toEqual([]);

      expect(await chat.el.retryLastTurn()).toBe(true);
      await settle();
      expect(server.posts.map((post) => post.path)).toEqual([
        `/agent/fork/${chat.oldest}/`,
        `/agent/fork/${chat.oldest}/`,
      ]);
      expect(chat.drawn()).toEqual(drawn);
    },
  );

  it("keeps a failed run's notice, and carries the earlier turns on the next send", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ error: "The model is down." });
    await chat.pick("fork", "one", "instead");
    expect(chat.root.querySelector(".messages")?.textContent).toContain("The model is down.");

    await chat.say("go on");
    expect(server.posts.at(-1)?.path).toBe("/agent/");
    expect(server.said(chat.el.threadId as string)).toEqual([
      "user: one",
      "assistant: first",
      "user: instead",
      "user: go on",
      "assistant: ok",
    ]);
    expect(chat.drawn()).toEqual(["one", "first", "instead", "go on", "ok"]);
  });

  it("offers Stop, and carries on from what the stopped fork left", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ hang: true });
    await chat.pick("fork", "one", "instead");
    await chat.el.stop();
    await settle();

    await chat.say("go on");
    expect(server.posts.at(-1)?.path).toBe("/agent/");
    expect(server.said(chat.el.threadId as string).slice(0, 3)).toEqual([
      "user: one",
      "assistant: first",
      "user: instead",
    ]);
  });

  it("sends a turn typed while the fork ran after it, with the whole thread", async () => {
    const chat = await mountWithTurns();
    typeWhileSending(chat, "instead", "and then");
    await chat.pick("fork", "one", "instead");
    await settle();

    expect(server.posts.map((post) => post.path)).toEqual([
      `/agent/fork/${chat.oldest}/`,
      "/agent/",
    ]);
    expect(chat.drawn()).toEqual(["one", "first", "instead", "ok", "and then", "ok"]);
  });

  it("shows its own turns alone when the server keeps no thread to load", async () => {
    const chat = await mountWithTurns({ threads: false });
    await chat.pick("fork", "one", "instead");
    expect(chat.drawn()).toEqual(["instead", "ok"]);

    await chat.say("go on");
    expect(server.posts.map((post) => post.path)).toEqual([
      `/agent/fork/${chat.oldest}/`,
      "/agent/",
    ]);
    expect(chat.drawn()).toEqual(["instead", "ok", "go on", "ok"]);
  });

  it("resumes one whose earlier turns no store holds, then goes on as any thread", async () => {
    const chat = await mountWithTurns({ threads: false });
    await chat.pick("fork", "one", "instead");
    await chat.pick("resume", "instead", "and this");
    expect(server.posts.at(-1)?.path).toMatch(/^\/agent\/resume\//);

    await chat.say("go on");
    expect(server.posts.at(-1)?.path).toBe("/agent/");
    expect(chat.drawn()).toEqual(["instead", "ok", "and this", "ok", "go on", "ok"]);
  });

  it("holds the composer, and a host's send, until its turns are drawn", async () => {
    const chat = await mountWithTurns();
    let open: () => void = () => {};
    server.gate = new Promise((resolve) => {
      open = resolve;
    });
    await chat.pick("fork", "one", "instead");
    const sent = chat.el.sendMessage("from the page");
    await chat.say("typed");
    expect(server.posts).toHaveLength(1);

    open();
    await sent;
    await settle();
    expect(chat.drawn()).toEqual([
      ...["one", "first", "instead", "ok"],
      ...["from the page", "ok", "typed", "ok"],
    ]);
  });

  it("leaves a queued turn in reach of Stop", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ text: "ok" }, { hang: true });
    // The first read answers last: one made to draw the fork would land on the turn in flight.
    const store = chat.el.conversationStore;
    const read = store.loadMessages.bind(store);
    let reads = 0;
    store.loadMessages = async (threadId) => {
      reads += 1;
      if (reads === 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      return read(threadId);
    };
    typeWhileSending(chat, "instead", "and then");
    await chat.pick("fork", "one", "instead");
    await settle();
    expect(server.posts).toHaveLength(2);
    // Still waiting on its answer, which drawing the fork now would have wiped.
    expect(chat.root.querySelector(".pending")).not.toBeNull();
    const stored = server.runs.length;
    await chat.el.stop();
    await settle();
    expect(server.runs).toHaveLength(stored + 1);
  });

  it("takes over the tab of a conversation nothing was sent in", async () => {
    const chat = await mountWithTurns();
    chat.el.newChat();
    chat.el.openTab(chat.threadId);
    expect(chat.el.tabs).toHaveLength(2);
    await chat.pick("fork", "one", "instead");
    expect(chat.el.tabs.map((tab) => tab.threadId).sort()).toEqual(
      [chat.threadId, chat.el.threadId as string].sort(),
    );
  });

  it("shows its own turns alone when the store cannot be read", async () => {
    const chat = await mountWithTurns();
    chat.el.conversationStore.loadMessages = () => Promise.reject(new Error("down"));
    await chat.pick("fork", "one", "instead");
    expect(chat.drawn()).toEqual(["instead", "ok"]);
    await chat.pick("resume", "instead", "go on");
    expect(chat.input.value).toBe("go on");
    expect(chat.hint()).toBe(DEFAULT_UI_STRINGS.conversationNotLoaded);
    expect(server.posts).toHaveLength(1);
  });

  it("takes a store of the host's own at its word", async () => {
    const chat = await mountWithTurns();
    chat.el.conversationStore = new MemoryStore();
    await chat.pick("fork", "one", "instead");
    await chat.say("go on");
    expect(server.posts.at(-1)?.path).toBe("/agent/");
    expect(chat.drawn()).toEqual(["instead", "ok", "go on", "ok"]);
  });

  it("shows its own turns alone when the store answers with nothing", async () => {
    const chat = await mountWithTurns();
    chat.el.conversationStore.loadMessages = async () => null;
    await chat.pick("fork", "one", "instead");
    expect(chat.drawn()).toEqual(["instead", "ok"]);
  });

  it("draws the earlier turns once a server that was down can be read again", async () => {
    const chat = await mountWithTurns();
    const picked = chat.pick("fork", "one", "instead");
    server.threadsDown = true;
    await picked;
    expect(chat.drawn()).toEqual(["instead", "ok"]);

    server.threadsDown = false;
    await chat.say("go on");
    expect(server.said(chat.el.threadId as string).slice(0, 3)).toEqual([
      "user: one",
      "assistant: first",
      "user: instead",
    ]);
    expect(chat.drawn()).toEqual(["one", "first", "instead", "ok", "go on", "ok"]);
  });

  it("draws nothing of a fork left while its turns loaded", async () => {
    const chat = await mountWithTurns();
    let open: () => void = () => {};
    server.gate = new Promise((resolve) => {
      open = resolve;
    });
    await chat.pick("fork", "one", "instead");
    expect(chat.drawn()).toEqual(["instead", "ok"]);

    chat.el.newChat();
    open();
    await settle();
    expect(chat.drawn()).toEqual([]);
  });

  it.each([
    ["starts a new chat", (el: AgUiChat) => el.newChat(), 0],
    ["sends a turn of its own", (el: AgUiChat) => void el.sendMessage("mine"), 1],
  ])("keeps the typed turn when a thread listener %s", async (_, act, posted) => {
    const chat = await mountWithTurns();
    onFork(chat.el, act);
    await chat.pick("fork", "one", "instead");
    expect(chat.input.value).toBe("instead");
    expect(server.posts).toHaveLength(posted);
    expect(server.said(chat.threadId)).toEqual(THREE_TURNS);
  });

  it.each([
    ["reloads the conversation", (el: AgUiChat) => void el.reload()],
    [
      "moves the element",
      (el: AgUiChat) => document.body.appendChild(document.createElement("div")).append(el),
    ],
  ])("forks on the next press when a thread listener %s", async (_, act) => {
    const chat = await mountWithTurns();
    onFork(chat.el, act);
    await chat.pick("fork", "one", "instead");
    expect(server.posts).toEqual([]);

    await chat.say(chat.input.value);
    expect(server.posts.map((post) => post.path)).toEqual([`/agent/fork/${chat.oldest}/`]);
    expect(chat.drawn()).toEqual(["one", "first", "instead", "ok"]);
  });

  it("sends nothing when a thread listener takes the element away", async () => {
    const chat = await mountWithTurns();
    onFork(chat.el, (el) => el.remove());
    await chat.pick("fork", "one", "instead");
    expect(server.posts).toEqual([]);
    expect(chat.input.value).toBe("instead");
  });

  it("keeps the files waiting in the composer", async () => {
    const chat = await mountWithTurns({ uploads: true });
    chat.el.attachFile(new File(["x"], "notes.txt", { type: "text/plain" }));
    await settle();
    expect(chat.root.querySelectorAll(".attachment-chip")).toHaveLength(1);
    await chat.pick("fork", "one", "instead");
    expect(chat.root.querySelectorAll(".attachment-chip")).toHaveLength(1);
  });

  it("settles the run it started as any other", async () => {
    const chat = await mountWithTurns();
    const outcomes: unknown[] = [];
    chat.el.addEventListener(RUN_FINISHED_EVENT, (event) => {
      outcomes.push((event as CustomEvent).detail.outcome);
    });
    await chat.pick("fork", "one", "instead");
    expect(outcomes).toEqual(["completed"]);
  });
});

describe("resuming a run", () => {
  it("is offered on the newest run of the conversation on screen alone", async () => {
    const chat = await mountWithTurns();
    server.seed("elsewhere", "other", "answer");
    const { resumeRun, forkRun } = DEFAULT_UI_STRINGS;
    expect(await chat.offered()).toEqual([
      ["other", forkRun],
      ["three", resumeRun, forkRun],
      ["two", forkRun],
      ["one", forkRun],
    ]);
  });

  it("is offered on no run when the newest cannot be continued", async () => {
    const chat = await mountWithTurns();
    server.runs[0] = { ...server.runs[0], continuable: false } as (typeof server.runs)[0];
    const { forkRun } = DEFAULT_UI_STRINGS;
    expect(await chat.offered()).toEqual([
      ["two", forkRun],
      ["one", forkRun],
    ]);
  });

  it("adds to the thread, and answers a page tool through the ordinary endpoint", async () => {
    const chat = await mountWithTurns();
    chat.el.registerTool({
      name: "page_title",
      description: "The page's title",
      parameters: { type: "object", properties: {} },
      handler: () => "Board",
    });
    server.answers.push({ call: "page_title" }, { text: "the board" });
    await chat.pick("resume", "three", "what page is this?");

    expect(chat.el.threadId).toBe(chat.threadId);
    expect(server.posts.map((post) => post.path)).toEqual([
      `/agent/resume/${chat.newest}/`,
      "/agent/",
    ]);
    expect(server.said(chat.threadId).slice(0, 7)).toEqual([
      ...THREE_TURNS,
      "user: what page is this?",
    ]);
    expect(server.said(chat.threadId).at(-1)).toBe("assistant: the board");
  });

  it("sends the turns before it once with the turn after a page tool's", async () => {
    const chat = await mountWithTurns();
    chat.el.registerTool({
      name: "page_title",
      description: "The page's title",
      parameters: { type: "object", properties: {} },
      handler: () => "Board",
    });
    server.answers.push({ call: "page_title" }, { text: "the board" });
    await chat.pick("resume", "three", "what page is this?");
    await chat.say("go on");

    const ids = server.posts.at(-1)?.messages.map((message) => message.id) ?? [];
    expect(ids).toHaveLength(11);
    expect(new Set(ids).size).toBe(11);
  });

  it("says the conversation could not be loaded when the runs cannot be read", async () => {
    const chat = await mountWithTurns();
    chat.el.openCheckpoints();
    await settle();
    server.runsDown = true;
    chat.input.value = "go on";
    (chat.root.querySelector(".checkpoint-resume") as HTMLButtonElement).click();
    await settle();
    expect(server.posts).toEqual([]);
    expect(chat.input.value).toBe("go on");
    expect(chat.hint()).toBe(DEFAULT_UI_STRINGS.conversationNotLoaded);
  });

  it("sends what queued behind a resume that failed before its run began", async () => {
    const chat = await mountWithTurns();
    typeWhileSending(chat, "more", "and then");
    const store = chat.el.conversationStore;
    const save = store.saveMessages.bind(store);
    let refused = false;
    store.saveMessages = (threadId, messages) => {
      if (!refused && messages.some((message) => message.content === "more")) {
        refused = true;
        throw new Error("The store is full.");
      }
      return save(threadId, messages);
    };
    await chat.pick("resume", "three", "more");
    expect(refused).toBe(true);
    expect(server.posts.map((post) => post.messages.at(-1)?.content)).toEqual(["and then"]);
  });

  it("refuses a run another page has since moved past, and keeps the turn", async () => {
    const chat = await mountWithTurns();
    chat.el.openCheckpoints();
    await settle();
    server.seed(chat.threadId, "four", "fourth");
    chat.input.value = "go on";
    (chat.root.querySelector(".checkpoint-resume") as HTMLButtonElement).click();
    await settle();

    expect(server.posts).toEqual([]);
    expect(server.said(chat.threadId)).toEqual([...THREE_TURNS, "user: four", "assistant: fourth"]);
    expect(chat.input.value).toBe("go on");
    expect(chat.hint()).toBe(DEFAULT_UI_STRINGS.resumeUnavailable);
  });

  it("leaves a draft begun while the runs were asked about", async () => {
    const chat = await mountWithTurns();
    chat.el.openCheckpoints();
    await settle();
    server.seed(chat.threadId, "four", "fourth");
    chat.input.value = "go on";
    (chat.root.querySelector(".checkpoint-resume") as HTMLButtonElement).click();
    chat.input.value = "another thought";
    await settle();
    expect(chat.input.value).toBe("another thought");
  });

  it("sends nothing once stopped while the runs were asked about", async () => {
    const chat = await mountWithTurns();
    chat.el.openCheckpoints();
    await settle();
    chat.input.value = "go on";
    (chat.root.querySelector(".checkpoint-resume") as HTMLButtonElement).click();
    await chat.el.stop();
    await settle();
    expect(server.posts).toEqual([]);
  });

  it("loads the turns a failed fork never drew before it resumes one", async () => {
    const chat = await mountWithTurns();
    server.answers.push({ error: "The model is down." });
    await chat.pick("fork", "one", "instead");
    server.seed(chat.el.threadId as string, "late", "answer");
    await chat.pick("resume", "late", "go on");

    expect(server.posts.at(-1)?.path).toMatch(/^\/agent\/resume\//);
    expect(chat.drawn().slice(0, 3)).toEqual(["one", "first", "instead"]);
    expect(chat.drawn().slice(-2)).toEqual(["go on", "ok"]);
  });
});
