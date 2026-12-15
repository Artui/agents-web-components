import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { FakeAgUiServer } from "../helpers/fake_ag_ui_server.js";

/**
 * A tab duplicated while its fork's earlier turns are still only on the server.
 *
 * A browser gives a window opened from this one a copy of its `sessionStorage`,
 * which is what duplicating a tab does and what happy-dom has no window for.
 */

const opened: Window[] = [];

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  for (const tab of opened.splice(0)) {
    tab.close();
  }
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** This tab's duplicate, with the element defined in it and `server` behind its requests. */
async function duplicate(server: FakeAgUiServer): Promise<Window> {
  const tab = window.open("about:blank", "_blank", "popup");
  if (tab === null) {
    throw new Error("the browser opened no window");
  }
  opened.push(tab);
  Object.assign(tab, { fetch: server.fetch });
  const script = tab.document.createElement("script");
  script.type = "module";
  const source = new URL("../../src/core/define_chat.ts", import.meta.url).href;
  script.textContent = `import { defineChat } from ${JSON.stringify(source)}; defineChat();`;
  tab.document.head.append(script);
  await tab.customElements.whenDefined(ELEMENT_TAG);
  return tab;
}

/** A chat in `tab`, over the thread its storage names. */
async function mount(tab: Window) {
  const el = tab.document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-runs-url", "/agent/runs/");
  el.setAttribute("data-threads-url", "/agent/threads/");
  tab.document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  await vi.waitFor(() => expect(el.hasAttribute("data-restoring")).toBe(false));
  const button = (selector: string) =>
    vi.waitFor(() => {
      const found = root.querySelector<HTMLButtonElement>(selector);
      expect(found).not.toBeNull();
      return found as HTMLButtonElement;
    });
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  return { el, root, input, button };
}

describe("a duplicated tab", () => {
  it.each([
    ["the server never stored", { error: "down", unstored: true }],
    ["the server holds, though it could not be read", { text: "ok" }],
  ] as const)("keeps the earlier turns of a fork %s", async (_, answer) => {
    const server = new FakeAgUiServer();
    vi.stubGlobal("fetch", server.fetch);
    const run = server.seed("source", "one", "first");
    server.threadsDown = true;
    server.answers.push(answer);
    const chat = await mount(window);
    chat.el.openCheckpoints();
    const fork = await chat.button(".checkpoint-fork");
    chat.input.value = "instead";
    fork.click();
    await vi.waitFor(() => expect(server.posts).toHaveLength(1));
    const threadId = chat.el.threadId as string;
    await vi.waitFor(async () => expect(await stored(chat.el, threadId)).toContain("instead"));

    const twin = await mount(await duplicate(server));
    expect(twin.el.threadId).toBe(threadId);
    server.threadsDown = false;
    expect(await twin.el.sendMessage("go on")).toBe(true);

    expect(server.posts[0]?.path).toBe(`/agent/fork/${run}/`);
    const said = server.said(threadId);
    expect(said.slice(0, 3)).toEqual(["user: one", "assistant: first", "user: instead"]);
    expect(said.slice(-2)).toEqual(["user: go on", "assistant: ok"]);
  });
});

/** The words this tab holds for `threadId`. */
async function stored(el: AgUiChat, threadId: string): Promise<readonly unknown[]> {
  return ((await el.conversationStore.loadMessages(threadId)) ?? []).map(({ content }) => content);
}
