import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { ComposerMentions } from "../src/ui/composer/composer_mentions.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import recorded from "./fixtures/mentions.json";
import { MentionsServer, mentionsAnswer } from "./helpers/mentions_server.js";
import { settleChunks } from "./helpers/settle_chunks.js";

const MENTIONS = { "data-mentions-url": "/agent/mentions/" };

let server: MentionsServer;

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  sessionStorage.clear();
  server = new MentionsServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const settle = async () => {
  await settleChunks();
  await new Promise((resolve) => setTimeout(resolve, 20));
};

/** Longer than the pause before a search. */
const searched = () => new Promise((resolve) => setTimeout(resolve, 200));

async function mount(
  attributes: Record<string, string> = MENTIONS,
  store?: ClientConversationStore,
) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  if (store !== undefined) {
    el.conversationStore = store;
  }
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  await settle();
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  const palette = root.querySelector("#mention-palette") as HTMLElement;
  const press = (key: string, init: KeyboardEventInit = {}) =>
    !input.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }),
    );
  return {
    el,
    root,
    input,
    palette,
    press,
    /** Put `text` in the composer as typing does, with the caret at its end. */
    type: (text: string) => {
      input.value = text;
      input.setSelectionRange(text.length, text.length);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
    labels: () =>
      [...palette.querySelectorAll("[part~=mention-item-label]")].map((each) => each.textContent),
    send: async () => {
      press("Enter");
      await settle();
    },
  };
}

const asked = () => server.searches.map((each) => Object.fromEntries(each));
const sent = () => server.runs.map(({ messages }) => messages.at(-1)?.metadata?.["mentions"]);

