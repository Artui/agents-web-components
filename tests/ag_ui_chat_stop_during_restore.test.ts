/**
 * `stop()` while a stored conversation is still loading. It drops the message that waited for the
 * load and nothing else: the load goes on, and what is sent after it still waits. A send let through
 * would go out from a stale or empty copy, and the server would store that as the whole thread.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, SUBMIT_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";

const DOC = "/agent/capabilities/";

/** What the server holds once a second page has added a turn to the one this tab knows. */
const WHOLE = ["user: one", "assistant: ok", "user: two", "assistant: second"];
const AFTER_STOP = [...WHOLE, "user: after stop", "assistant: ok"];

const document_ = () => Response.json({ contractVersion: 1, surfaces: ["threads", "runs"] });

let server: FakeAgUiServer;
let answer: () => Promise<Response>;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  sessionStorage.clear();
  server = new FakeAgUiServer();
  answer = async () => document_();
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    url === DOC ? answer() : server.fetch(url, init),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/** Hold each read of one conversation until the returned function is called. */
function holdReads(): () => Promise<void> {
  let open = () => {};
  server.gate = new Promise((resolve) => {
    open = resolve;
  });
  return async () => {
    open();
    await settle();
    await settle();
  };
}

/** Hold the capabilities document until the returned function is called. */
function holdDocument(): () => Promise<void> {
  let land = () => {};
  answer = () =>
    new Promise((resolve) => {
      land = () => resolve(document_());
    });
  return async () => {
    land();
    await settle();
    await settle();
  };
}

const WITH_DOCUMENT = { "data-capabilities-url": DOC };

async function mount(attributes: Record<string, string> = {}): Promise<AgUiChat> {
  document.body.replaceChildren();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    endpoint: "/agent/",
    "data-threads-url": "/agent/threads/",
    "data-runs-url": "/agent/runs/",
    "data-start-open": "",
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  document.body.append(el);
  await settle();
  return el;
}

/** Send as the person does. A chat wrongly left held parks the turn here, and never sends it. */
async function type(chat: AgUiChat, text: string): Promise<void> {
  const root = chat.shadowRoot as ShadowRoot;
  (root.querySelector("textarea.input") as HTMLTextAreaElement).value = text;
  (root.querySelector("button.send") as HTMLButtonElement).click();
  await settle();
}

/** A conversation of one turn begun in this tab, to which another page then added one. */
async function begun(attributes: Record<string, string> = {}): Promise<string> {
  const chat = await mount(attributes);
  await chat.sendMessage("one");
  await settle();
  const threadId = chat.threadId as string;
  server.seed(threadId, "two", "second");
  server.posts.length = 0;
  return threadId;
}

describe("stop() while the stored conversation loads", () => {
  it("drops the message that waited, and has the next wait for the load", async () => {
    const threadId = await begun();
    const open = holdReads();
    const chat = await mount();

    const first = chat.sendMessage("first");
    await chat.stop();
    const second = chat.sendMessage("after stop");
    await settle();
    expect(server.posts).toEqual([]);

    await open();
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(server.posts).toHaveLength(1);
    expect(server.said(threadId)).toEqual(AFTER_STOP);
  });

  it("does the same when stop() is called twice", async () => {
    const threadId = await begun();
    const open = holdReads();
    const chat = await mount();

    const first = chat.sendMessage("first");
    await chat.stop();
    await chat.stop();
    const second = chat.sendMessage("after stop");
    await settle();
    expect(server.posts).toEqual([]);

    await open();
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(server.said(threadId)).toEqual(AFTER_STOP);
  });

  it("lets one of several later sends wait, and refuses the rest", async () => {
    const threadId = await begun();
    const open = holdReads();
    const chat = await mount();

    const first = chat.sendMessage("first");
    await chat.stop();
    const second = chat.sendMessage("after stop");
    const third = chat.sendMessage("third");
    await settle();
    expect(server.posts).toEqual([]);

    await open();
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(await third).toBe(false);
    expect(server.said(threadId)).toEqual(AFTER_STOP);
  });

  it("holds the conversation switched to as well, through another stop()", async () => {
    const threadId = await begun();
    const other = "another-thread";
    server.seed(other, "three", "third");
    const open = holdReads();
    const chat = await mount();

    const first = chat.sendMessage("first");
    await chat.stop();
    const switched = chat.switchThread(other);
    const second = chat.sendMessage("second");
    await chat.stop();
    const third = chat.sendMessage("after stop");
    await settle();
    expect(server.posts).toEqual([]);

    await open();
    await switched;
    expect(await first).toBe(false);
    expect(await second).toBe(false);
    expect(await third).toBe(true);
    expect(server.said(other)).toEqual([
      "user: three",
      "assistant: third",
      "user: after stop",
      "assistant: ok",
    ]);
    expect(server.said(threadId)).toEqual(WHOLE);
  });

  it("goes on holding a restore that resumes a run, and refuses a send as before", async () => {
    const threadId = await begun();
    const chat = await mount();
    chat.conversationStore.saveCheckpoint(threadId, { toolCallId: "moved" });
    const open = holdReads();
    const reloaded = await mount();

    await reloaded.stop();
    expect(await reloaded.sendMessage("after stop")).toBe(false);
    expect(server.posts).toEqual([]);

    await open();
    expect(server.said(threadId).slice(0, WHOLE.length)).toEqual(WHOLE);
  });
});

describe("stop() while a conversation is held for the capabilities document", () => {
  it("has the next message wait for the document and then the load", async () => {
    const threadId = await begun(WITH_DOCUMENT);
    const land = holdDocument();
    const chat = await mount(WITH_DOCUMENT);
    const open = holdReads();

    const first = chat.sendMessage("first");
    await chat.stop();
    const second = chat.sendMessage("after stop");
    await land();
    expect(server.posts).toEqual([]);

    await open();
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(server.said(threadId)).toEqual(AFTER_STOP);
  });

  it("has it wait when the document has landed and the load it asked for is still open", async () => {
    const threadId = await begun(WITH_DOCUMENT);
    const land = holdDocument();
    const chat = await mount(WITH_DOCUMENT);
    const open = holdReads();

    const first = chat.sendMessage("first");
    await land();
    await chat.stop();
    const second = chat.sendMessage("after stop");
    await settle();
    expect(server.posts).toEqual([]);

    await open();
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(server.said(threadId)).toEqual(AFTER_STOP);
  });
});

describe("stop() on a held send once there is no restore to hold", () => {
  /** Stop the next send from the event that announces it, before its run starts. */
  function stopNext(chat: AgUiChat): void {
    chat.addEventListener(SUBMIT_EVENT, () => void chat.stop(), { once: true });
  }

  it("leaves the chat free after a restore that has ended", async () => {
    const threadId = await begun();
    const chat = await mount();

    stopNext(chat);
    await chat.sendMessage("first");
    await type(chat, "after stop");
    expect(server.said(threadId)).toEqual(AFTER_STOP);
  });

  it("leaves it free when the stopped turn is one the ending restore sent", async () => {
    const threadId = await begun();
    const open = holdReads();
    const chat = await mount();
    await type(chat, "typed");

    stopNext(chat);
    await open();
    await type(chat, "after stop");
    expect(server.said(threadId)).toEqual(AFTER_STOP);
  });

  it("leaves the chat free after a restore that a new chat left behind", async () => {
    await begun();
    holdReads();
    const chat = await mount();
    chat.newChat();

    stopNext(chat);
    await chat.sendMessage("first");
    await type(chat, "after stop");
    expect(server.posts).toHaveLength(1);
  });
});
