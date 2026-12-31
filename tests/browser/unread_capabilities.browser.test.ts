import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { MemoryStore } from "../../src/core/memory_store.js";

/** What a person has in front of them while nobody knows where the conversation is kept. */

const DOC = "/agent/capabilities/";
const MESSAGES = [
  { id: "u", role: "user", content: "one" },
  { id: "a", role: "assistant", content: "ok" },
];

let answers: ((response: Response) => void)[];

const down = () => new Response("down", { status: 503 });
const up = () => Response.json({ contractVersion: 1, surfaces: ["threads"] });
const root = (el: AgUiChat) => el.shadowRoot as ShadowRoot;
const find = <E extends HTMLElement>(el: AgUiChat, selector: string) =>
  root(el).querySelector(selector) as E;

/** A chat with an earlier conversation in the tab, whose document is on its way. */
async function mount(): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    endpoint: "/agent/",
    "data-start-open": "",
    "data-capabilities-url": DOC,
    "data-threads-url": "/agent/threads/",
  })) {
    el.setAttribute(name, value);
  }
  const store = new MemoryStore();
  store.saveMessages(store.threadId(), MESSAGES as never);
  el.conversationStore = store;
  document.body.append(el);
  await vi.waitFor(() => expect(find(el, ".message-action--retry")).not.toBeNull());
  return el;
}

describe("a conversation whose capabilities document is unread (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    sessionStorage.clear();
    answers = [];
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", async (url: string) => {
      if (url === DOC) {
        return new Promise<Response>((resolve) => answers.push(resolve));
      }
      return Response.json(url === "/agent/threads/" ? { threads: [] } : { messages: MESSAGES });
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows no Retry until the document is read, and moves nothing for it", async () => {
    const el = await mount();
    const { top } = find(el, ".message--assistant").getBoundingClientRect();
    expect(getComputedStyle(find(el, ".message-action--retry")).visibility).toBe("hidden");

    answers[0]?.(up());
    await vi.waitFor(() => expect(el.hasAttribute("data-restoring")).toBe(false));

    expect(getComputedStyle(find(el, ".message-action--retry")).visibility).toBe("visible");
    expect(find(el, ".message--assistant").getBoundingClientRect().top).toBe(top);
  });

  it("puts a keyboard's focus in the composer once Try again has read it", async () => {
    const el = await mount();
    answers[0]?.(down());
    await vi.waitFor(() => expect(find(el, ".load-failure-retry")).not.toBeNull());
    find(el, ".load-failure-retry").focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]?.(up());
    await vi.waitFor(() => expect(find(el, ".load-failure")).toBeNull());
    await vi.waitFor(() => expect(el.hasAttribute("data-restoring")).toBe(false));
    expect(root(el).activeElement?.matches("textarea.input")).toBe(true);
  });
});