describe("the mentions a chat reads", () => {
  it("asks for nothing new, and opens nothing, without the attribute", async () => {
    const { type, palette } = await mount({});
    type("Ask @ana");
    await searched();
    expect(server.requests).toEqual([]);
    expect(palette.hidden).toBe(true);
  });

  it("asks for nothing where the capabilities document does not name mentions", async () => {
    const document_ = { ...recorded.capabilities, surfaces: ["tools"] };
    const seen: string[] = [];
    let declared: object = document_;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      seen.push(url);
      return url === "/agent/capabilities/" ? Response.json(declared) : server.fetch(url, init);
    });
    const attributes = { ...MENTIONS, "data-capabilities-url": "/agent/capabilities/" };
    const { el, type } = await mount(attributes);
    type("@ana");
    await searched();
    expect(seen).toEqual(["/agent/capabilities/"]);

    el.remove();
    declared = recorded.capabilities;
    await mount(attributes);
    expect(seen).toContain("/agent/mentions/");
  });

  it("reads the triggers with the chat's own headers, on connect and on reload()", async () => {
    const headers: unknown[] = [];
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      headers.push(new Headers(init?.headers).get("X-Token"));
      return server.fetch(url, init);
    });
    const { el } = await mount();
    el.headers = { "X-Token": "t" };
    await el.reload();
    expect(server.requests).toEqual(["/agent/mentions/", "/agent/mentions/"]);
    expect(headers).toEqual([null, "t"]);
  });

  it("reads them again for the next user, whose menu never offers the last one's", async () => {
    const { el, type, palette, labels } = await mount({ ...MENTIONS, "user-key": "ana" });
    type("@ana");
    await vi.waitFor(() => expect(labels()).toHaveLength(2));
    let answer: (response: Response) => void = () => {};
    const fetched = vi.fn((_url: string) => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal("fetch", fetched);
    el.setAttribute("user-key", "bo");
    await settle();
    expect(palette.hidden).toBe(true);
    type("@ana");
    await searched();
    // The new user's read of the triggers, still out, and no search by the last one's.
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(["/agent/mentions/"]);
    vi.stubGlobal("fetch", server.fetch);
    answer(mentionsAnswer("triggers"));
    await settle();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
  });

  it("reads them for a user named only after connecting", async () => {
    const { el } = await mount();
    el.setAttribute("user-key", "ana");
    await settle();
    expect(server.requests).toEqual(["/agent/mentions/", "/agent/mentions/"]);
  });

  it("drops an older read that lands after a newer one", async () => {
    const answers: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", () => new Promise((resolve) => answers.push(resolve)));
    const { el, type } = await mount();
    const again = el.reload();
    await settle();
    answers[1]?.(mentionsAnswer("triggers"));
    await again;
    answers[0]?.(Response.json([]));
    await settle();
    vi.stubGlobal("fetch", server.fetch);
    type("@ana");
    await searched();
    expect(asked()).toEqual([{ trigger: "people", q: "ana" }]);
  });

  it("warns when the read fails, and leaves the composer working", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const refused = mentionsAnswer("unauthenticated");
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url === "/agent/mentions/" ? Promise.resolve(refused) : server.fetch(url, init),
    );
    const { type, send } = await mount();
    expect(warn.mock.calls[0]?.[0]).toContain("/agent/mentions/");
    type("@ana");
    await send();
    expect(server.runs).toHaveLength(1);
  });

  it("warns when the menu's chunk fails to load, and reload() tries again", async () => {
    const chunk = "../src/ui/composer/mentions_menu_view.js";
    vi.resetModules();
    vi.doMock(chunk, () => {
      throw new Error("chunk missing");
    });
    const { MentionsMenu } = await import("../src/ui/composer/mentions_menu.js");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const input = document.createElement("textarea");
    document.body.append(input);
    const request = vi.fn(async () => mentionsAnswer("triggers"));
    const menu = new MentionsMenu({
      input,
      held: new ComposerMentions(),
      url: () => "/agent/mentions/",
      thread: () => null,
      request,
      blocked: () => false,
      strings: () => DEFAULT_UI_STRINGS,
      announce: () => {},
      changed: () => {},
      loaded: () => {},
    });
    await menu.fetch();
    expect(warn).toHaveBeenCalledWith(
      "<ag-ui-chat>: loading the mentions menu failed",
      expect.any(Error),
    );
    expect(menu.onKeydown(new KeyboardEvent("keydown", { key: "Enter" }))).toBe(false);
    vi.doUnmock(chunk);
    await menu.fetch();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("asks for nothing once the element left the page before its menu loaded", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-mentions-url", "/agent/mentions/");
    document.body.appendChild(el);
    await Promise.resolve();
    el.remove();
    await settle();
    expect(server.requests).toEqual([]);
  });

  it("searches for a mention typed while the triggers were read, if the field has focus", async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise((resolve) => (answer = resolve)));
    const { input, type, labels } = await mount();
    input.focus();
    type("@ana");
    vi.stubGlobal("fetch", server.fetch);
    answer(mentionsAnswer("triggers"));
    await vi.waitFor(() => expect(labels()).toEqual(["Ana Silva", "Analytics"]));
  });

  it("searches for nothing when the triggers land while the field has no focus", async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise((resolve) => (answer = resolve)));
    const { type } = await mount();
    type("@ana");
    vi.stubGlobal("fetch", server.fetch);
    answer(mentionsAnswer("triggers"));
    await settle();
    await searched();
    expect(asked()).toEqual([]);
  });

  it("takes no trigger as answered when the menu lands under a caret in mid text", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-mentions-url", "/agent/mentions/");
    document.body.appendChild(el);
    const input = el.shadowRoot?.querySelector("textarea.input") as HTMLTextAreaElement;
    // Typed in the same task, so before the menu's chunk is here to see it.
    input.focus();
    input.value = "@an @";
    input.setSelectionRange(3, 3);
    await vi.waitFor(() => expect(asked()).toHaveLength(1));
    input.setSelectionRange(5, 5);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await searched();
    expect(asked()[1]).toEqual({ trigger: "people", q: "" });
  });

  it("searches for nothing once the element left the page during the pause", async () => {
    const { el, type } = await mount();
    type("@ana");
    el.remove();
    await searched();
    expect(asked()).toEqual([]);
  });
});

