import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, MISSED_CALLS_EVENT, SUBMIT_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { RunAnnouncer } from "../src/ui/progress/run_announcer.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";

let server: FakeAgUiServer;
/** The reads of one thread and the runs asked for so far, in order. */
let asked: ("read" | "run")[];

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  sessionStorage.clear();
  server = new FakeAgUiServer();
  asked = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") {
      asked.push("run");
    } else if (/^\/agent\/threads\/.+\/$/.test(String(input))) {
      asked.push("read");
      // A task apart, as a real request is, so reads made without end fail a test, not hang it.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return server.fetch(input, init);
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/** Hold every thread read open until the function returned is called. */
function holdReads(): () => void {
  let open: () => void = () => {};
  server.gate = new Promise((resolve) => {
    open = resolve;
  });
  return open;
}

async function mount({ detach = false } = {}) {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.toggleAttribute("data-detach-runs", detach);
  el.setAttribute("data-runs-url", "/agent/runs/");
  el.setAttribute("data-threads-url", "/agent/threads/");
  el.uploadHandler = async (file) => ({ id: "f", name: file.name, mime: file.type, size: 1 });
  const submits: string[] = [];
  el.addEventListener(SUBMIT_EVENT, (event) => {
    submits.push((event as CustomEvent<{ content: string }>).detail.content);
  });
  document.body.appendChild(el);
  await settle();
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  return {
    el,
    root,
    input,
    submits,
    drawn: () =>
      [...root.querySelectorAll(".message")].map((bubble) => {
        const shown = bubble.cloneNode(true) as HTMLElement;
        shown.querySelector(".message-actions")?.remove();
        return shown.textContent?.trim() ?? "";
      }),
    waiting: () => [...root.querySelectorAll(".queued-chip")].map((chip) => chip.textContent),
    say: async (text: string) => {
      input.value = text;
      (root.querySelector("button.send") as HTMLButtonElement).click();
      await settle();
    },
  };
}

type Chat = Awaited<ReturnType<typeof mount>>;

/** A chat on a fork of "one" under "instead", on the page it was picked on, after `answer`. */
async function forked(stored: boolean): Promise<Chat> {
  const chat = await mount();
  await chat.say("one");
  if (stored) {
    server.threadsDown = true;
  } else {
    server.answers.push({ error: "down", unstored: true });
  }
  chat.el.openCheckpoints();
  await settle();
  chat.input.value = "instead";
  (chat.root.querySelector(".checkpoint-fork") as HTMLButtonElement).click();
  await settle();
  return chat;
}

/** That fork after a reload that could not read its earlier turns, with the server back. */
async function restoredFork({ stored = true } = {}): Promise<Chat> {
  await forked(stored);
  const chat = await mount();
  server.threadsDown = false;
  server.posts.length = 0;
  asked.length = 0;
  return chat;
}

const posted = () => server.posts.map(({ messages }) => messages.map(({ content }) => content));

describe("a turn sent in a fork a reload brought back unread", () => {
  it("waits in the queue while the earlier turns are read, and goes once, after them", async () => {
    const chat = await restoredFork();
    const open = holdReads();
    const said = vi.spyOn(RunAnnouncer.prototype, "announce");
    await chat.say("go on");
    expect(chat.waiting()).toEqual(["go on"]);
    expect(chat.drawn()).toEqual(["instead", "ok"]);
    expect(chat.submits).toEqual([]);
    expect(said.mock.calls).toEqual([["Waiting to send"]]);
    said.mockRestore();

    open();
    await settle();
    expect(chat.waiting()).toEqual([]);
    expect(chat.drawn()).toEqual(["one", "ok", "instead", "ok", "go on", "ok"]);
    expect(posted()).toEqual([["one", "ok", "instead", "ok", "go on"]]);
    expect(chat.submits).toEqual(["go on"]);
    expect(asked).toEqual(["read", "run"]);
  });

  it("stays in the queue when Stop is asked for during the read, as behind a restore", async () => {
    const chat = await restoredFork();
    const open = holdReads();
    await chat.say("go on");
    await chat.el.stop();
    await settle();
    expect(chat.waiting()).toEqual(["go on"]);

    open();
    await settle();
    expect(posted()).toEqual([["one", "ok", "instead", "ok", "go on"]]);
  });

  it("can be taken back during the read", async () => {
    const chat = await restoredFork();
    const open = holdReads();
    await chat.say("go on");
    (chat.root.querySelector(".queued-chip") as HTMLButtonElement).click();
    open();
    await settle();
    expect(server.posts).toEqual([]);
    expect(chat.drawn()).toEqual(["one", "ok", "instead", "ok"]);
  });

  it("goes ahead of a second one sent during the read", async () => {
    const chat = await restoredFork();
    const open = holdReads();
    await chat.say("go on");
    await chat.say("and on");
    expect(chat.waiting()).toEqual(["go on", "and on"]);

    open();
    await settle();
    expect(posted().map((turns) => turns.at(-1))).toEqual(["go on", "and on"]);
    expect(chat.drawn().slice(4)).toEqual(["go on", "ok", "and on", "ok"]);
  });

  it("lets a host's send wait for the read and refuses a second, as a restore does", async () => {
    const chat = await restoredFork();
    const open = holdReads();
    await chat.say("typed");
    const sent = chat.el.sendMessage("from the page");
    expect(await chat.el.sendMessage("again")).toBe(false);
    expect(chat.waiting()).toEqual(["typed"]);

    open();
    expect(await sent).toBe(true);
    await settle();
    expect(chat.drawn().slice(4)).toEqual(["from the page", "ok", "typed", "ok"]);
  });

  it.each([
    ["a new chat", async (chat: Chat) => chat.el.newChat()],
    ["another thread", (chat: Chat) => chat.el.switchThread("other")],
  ])("goes nowhere when %s replaces the fork during the read", async (_, leave) => {
    const chat = await restoredFork();
    server.seed("other", "elsewhere", "there");
    const open = holdReads();
    await chat.say("go on");
    expect(chat.waiting()).toEqual(["go on"]);
    const left = leave(chat);
    expect(chat.waiting()).toEqual([]);
    open();
    await left;
    await settle();
    expect(server.posts).toEqual([]);

    const before = chat.drawn();
    expect(before).not.toContain("go on");
    await chat.say("here");
    expect(posted()).toEqual([[...before, "here"]]);
  });

  it("takes its files with it", async () => {
    const chat = await restoredFork();
    chat.el.attachFile(new File(["x"], "notes.txt", { type: "text/plain" }));
    await settle();
    const open = holdReads();
    await chat.say("");
    expect(chat.waiting()).toEqual(["notes.txt"]);

    open();
    await settle();
    expect(server.posts[0]?.messages.at(-1)?.metadata).toMatchObject({
      attachments: [{ name: "notes.txt" }],
    });
  });

  it("goes to the fork after one read that fails", async () => {
    const chat = await restoredFork({ stored: false });
    const open = holdReads();
    await chat.say("go on");
    expect(chat.waiting()).toEqual(["go on"]);

    open();
    await settle();
    expect(chat.drawn()).toContain("go on");
    expect(server.posts.map(({ path }) => path)).toEqual([
      expect.stringMatching(/^\/agent\/fork\//),
    ]);
    expect(posted()).toEqual([["instead", "go on"]]);
    expect(asked.slice(0, 2)).toEqual(["read", "run"]);
  });

  it("stays on screen when the fork refuses it, and goes with the next one", async () => {
    const chat = await restoredFork();
    server.threadsDown = true;
    await chat.say("too soon");
    expect(chat.drawn().slice(0, 3)).toEqual(["instead", "ok", "too soon"]);
    expect(chat.root.querySelector(".message-failed-icon, .message--failed")).not.toBeNull();
    expect(chat.root.textContent).toContain("couldn't be loaded from the server");
    expect(chat.root.textContent).not.toContain("HTTP 409");

    server.threadsDown = false;
    await chat.say("go on");
    expect(posted().at(-1)).toEqual(["one", "ok", "instead", "ok", "too soon", "go on"]);
  });

  it("says so when a page tool's result, posted after a navigation, meets the same refusal", async () => {
    const first = await mount({ detach: true });
    await first.say("one");
    first.el.registerTool({
      name: "open_page",
      description: "Open a page",
      parameters: { type: "object", "x-navigates": true },
      handler: () => ({ ok: true }),
    });
    server.answers.push({ call: "open_page" });
    server.threadsDown = true;
    first.el.openCheckpoints();
    await settle();
    first.input.value = "instead";
    (first.root.querySelector(".checkpoint-fork") as HTMLButtonElement).click();
    await settle();

    // The next page: the fork is held by the server, which cannot be read yet.
    const chat = await mount({ detach: true });
    expect(chat.root.textContent).toContain("couldn't be loaded from the server");
    expect(chat.root.textContent).not.toContain("HTTP 409");
    // A call neither side has a result for is still answered as not finished.
    const [thread, stored] = [...server.threads].at(-1) as [string, readonly Message[]];
    const open = stored.at(-1) as Extract<Message, { role: "assistant" }>;
    const other = { id: "c-other", type: "function", function: { name: "other", arguments: "{}" } };
    server.threads.set(thread, [
      ...stored.slice(0, -1),
      { ...open, toolCalls: [...(open.toolCalls ?? []), other] } as Message,
    ]);
    server.threadsDown = false;
    await chat.say("go on");
    const last = server.posts.at(-1);
    expect(last?.path).toBe("/agent/");
    expect(last?.messages.map(({ role }) => role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
      "tool",
      "tool",
      "user",
    ]);
    const results = last?.messages.flatMap((each) =>
      each.role === "tool" ? [String(each.content)] : [],
    );
    expect(results?.filter((each) => each.includes('"navigated"'))).toHaveLength(1);
    expect(results?.filter((each) => each.includes("Not finished"))).toHaveLength(1);
  });

  it("stays in the queue while the read is made again behind a run that left it unread", async () => {
    const chat = await restoredFork({ stored: false });
    server.runMs = 150;
    server.answers.push({ error: "down", unstored: true });
    await chat.say("go on");
    // By key: the button is Stop while the run goes.
    chat.input.value = "and on";
    chat.input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    const open = holdReads();
    await vi.waitFor(() => expect(asked).toEqual(["read", "run", "read"]));
    expect(chat.waiting()).toEqual(["and on"]);

    open();
    await vi.waitFor(() => expect(posted()).toHaveLength(2));
    expect(posted().at(-1)).toEqual(["instead", "go on", "and on"]);
  });

  it("stays in the queue from the reload's own load through the read after it", async () => {
    await restoredFork({ stored: false });
    asked.length = 0;
    const load = holdReads();
    const chat = await mount();
    await chat.say("go on");
    const read = holdReads();
    load();
    await settle();
    expect(asked).toEqual(["read", "read"]);
    expect(chat.waiting()).toEqual(["go on"]);

    read();
    await settle();
    expect(posted()).toEqual([["instead", "go on"]]);
  });

  it("is what the read is made for: none follows the reload's own with nothing waiting", async () => {
    await restoredFork({ stored: false });
    asked.length = 0;
    await mount();
    expect(asked).toEqual(["read"]);
  });
});

describe("a turn sent in a fork still on its first page", () => {
  it.each([
    ["the composer", (chat: Chat) => void chat.say("go on")],
    ["the host", (chat: Chat) => void chat.el.sendMessage("go on")],
  ])("is drawn at once from %s, above which the turns are read", async (_, send) => {
    const chat = await forked(false);
    const open = holdReads();
    send(chat);
    await settle();
    expect(chat.drawn()).toContain("go on");
    expect(chat.waiting()).toEqual([]);

    open();
    const turns = ["one", "ok", "instead", "go on", "ok"];
    await vi.waitFor(() => {
      expect(chat.drawn()).toEqual(turns);
    });
    // None is drawn twice after that.
    await settle();
    expect(chat.drawn()).toEqual(turns);
  });

  it("reads them once for a Retry", async () => {
    const chat = await forked(false);
    asked.length = 0;
    const open = holdReads();
    const retried = chat.el.retryLastTurn();
    await settle();
    expect(asked).toEqual(["read"]);
    server.threadsDown = true;
    server.answers.push({ error: "down", unstored: true });
    open();
    expect(await retried).toBe(true);
    expect(asked).toEqual(["read", "run"]);
  });
});

describe("a fork of a turn that made a call", () => {
  /** A chat picked on a fork of "one", which called `look_up`, and what its page was told since. */
  async function forkedCall(
    ...answers: Parameters<typeof server.answers.push>
  ): Promise<Chat & { missed: ReturnType<typeof vi.fn> }> {
    const chat = await mount({ detach: true });
    chat.el.registerTool({
      name: "look_up",
      description: "Look something up.",
      parameters: { type: "object", properties: {} },
      handler: () => "found",
    });
    server.answers.push({ call: "look_up" }, { text: "ok" }, ...answers);
    await chat.say("one");
    const missed = vi.fn();
    chat.el.addEventListener(MISSED_CALLS_EVENT, missed);
    chat.el.openCheckpoints();
    await settle();
    chat.input.value = "instead";
    (chat.root.querySelector(".checkpoint-fork") as HTMLButtonElement).click();
    await settle();
    return { ...chat, missed };
  }

  it("tells the page of no call of the turns it copied, read for a turn after a failed one", async () => {
    const chat = await forkedCall({ error: "down" }, { text: "ok" });
    await chat.say("go on");

    expect(server.posts.at(-1)?.messages.some(({ role }) => role === "tool")).toBe(true);
    expect(chat.missed).not.toHaveBeenCalled();
  });

  it("keeps the approval it asks for through a check", async () => {
    const chat = await forkedCall({ approval: "delete_card" });
    await chat.el.checkRuns();
    await settle();

    expect(chat.root.querySelector(".approval-btn--approve")).not.toBeNull();
    expect(chat.missed).not.toHaveBeenCalled();
  });
});
