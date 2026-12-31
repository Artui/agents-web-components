import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
  CAPABILITIES_ERROR_EVENT,
  ELEMENT_TAG,
  RUN_FINISHED_EVENT,
  THREAD_EVENT,
} from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { MemoryStore } from "../../src/core/memory_store.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * What a person has in front of them when a page has the chat read its
 * capabilities document again: the retry brings the surfaces back by a remount,
 * which drops focus and every scroll position on its own.
 */

const DOC = "/agent/capabilities/";
const SURFACES = ["threads", "routines", "attachments"];

/** What the server answers for the document. */
let answer: () => Response | Promise<Response>;
/** The server's conversations wait for this. */
let thread: Promise<void>;

const down = (): Response => new Response("down", { status: 503 });
const up = (): Response => Response.json({ contractVersion: 1, surfaces: SURFACES });

/** A conversation taller than the panel, each answer with a link in it. */
const MESSAGES = Array.from({ length: 24 }, (_, turn) => ({
  id: `m${turn}`,
  role: turn % 2 === 0 ? "user" : "assistant",
  content:
    turn % 2 === 0
      ? `Question ${turn}`
      : `Answer ${turn}, [read more](https://example.com/${turn})`,
}));

beforeAll(async () => {
  defineChat();
  await page.viewport(1280, 800);
});

beforeEach(() => {
  answer = down;
  thread = Promise.resolve();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === DOC) {
      return answer();
    }
    if (url === "/agent/threads/") {
      return Response.json({ threads: [] });
    }
    if (!url.startsWith("/agent/threads/")) {
      return Response.json({});
    }
    // Only the conversation on screen is slow.
    await (url.includes("another") ? undefined : thread);
    return Response.json({ messages: MESSAGES });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const root = (el: AgUiChat) => el.shadowRoot as ShadowRoot;
const find = <E extends HTMLElement = HTMLElement>(el: AgUiChat, selector: string) =>
  root(el).querySelector(selector) as E;
const list = (el: AgUiChat) => find(el, ".messages");
const routines = (el: AgUiChat) => find(el, ".header-btn--routines");
const jumpShows = (el: AgUiChat) => getComputedStyle(find(el, ".jump-latest")).display !== "none";
/** How far the reader is from the foot. */
const fromFoot = (el: AgUiChat) => {
  const { scrollHeight, scrollTop, clientHeight } = list(el);
  return scrollHeight - scrollTop - clientHeight;
};
const settled = () => new Promise((resolve) => setTimeout(resolve, 60));

/** A chat with the conversation on screen, whose capabilities could not be read. */
async function mount(prepare: (el: AgUiChat) => void = () => undefined): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    endpoint: "/agent/",
    "data-start-open": "",
    "data-capabilities-url": DOC,
    "data-threads-url": "/agent/threads/",
    "data-routines-url": "/agent/routines/",
    "data-attachments-url": "/agent/attachments/",
  })) {
    el.setAttribute(name, value);
  }
  const store = new MemoryStore();
  store.saveMessages(store.threadId(), MESSAGES as never);
  el.conversationStore = store;
  prepare(el);
  const failed = new Promise((resolve) => {
    el.addEventListener(CAPABILITIES_ERROR_EVENT, resolve, { once: true });
  });
  document.body.append(el);
  await failed;
  await vi.waitFor(() => expect(list(el).querySelectorAll("a")).toHaveLength(12));
  await settled();
  expect(routines(el)).toBeNull();
  return el;
}

/** Hold the conversation back on the server until `end`. */
function held(): { readonly end: () => void } {
  let end: () => void = () => undefined;
  thread = new Promise((resolve) => {
    end = resolve;
  });
  return { end: () => end() };
}

/** Let the server answer, retry, and wait until the conversation is drawn again. */
async function retry(el: AgUiChat): Promise<void> {
  answer = up;
  const drawn = new Promise((resolve) => {
    el.addEventListener(THREAD_EVENT, resolve, { once: true });
  });
  await el.retryCapabilities();
  await drawn;
  await settled();
  expect(routines(el)).not.toBeNull();
  expect(find(el, ".attach-btn").hidden).toBe(false);
}