describe("the search behind the mentions menu", () => {
  it("names the trigger by its name, once typing pauses", async () => {
    const { type, labels, palette } = await mount();
    type("Ask @a");
    type("Ask @an");
    type("Ask @an&a");
    type("Ask @ana");
    await vi.waitFor(() => expect(labels()).toEqual(["Ana Silva", "Analytics"]));
    expect(asked()).toEqual([{ trigger: "people", q: "ana" }]);
    expect(palette.querySelector("[part~=mention-item-desc]")?.textContent).toBe("Sales");
    type("Ask #");
    await vi.waitFor(() => expect(labels()).toEqual(["Quarterly plan"]));
    expect(asked()[1]).toEqual({ trigger: "threads", q: "" });
    expect(palette.getAttribute("aria-label")).toBe("Conversations");
  });

  it("names the thread that is open once something was sent in it, and none before", async () => {
    const { el, type, send } = await mount();
    type("#");
    await vi.waitFor(() => expect(asked()).toEqual([{ trigger: "threads", q: "" }]));
    type("Hello");
    await send();
    const first = el.threadId;
    type("#");
    await vi.waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1]).toEqual({ trigger: "threads", q: "", thread: first });

    el.newChat();
    await settle();
    type("#q");
    await vi.waitFor(() => expect(asked()).toHaveLength(3));
    expect(asked()[2]).toEqual({ trigger: "threads", q: "q" });
  });

  it("names the thread switched to, under every trigger", async () => {
    const { el, type, send } = await mount();
    type("Hello");
    await send();
    const first = el.threadId as string;
    await el.switchThread("a b&c");
    type("@ana");
    await vi.waitFor(() => expect(asked()).toHaveLength(1));
    expect(asked()[0]).toEqual({ trigger: "people", q: "ana", thread: "a b&c" });
    await el.switchThread(first);
    type("#");
    await vi.waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1]).toEqual({ trigger: "threads", q: "", thread: first });
  });

  it("names a new conversation too where the store cannot say that nothing was sent", async () => {
    // A host's own store is used as given, where the built-in one is rescoped on connect.
    const store = new MemoryStore();
    Object.defineProperty(store, "isUnsent", { value: undefined });
    const { el, type } = await mount(MENTIONS, store);
    el.newChat();
    await settle();
    type("#");
    await vi.waitFor(() => expect(asked()).toHaveLength(1));
    expect(asked()[0]).toEqual({ trigger: "threads", q: "", thread: el.threadId });
  });

  it("adds to the query a route already has", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      return mentionsAnswer(url.includes("trigger") ? "matches" : "triggers");
    });
    const { type } = await mount({ "data-mentions-url": "/m?team=1" });
    type("@a&b");
    await searched();
    expect(seen).toEqual(["/m?team=1", "/m?team=1&trigger=people&q=a%26b"]);
  });

  it("never lets an older answer replace a newer one", async () => {
    const { type, labels } = await mount();
    const answers: ((response: Response) => void)[] = [];
    const later = () => new Promise<Response>((resolve) => answers.push(resolve));
    server.next.push(later, later);
    type("@a");
    await searched();
    type("@ana");
    await searched();
    answers[1]?.(mentionsAnswer("matches"));
    await settle();
    answers[0]?.(mentionsAnswer("suggestions"));
    await settle();
    expect(labels()).toEqual(["Ana Silva", "Analytics"]);
  });

  it("keeps the last rows while the next answer is out, and Enter sends rather than picks", async () => {
    const { type, labels, send, palette } = await mount();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    server.next.push(() => new Promise(() => {}));
    type("@ana");
    // For as long as it takes, past the delay after which a first search is said to be out.
    await new Promise((resolve) => setTimeout(resolve, 550));
    expect(labels()).toHaveLength(3);
    expect(palette.querySelector("[aria-selected=true]")).toBeNull();
    await send();
    expect(server.runs[0]?.messages.at(-1)?.content).toBe("@ana");
    expect(palette.hidden).toBe(true);
  });

  it.each([
    ["is refused", () => mentionsAnswer("throttled")],
    ["does not arrive", () => Promise.reject(new TypeError("offline"))],
    ["is no list", () => Response.json({ matches: [] })],
  ])("says so in the menu when the answer %s, and Enter still sends", async (_how, answer) => {
    const { root, type, palette, send, labels } = await mount();
    server.next.push(answer);
    type("@ana");
    await vi.waitFor(() => expect(palette.hidden).toBe(false));
    const note = palette.querySelector("[part=mention-note]");
    expect(note?.textContent).toBe(DEFAULT_UI_STRINGS.mentionsFailed);
    expect(palette.hasAttribute("role")).toBe(false);
    await vi.waitFor(() =>
      expect(root.querySelector("[aria-live]")?.textContent).toBe(
        DEFAULT_UI_STRINGS.mentionsFailed,
      ),
    );
    // The next search works again.
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    server.next.push(answer);
    type("@ana");
    await searched();
    await send();
    expect(server.runs[0]?.messages.at(-1)?.content).toBe("@ana");
  });

  it("says that nothing was found, once for the same words, and a later search that it is out", async () => {
    const { root, type, palette, labels } = await mount();
    const region = root.querySelector("[aria-live]") as HTMLElement;
    const heard: string[] = [];
    new MutationObserver(() => {
      if (region.textContent !== "") {
        heard.push(region.textContent as string);
      }
    }).observe(region, { childList: true });
    server.next.push(
      () => Response.json([]),
      () => Response.json([]),
      () => new Promise(() => {}),
    );
    type("@x");
    await vi.waitFor(() => expect(palette.textContent).toBe(DEFAULT_UI_STRINGS.mentionsNone));
    type("@xy");
    await searched();
    expect([palette.textContent, asked().length]).toEqual([DEFAULT_UI_STRINGS.mentionsNone, 2]);
    expect(heard).toEqual([DEFAULT_UI_STRINGS.mentionsNone]);
    type("@a");
    await vi.waitFor(() => expect(palette.textContent).toBe(DEFAULT_UI_STRINGS.mentionsSearching));
    expect(heard[1]).toBe(DEFAULT_UI_STRINGS.mentionsSearching);
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
  });

  it("does not say it is out for an answer within the delay, or a mention that ended", async () => {
    const { type, palette, labels } = await mount();
    const shown: string[] = [];
    new MutationObserver(() => shown.push(palette.textContent as string)).observe(palette, {
      childList: true,
      subtree: true,
    });
    server.next.push(() => new Promise(() => {}));
    type("@an");
    await searched();
    type("@an ");
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(palette.hidden).toBe(true);
    type("#");
    await vi.waitFor(() => expect(labels()).toEqual(["Quarterly plan"]));
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(shown.filter((text) => text.includes(DEFAULT_UI_STRINGS.mentionsSearching))).toEqual([]);
  });

  it("leaves the rows of a later search alone once the delay of the first one is over", async () => {
    const { type, labels } = await mount();
    server.next.push(() => new Promise(() => {}));
    type("@a");
    await searched();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(labels()).toHaveLength(3);
  });

  it("goes out for no mention the page wrote into the composer", async () => {
    const { el, labels, type, palette } = await mount();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    el.draft = "Something else";
    expect(palette.hidden).toBe(true);
    el.draft = "@ana";
    await searched();
    expect(asked()).toHaveLength(1);
  });
});

