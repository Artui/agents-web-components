/**
 * `data-threads-cache="false"` before the capabilities document has said whether the server keeps
 * the conversations: none of the text reaches the browser's storage, and none of it is lost.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { FakeAgUiServer } from "../helpers/fake_ag_ui_server.js";

const DOC = "/agent/capabilities/";
const OTHER_DOC = "/other/capabilities/";
const ASKED = "Is Ada ill?";
const TOLD = "Ada is well.";
const MORE = "And Grace?";
const FILLED = "Ada's address";
const TEXTS = [ASKED, TOLD, MORE, FILLED];

const named = (...surfaces: string[]) => Response.json({ contractVersion: 1, surfaces });
const lists = () => named("threads", "runs");
const down = () => new Response("down", { status: 503 });
const missing = () => new Response("none", { status: 404 });
const unread = () => new Promise<Response>(() => {});

let server: FakeAgUiServer;
let answer: () => Response | Promise<Response>;

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

function create(attributes: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    id: "help",
    endpoint: "/agent/",
    "data-threads-url": "/agent/threads/",
    "data-capabilities-url": DOC,
    "data-threads-cache": "false",
    "data-max-tool-rounds": "1",
    "data-start-open": "",
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  el.registerTool({
    name: "fill_field",
    description: "Fill a field",
    parameters: { type: "object" },
    handler: () => FILLED,
  });
  return el;
}

/** Open the page, in place of the one before as a reload does. */
async function open(attributes: Record<string, string> = {}): Promise<AgUiChat> {
  document.body.replaceChildren();
  const el = create(attributes);
  document.body.append(el);
  await settle();
  return el;
}

/** Answer the document that is being read. */
function held(): (response: Response) => Promise<void> {
  let land: (response: Response) => void = () => {};
  answer = () =>
    new Promise((resolve) => {
      land = resolve;
    });
  return async (response) => {
    land(response);
    await settle();
  };
}

const drawn = (el: AgUiChat): (string | undefined)[] =>
  [...(el.shadowRoot as ShadowRoot).querySelectorAll(".message")].map((each) =>
    each.textContent?.trim(),
  );

const threadOf = (el: AgUiChat): string => String(el.threadId);

const continues = (el: AgUiChat): HTMLButtonElement[] => [
  ...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLButtonElement>(
    ".run-notice--round-limit button",
  ),
];

/** Every value either storage holds that has any of the conversation in it, whatever its key. */
const kept = (): string[] =>
  [sessionStorage, localStorage]
    .flatMap((storage) => Object.entries({ ...storage }))
    .filter(([, value]) => TEXTS.some((text) => String(value).includes(text)))
    .map(([key]) => key);

const titles = async (el: AgUiChat): Promise<string[]> =>
  (await el.conversationStore.listThreads()).map(({ title }) => title);

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  server = new FakeAgUiServer();
  server.answers.push({ text: TOLD });
  answer = unread;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    url === DOC || url === OTHER_DOC ? Promise.resolve(answer()) : server.fetch(url, init),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([
  ["has not been read", unread],
  ["answered 503", down],
])("while the document %s", (_, answered) => {
  beforeEach(() => {
    answer = answered;
  });

  it("writes none of a new conversation to the browser", async () => {
    const el = await open();
    await el.sendMessage(ASKED);
    expect(kept()).toEqual([]);

    await el.sendMessage(MORE);
    expect(kept()).toEqual([]);
    expect(drawn(el)).toEqual([ASKED, TOLD, MORE, "ok"]);
    expect(server.posts.at(-1)?.messages).toHaveLength(3);
  });

  it("writes none of what a run left to go on from", async () => {
    server.answers[0] = { call: "fill_field" };
    const el = await open();
    await el.sendMessage(ASKED);

    expect(continues(el)).toHaveLength(1);
    expect(kept()).toEqual([]);
  });

  it("keeps it in the page: the list names it, and the chat draws it again", async () => {
    const el = await open();
    await el.sendMessage(ASKED);
    const threadId = threadOf(el);
    el.newChat();
    expect(await titles(el)).toEqual([ASKED]);

    // Not awaited: it ends once the document has been read.
    void el.switchThread(threadId);
    await settle();
    expect(drawn(el)).toEqual([ASKED, TOLD]);
    expect(kept()).toEqual([]);
  });

  it("holds it when the chat is moved in the page", async () => {
    const el = await open();
    await el.sendMessage(ASKED);
    const place = document.createElement("div");
    document.body.append(place);
    place.append(el);
    await settle();

    expect(drawn(el)).toEqual([ASKED, TOLD]);
    expect(kept()).toEqual([]);
  });

  it("leaves the server to give it back after a reload", async () => {
    const before = await open();
    await before.sendMessage(ASKED);
    answer = lists;
    const el = await open();

    expect(el.threadId).toBe(before.threadId);
    expect(drawn(el)).toEqual([ASKED, TOLD]);
    expect(kept()).toEqual([]);
  });

  it("goes on storing it without data-threads-cache", async () => {
    const el = await open({ "data-threads-cache": "true" });
    await el.sendMessage(ASKED);

    expect(kept()).toHaveLength(2);
  });
});