describe("the surfaces back after retryCapabilities()", () => {
  it("leave the thread, and the reader where they were in it", async () => {
    const el = await mount();
    const thread = el.threadId;
    list(el).scrollTop = 200;
    await settled();
    await retry(el);
    expect(el.threadId).toBe(thread);
    expect(list(el).querySelectorAll("a")).toHaveLength(12);
    expect(list(el).scrollTop).toBe(200);
    // Nothing came below while the reader was up there.
    expect(jumpShows(el)).toBe(false);
  });

  it("leave the button to the latest message, for a reader who had missed one", async () => {
    const el = await mount();
    list(el).scrollTop = 200;
    await settled();
    el.appendMessage("assistant", "Something new");
    expect(jumpShows(el)).toBe(true);
    await retry(el);
    expect(list(el).scrollTop).toBe(200);
    expect(jumpShows(el)).toBe(true);
    list(el).scrollTop = list(el).scrollHeight;
    await settled();
    expect(jumpShows(el)).toBe(false);
  });

  it("leave a reader at the foot there", async () => {
    const el = await mount();
    await retry(el);
    expect(list(el).scrollTop).toBeGreaterThan(200);
    expect(fromFoot(el)).toBeLessThan(4);
    expect(jumpShows(el)).toBe(false);
  });

  it("leave a reader at the foot of a conversation opened while this one was drawn again", async () => {
    const el = await mount();
    list(el).scrollTop = 200;
    await settled();
    el.appendMessage("assistant", "Something new");
    const load = held();
    answer = up;
    await el.retryCapabilities();
    await el.switchThread("another");
    await settled();
    load.end();
    await settled();
    expect(fromFoot(el)).toBeLessThan(4);
    expect(jumpShows(el)).toBe(false);
  });

  it("leave a turn sent while it was drawn again on screen", async () => {
    const agent = makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        emit.text("The newest answer");
      },
    });
    const el = await mount((chat) => {
      chat.agentFactory = () => agent.agent;
    });
    list(el).scrollTop = 200;
    await settled();
    const load = held();
    answer = up;
    el.focusComposer();
    await el.retryCapabilities();
    await userEvent.keyboard("One more{Enter}");
    load.end();
    await vi.waitFor(() => expect(list(el).textContent).toContain("The newest answer"));
    await settled();
    expect(fromFoot(el)).toBeLessThan(4);
  });

  it("leave the draft, and focus with it in the composer", async () => {
    const el = await mount();
    el.focusComposer();
    await userEvent.keyboard("half a question");
    await retry(el);
    expect(root(el).activeElement).toBe(find(el, "textarea"));
    await userEvent.keyboard(", whole");
    expect(el.draft).toBe("half a question, whole");
  });

  it.each([
    ["a link in the conversation", (el: AgUiChat) => list(el).querySelectorAll("a")[3]],
    ["a button of the header", (el: AgUiChat) => find(el, ".header-btn--new")],
    ["a control beside the composer", (el: AgUiChat) => find(el, ".send")],
  ])("leave focus on %s", async (_, control) => {
    const el = await mount();
    const before = control(el) as HTMLElement;
    before.focus({ preventScroll: true });
    expect(root(el).activeElement).toBe(before);
    await retry(el);
    expect(root(el).activeElement).toBe(control(el));
    expect(root(el).activeElement).not.toBeNull();
  });

  it("leave focus on the More button for an item of its menu, which has closed", async () => {
    const el = await mount((chat) => {
      chat.setAttribute("data-theme-toggle", "");
      chat.style.width = "260px";
    });
    const more = find(el, ".header-btn--more");
    more.focus();
    await userEvent.keyboard("{Enter}");
    expect(root(el).activeElement?.closest(".header-menu")).not.toBeNull();
    await retry(el);
    expect(root(el).activeElement).toBe(find(el, ".header-btn--more"));
  });

  it("leave focus on the page's own Try again, in the chat's slot or beside it", async () => {
    const el = await mount();
    const press = document.createElement("button");
    for (const place of [el, document.body]) {
      press.slot = "above-composer";
      place.append(press);
      press.focus();
      answer = down;
      await el.retryCapabilities();
      expect(document.activeElement).toBe(press);
    }
    el.append(press);
    press.focus();
    await retry(el);
    expect(document.activeElement).toBe(press);
  });

  it("wait for a run in flight, which goes on to its end", async () => {
    let finish: () => void = () => undefined;
    const agent = makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        emit.text("The answer");
      },
    });
    const el = await mount((chat) => {
      chat.agentFactory = () => agent.agent;
    });
    const outcomes: string[] = [];
    el.addEventListener(RUN_FINISHED_EVENT, (event) => {
      outcomes.push((event as CustomEvent<{ outcome: string }>).detail.outcome);
    });
    // A new one, as a conversation that already exists sends nothing until the document is read.
    el.newChat();
    void el.sendMessage("Go on");
    await vi.waitFor(() => expect(el.running).toBe(true));
    el.draft = "the next one";
    answer = up;
    expect(await el.retryCapabilities()).toEqual({ contractVersion: 1, surfaces: SURFACES });
    await settled();
    expect(el.running).toBe(true);
    expect(agent.abortRuns).toBe(0);
    expect(routines(el)).toBeNull();
    finish();
    await vi.waitFor(() => expect(routines(el)).not.toBeNull());
    expect(outcomes).toEqual(["completed"]);
    expect(el.draft).toBe("the next one");
  });
});