describe("a row of the mentions menu", () => {
  it("leaves Shift+Enter and Shift+Tab to the composer", async () => {
    const { type, labels, press, input } = await mount();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    expect(press("Tab", { shiftKey: true })).toBe(false);
    press("Enter", { shiftKey: true });
    expect(input.value).toBe("@an");
    expect(server.runs).toEqual([]);
  });

  it("puts a label with a line break in as one line", async () => {
    const { type, labels, press, input, send } = await mount();
    server.next.push(() => Response.json([{ id: "1", kind: "person", label: " Ana\n  Silva " }]));
    type("@ana");
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    press("Tab");
    expect(input.value).toBe("@Ana Silva ");
    await send();
    expect(sent()).toEqual([
      [{ id: "1", kind: "person", label: " Ana\n  Silva ", text: "@Ana Silva" }],
    ]);
  });

  it("is a mention only while its text is there, as undo and redo take it out and put it in", async () => {
    const { input, type, press, labels, send } = await mount();
    // What a browser does for each: happy-dom has no undo.
    const step = (inputType: string, text: string) => {
      input.value = text;
      input.setSelectionRange(text.length, text.length);
      input.dispatchEvent(new InputEvent("input", { inputType, bubbles: true }));
    };
    type("Ask @ana");
    await vi.waitFor(() => expect(labels().length).toBeGreaterThan(0));
    press("Enter");
    step("historyUndo", "Ask @ana");
    press("Escape");
    await send();
    expect(sent()).toEqual([undefined]);

    type("Ask @ana");
    await vi.waitFor(() => expect(labels().length).toBeGreaterThan(0));
    press("Enter");
    step("historyUndo", "Ask @ana");
    step("historyRedo", "Ask @Ana Silva");
    await send();
    expect(sent()[1]).toEqual([expect.objectContaining({ text: "@Ana Silva" })]);
  });

  it("takes Escape for itself, and that mention opens nothing again until it is gone", async () => {
    const { type, labels, press, palette } = await mount();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    expect(press("Escape")).toBe(true);
    expect(palette.hidden).toBe(true);
    type("@ana");
    await searched();
    expect(asked()).toHaveLength(1);
    type("");
    type("@ana");
    await vi.waitFor(() => expect(labels()).toHaveLength(2));
  });

  it("gives Escape back once the mention it was searching for has ended", async () => {
    const { type, press } = await mount();
    type("@an");
    type("@an ");
    expect(press("Escape")).toBe(false);
  });

  it("closes on Shift+Escape too", async () => {
    const { type, labels, press, palette } = await mount();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    expect(press("Escape", { shiftKey: true })).toBe(true);
    expect(palette.hidden).toBe(true);
  });

  it.each([
    ["further on", "hi @an"],
    ["at another trigger", "#an"],
  ])("drops the rows at once for a mention %s", async (_where, text) => {
    const { type, labels, palette } = await mount();
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    type(text);
    expect(palette.hidden).toBe(true);
  });

  it("closes when the caret moves to another mention of the same text", async () => {
    const { input, type, labels, palette } = await mount();
    type("@an x @an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    input.setSelectionRange(3, 3);
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "Home" }));
    expect(palette.hidden).toBe(true);
  });

  it("opens nothing over a selection", async () => {
    const { input, type } = await mount();
    input.value = "@ana";
    input.setSelectionRange(1, 4);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await searched();
    expect(asked()).toEqual([]);
    type("@ana");
    await searched();
    expect(asked()).toHaveLength(1);
  });
});