describe("once the document lists the conversations", () => {
  it("shows the server's, sends the whole of it, and has written none", async () => {
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    await land(lists());
    expect(drawn(el)).toEqual([ASKED, TOLD]);

    await el.sendMessage(MORE);
    expect(server.said(threadOf(el))).toEqual([
      `user: ${ASKED}`,
      `assistant: ${TOLD}`,
      `user: ${MORE}`,
      "assistant: ok",
    ]);
    expect(kept()).toEqual([]);
  });

  it("does so after a read that failed and was made again", async () => {
    answer = down;
    const el = await open();
    await el.sendMessage(ASKED);
    answer = lists;
    await el.retryCapabilities();
    await settle();
    await el.sendMessage(MORE);

    expect(server.said(threadOf(el))).toHaveLength(4);
    expect(kept()).toEqual([]);
  });

  it("writes none when it lands during a run, which it waits for", async () => {
    server.runMs = 150;
    const land = held();
    const el = await open();
    const sent = el.sendMessage(ASKED);
    await land(lists());
    expect(el.running).toBe(true);
    await sent;
    await settle();

    expect(drawn(el)).toEqual([ASKED, TOLD]);
    expect(kept()).toEqual([]);
  });

  it("keeps a turn the server never stored, and sends it with the next", async () => {
    server.answers[0] = { error: "Broke.", unstored: true };
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    expect(server.threads.size).toBe(0);
    await land(lists());
    expect(drawn(el)[0]).toBe(ASKED);
    expect(kept()).toEqual([]);

    await el.sendMessage(MORE);
    expect(server.said(threadOf(el))).toContain(`user: ${ASKED}`);
    expect(kept()).toEqual([]);
  });

  it("keeps a later turn the server never stored, after the ones it did", async () => {
    server.answers.push({ error: "Broke.", unstored: true });
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    await el.sendMessage(MORE);
    await land(lists());
    expect(drawn(el)).toEqual([ASKED, TOLD, MORE]);
    expect(kept()).toEqual([]);

    await el.sendMessage("Anyone else?");
    expect(server.said(threadOf(el))).toEqual([
      `user: ${ASKED}`,
      `assistant: ${TOLD}`,
      `user: ${MORE}`,
      "user: Anyone else?",
      "assistant: ok",
    ]);
  });

  it("takes the server's where another page has gone on from there", async () => {
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    server.seed(threadOf(el), "From elsewhere", "Heard.");
    await land(lists());

    expect(drawn(el)).toEqual([ASKED, TOLD, "From elsewhere", "Heard."]);
  });

  it("still offers to go on from results the server has not had", async () => {
    server.answers[0] = { call: "fill_field" };
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    await land(lists());
    expect(continues(el)).toHaveLength(1);
    expect(kept()).toEqual([]);

    continues(el)[0]?.click();
    await settle();
    expect(server.posts.at(-1)?.messages.at(-1)?.content).toContain(FILLED);
    expect(kept()).toEqual([]);
  });
});