describe("the mentions menu beside the others", () => {
  it("is never open with the / menu, whose skills may take the same text", async () => {
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url === "/agent/skills/"
        ? Promise.resolve(Response.json([{ name: "ask", title: "Ask @ana", prompt: "Go." }]))
        : server.fetch(url, init),
    );
    const { root, type, palette } = await mount({
      ...MENTIONS,
      "data-skills-url": "/agent/skills/",
      "data-slash-commands": "",
    });
    const skills = root.querySelector(".skill-palette:not(#mention-palette)") as HTMLElement;
    const open = () => [!skills.hidden, !palette.hidden];
    type("/ask @ana");
    await searched();
    expect(open()).toEqual([true, false]);
    type("Ask @ana");
    await vi.waitFor(() => expect(open()).toEqual([false, true]));
  });

  it("gives way to a / menu that lands over text already typed", async () => {
    const chunk = "../src/ui/composer/skills_menu_view.js";
    let land: () => void = () => {};
    const gate = new Promise<void>((resolve) => (land = resolve));
    vi.doMock(chunk, async () => {
      await gate;
      return vi.importActual(chunk);
    });
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
      url === "/agent/skills/"
        ? Promise.resolve(Response.json([{ name: "ask", title: "Ask @ana", prompt: "Go." }]))
        : server.fetch(url, init),
    );
    const { root, type, palette, labels } = await mount({
      ...MENTIONS,
      "data-skills-url": "/agent/skills/",
      "data-slash-commands": "",
    });
    const skills = root.querySelector(".skill-palette:not(#mention-palette)") as HTMLElement;
    type("/ask @ana");
    await vi.waitFor(() => expect(labels()).toHaveLength(2));
    land();
    await vi.waitFor(() => expect(skills.hidden).toBe(false));
    expect(palette.hidden).toBe(true);
    vi.doUnmock(chunk);
  });

  it("closes for a panel that takes the composer's place", async () => {
    const { el, type, labels, palette } = await mount({
      ...MENTIONS,
      "data-skill-editor-url": "/agent/skill-editor/",
    });
    type("@an");
    await vi.waitFor(() => expect(labels()).toHaveLength(3));
    el.openSkillEditor();
    expect(palette.hidden).toBe(true);
  });
});

describe("the mentions menu when the conversation changes", () => {
  const opened = async () => {
    const chat = await mount();
    chat.type("#");
    await vi.waitFor(() => expect(chat.labels()).toEqual(["Quarterly plan"]));
    return chat;
  };

  it.each<[string, (el: AgUiChat) => unknown]>([
    ["switchThread()", (el) => el.switchThread("other")],
    ["newChat()", (el) => el.newChat()],
    ["a delete of the one on screen", (el) => el.deleteThread(el.threadId as string)],
  ])("closes on %s", async (_name, change) => {
    const { el, palette } = await opened();
    await change(el);
    await settle();
    expect(palette.hidden).toBe(true);
  });

  it("stays open when another conversation is deleted", async () => {
    const { el, palette } = await opened();
    el.deleteThread("other");
    await settle();
    expect(palette.hidden).toBe(false);
  });

  it("does not open for a late answer to a search made in the one left", async () => {
    let answer: (response: Response) => void = () => {};
    server.next.push(() => new Promise<Response>((resolve) => (answer = resolve)));
    const { el, type, palette, labels } = await mount();
    type("#");
    await vi.waitFor(() => expect(asked()).toHaveLength(1));
    await el.switchThread("other");
    answer(mentionsAnswer("threads"));
    await settle();
    expect(palette.hidden).toBe(true);
    expect(labels()).toEqual([]);
  });
});

describe("Enter while an input method is composing", () => {
  it.each([
    ["by its flag", { isComposing: true }],
    ["by its code alone, as Safari does", { keyCode: 229 }],
  ])("sends nothing, told %s", async (_how, init) => {
    const { type, press } = await mount({});
    type("\u306b\u307b\u3093");
    expect(press("Enter", init)).toBe(false);
    await settle();
    expect(server.runs).toEqual([]);
    expect(press("Enter")).toBe(true);
    await settle();
    expect(server.runs).toHaveLength(1);
  });
});