describe.each([
  ["answers 404", missing],
  ["is read and lists no conversations", () => named("tools")],
])("once the document %s", (_, settled) => {
  it("stores what was held before, and brings it back after a reload", async () => {
    const land = held();
    const before = await open();
    await before.sendMessage(ASKED);
    expect(kept()).toEqual([]);
    await land(settled());
    expect(kept()).toHaveLength(2);

    answer = settled;
    const el = await open();
    expect(drawn(el)).toEqual([ASKED, TOLD]);
    expect(await titles(el)).toEqual([ASKED]);
  });

  it("stores what is said from then on", async () => {
    answer = settled;
    const before = await open();
    await before.sendMessage(ASKED);
    await before.sendMessage(MORE);

    expect(drawn(await open())).toEqual([ASKED, TOLD, MORE, "ok"]);
  });

  it("stores what a run left to go on from", async () => {
    server.answers[0] = { call: "fill_field" };
    const land = held();
    const before = await open();
    await before.sendMessage(ASKED);
    await land(settled());

    answer = settled;
    expect(continues(await open())).toHaveLength(1);
  });

  it("lists several in the order they were last said in", async () => {
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    const first = threadOf(el);
    el.newChat();
    await settle();
    await el.sendMessage("Who is Grace?");
    void el.switchThread(first);
    await settle();
    const listed = await el.conversationStore.listThreads();
    await land(settled());

    expect(listed.map(({ title }) => title)).toEqual(["Who is Grace?", ASKED]);
    expect(kept()).toHaveLength(2);
    expect(await el.conversationStore.listThreads()).toEqual(listed);
  });
});

describe("an attribute the page changes", () => {
  it("withholds again once the document named is another one, and not read", async () => {
    answer = missing;
    const el = await open();
    answer = unread;
    el.setAttribute("data-capabilities-url", OTHER_DOC);
    void el.getCapabilities();
    await el.sendMessage(ASKED);

    expect(kept()).toEqual([]);
  });

  it("withholds from when data-threads-cache says so, and stores again when it does not", async () => {
    const el = await open({ "data-threads-cache": "true" });
    el.setAttribute("data-threads-cache", "false");
    await el.sendMessage(ASKED);
    expect(kept()).toEqual([]);

    el.removeAttribute("data-threads-cache");
    await el.sendMessage(MORE);
    expect(kept()).toHaveLength(2);
  });

  it("stores what was held when the chat comes back without data-threads-url", async () => {
    const el = await open();
    await el.sendMessage(ASKED);
    el.remove();
    el.removeAttribute("data-threads-url");
    document.body.append(el);
    await settle();

    expect(drawn(el)).toEqual([ASKED, TOLD]);
    expect(kept()).toHaveLength(2);
  });
});

describe("a conversation the tab has stored already", () => {
  it("is drawn, and not written again until the tab is where it stays", async () => {
    answer = missing;
    const el = await open();
    await el.sendMessage(ASKED);
    const before = { ...sessionStorage };
    answer = down;
    await el.retryCapabilities();
    await el.sendMessage(MORE);
    expect({ ...sessionStorage }).toEqual(before);

    answer = missing;
    await el.retryCapabilities();
    answer = unread;
    expect(drawn(await open())).toEqual([ASKED, TOLD, MORE, "ok"]);
  });
});

describe("what is held in the page", () => {
  it("goes with a conversation that is deleted", async () => {
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    el.conversationStore.clear(threadOf(el));
    await land(missing());

    expect(kept()).toEqual([]);
  });

  it("goes with the person who leaves", async () => {
    const land = held();
    const el = await open({ "user-key": "ada" });
    await el.sendMessage(ASKED);
    const threadId = threadOf(el);
    el.userKey = "grace";
    await settle();
    expect(await el.conversationStore.loadMessages(threadId)).toBeNull();
    el.userKey = "ada";
    expect(await el.conversationStore.loadMessages(threadId)).toBeNull();
    await land(missing());

    expect(await titles(el)).toEqual([]);
    expect(kept()).toEqual([]);
  });

  it("moves to the person a page names late", async () => {
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    el.userKey = "ada";
    await settle();
    expect(drawn(el)).toEqual([ASKED, TOLD]);
    expect(kept()).toEqual([]);
    await land(missing());

    expect(kept().every((key) => key.includes("#ada"))).toBe(true);
    expect(kept()).toHaveLength(2);
  });

  it("does not come back once the page has purged the conversation", async () => {
    const land = held();
    const el = await open();
    await el.sendMessage(ASKED);
    for (const key of Object.keys({ ...sessionStorage })) {
      sessionStorage.removeItem(key);
    }
    await land(missing());

    expect(kept()).toEqual([]);
  });
});
