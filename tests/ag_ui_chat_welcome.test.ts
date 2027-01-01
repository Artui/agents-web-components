/** The start card of `data-welcome`: who is shown what, when it is decided, and what it asks for. */

import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, WELCOME_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { WelcomeDetail } from "../src/core/events/welcome_detail.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { RemoteConversationStore } from "../src/core/remote_conversation_store.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const {
  welcomePlace: PLACE,
  welcomeApproval: APPROVAL,
  welcomeStop: STOP,
  greetingNoName: HELLO,
} = DEFAULT_UI_STRINGS;

const THREADS = { "data-threads-url": "/threads/" };
const CAPABILITIES = { "data-capabilities-url": "/caps/" };
const row = (id: string, more: object = {}) => ({
  thread_id: id,
  title: id,
  updated_at: "2027-01-01T10:00:00+00:00",
  preview: "",
  parent: null,
  routine: null,
  ...more,
});
const listed = (...rows: object[]) => Response.json({ threads: rows });

/** The requests made, in order, and what answers each path. */
let asked: string[];
let answers: Record<string, () => Response | Promise<Response>>;
let told: WelcomeDetail[];

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  asked = [];
  told = [];
  answers = { "/threads/": () => listed() };
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return (answers[url] ?? (() => new Response("", { status: 404 })))();
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount(
  attributes: Record<string, string> = {},
  configure: (el: AgUiChat) => void = () => {},
): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const all = { endpoint: "/agent/", "data-start-open": "", "data-welcome": "card", ...attributes };
  for (const [name, value] of Object.entries(all)) {
    el.setAttribute(name, value);
  }
  el.addEventListener(WELCOME_EVENT, (event) => {
    told.push((event as CustomEvent<WelcomeDetail>).detail);
  });
  configure(el);
  document.body.append(el);
  return el;
}

const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const find = (el: AgUiChat, selector: string) => el.shadowRoot?.querySelector(selector) ?? null;
const texts = (el: AgUiChat, selector: string) =>
  [...(el.shadowRoot?.querySelectorAll(selector) ?? [])].map((each) => each.textContent);
const facts = (el: AgUiChat) => texts(el, ".welcome-fact");
const waits = (el: AgUiChat) => find(el, ".empty")?.hasAttribute("data-waiting");

/** An answer held back until `land` gives it. */
function held(path: string) {
  let land: (response: Response) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    land = resolve;
  });
  answers[path] = () => response;
  return (answer: Response) => land(answer);
}

describe("without data-welcome", () => {
  it("draws, asks and says what it did", async () => {
    const el = mount({ ...THREADS, "data-starters": '["Plan my week"]' }, (chat) =>
      chat.removeAttribute("data-welcome"),
    );
    await settle();

    expect(asked).toEqual([]);
    expect(find(el, ".welcome")).toBeNull();
    expect(waits(el)).toBe(false);
    expect(find(el, 'slot[name="empty"]')?.children.length).toBe(1);
    expect(el.welcomeShown).toBeNull();
    // Leaving a conversation nothing was sent in forgets it on the server, and reads nothing.
    const left = el.threadId;
    el.newChat();
    await settle();
    expect(asked).toEqual([`/threads/${left}/`]);
    expect(told).toEqual([]);
  });

  it.each(["message", "", "Card"])("draws nothing for %j, and says so", async (value) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount({ ...THREADS, "data-welcome": value });
    await settle();

    expect(find(el, ".welcome")).toBeNull();
    expect(waits(el)).toBe(false);
    expect(asked).toEqual([]);
    expect(warn.mock.calls.flat().join()).toContain(`data-welcome="${value}"`);
  });
});

describe("what the card says", () => {
  it("has hello, the sentence, the facts and, under it, the starters", async () => {
    const el = mount({
      ...THREADS,
      "user-name": " Ada ",
      "data-welcome-text": "I find orders.",
      "data-starters": '["Plan my week"]',
    });
    await settle();

    expect(texts(el, ".welcome-hello")).toEqual(["Hello, Ada"]);
    expect(texts(el, ".welcome-text")).toEqual(["I find orders."]);
    expect(facts(el)).toEqual([APPROVAL, STOP]);
    const offered = find(el, 'slot[name="empty"]')?.children ?? [];
    expect([...offered].map((each) => each.className)).toEqual(["welcome", "suggestions"]);
    expect(waits(el)).toBe(false);
  });

  it("tells of the page only where the chat names one", async () => {
    const el = mount({}, (chat) => {
      chat.getPlace = () => ({ label: "Orders" });
    });
    await settle();

    expect(facts(el)).toEqual([PLACE, APPROVAL, STOP]);
  });

  it.each(["approvalRenderer", "confirmationRenderer"] as const)(
    "says nothing of a card that asks where the host has its own %s",
    async (renderer) => {
      const el = mount({}, (chat) => {
        chat[renderer] = async () => true;
      });
      await settle();

      expect(facts(el)).toEqual([STOP]);
    },
  );

  it("promises nowhere that the agent asks before it changes anything", () => {
    for (const line of [PLACE, APPROVAL, STOP]) {
      expect(line).not.toMatch(/before|always|never|chang/i);
    }
  });

  it("takes the host's words, as text, and a list from the page for the facts", async () => {
    const el = mount({
      "data-welcome-text": "<b>Orders</b>",
      "data-welcome-facts": '["<i>One</i>", 2, " ", "Two", "Three", "Four"]',
    });
    await settle();

    expect(texts(el, ".welcome-text")).toEqual(["<b>Orders</b>"]);
    expect(facts(el)).toEqual(["<i>One</i>", "Two", "Three", "Four"]);
    expect(find(el, ".welcome b, .welcome i")).toBeNull();
  });

  it("draws no list for an empty one", async () => {
    const el = mount({ "data-welcome-facts": "[]" });
    await settle();

    expect(find(el, ".welcome-facts")).toBeNull();
    expect(find(el, ".welcome")?.hasAttribute("data-hello-only")).toBe(true);
  });

  it.each(["[broken", '"one"', "null"])("keeps its own facts for %s", async (value) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount({ "data-welcome-facts": value });
    await settle();

    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(texts(el, ".welcome-hello")).toEqual([HELLO]);
  });

  it("follows the host's attributes at once, and the hello the user's name", async () => {
    const el = mount({ "data-welcome-text": "One" });
    await settle();

    el.setAttribute("data-welcome-text", "Two");
    el.setAttribute("data-welcome-facts", '["Fact"]');
    el.userName = "Grace";
    await settle(0);

    expect(texts(el, ".welcome-text")).toEqual(["Two"]);
    expect(facts(el)).toEqual(["Fact"]);
    expect(texts(el, ".welcome-hello")).toEqual(["Hello, Grace"]);
    el.removeAttribute("data-welcome");
    await settle(0);
    expect(find(el, ".welcome")).toBeNull();
    expect(el.welcomeShown).toBeNull();
  });

  it("names its state in its part, and each thing it says", async () => {
    const el = mount({ "data-welcome-text": "One" });
    await settle();
    expect(find(el, ".welcome")?.getAttribute("part")).toBe("welcome welcome-newcomer");
    for (const part of ["welcome-hello", "welcome-text", "welcome-facts", "welcome-fact"]) {
      expect(find(el, `[part="${part}"]`)).not.toBeNull();
    }

    el.setAttribute("data-newcomer", "false");
    await settle(0);
    expect(find(el, ".welcome")?.getAttribute("part")).toBe("welcome");
  });
});

describe("the server's description", () => {
  const document_ = (identity: unknown) => Response.json({ surfaces: ["threads"], identity });

  it("is the sentence where the page wrote none", async () => {
    answers["/caps/"] = () => document_({ description: " Answers about orders. " });
    const el = mount({ ...THREADS, ...CAPABILITIES, "data-welcome-text": " " });
    await settle();

    expect(texts(el, ".welcome-text")).toEqual(["Answers about orders."]);
  });

  it("gives way to the page's own, which waits for no document", async () => {
    held("/caps/");
    const el = mount({ ...CAPABILITIES, "data-welcome-text": "Mine" });
    await settle();

    expect(texts(el, ".welcome-text")).toEqual(["Mine"]);
  });

  it.each([[undefined], [{}], [{ description: 7 }], [{ description: "" }]])(
    "leaves the sentence out for %j",
    async (identity) => {
      answers["/caps/"] = () => document_(identity);
      const el = mount({ ...THREADS, ...CAPABILITIES });
      await settle();

      expect(find(el, ".welcome")).not.toBeNull();
      expect(find(el, ".welcome-text")).toBeNull();
    },
  );
});

describe("who is new", () => {
  it("shows the short card to a person with another conversation", async () => {
    answers["/threads/"] = () => listed(row("t1"));
    const el = mount({ ...THREADS, "data-welcome-text": "One" });
    await settle();

    expect(texts(el, ".welcome-text")).toEqual(["One"]);
    expect(facts(el)).toEqual([]);
    expect(told).toEqual([{ form: "card", newcomer: false }]);
    expect(el.welcomeShown).toEqual({ form: "card", newcomer: false });
  });

  it("shows the full card when a routine or a child session made the others", async () => {
    answers["/threads/"] = () =>
      listed(
        row("t1", { routine: { id: "r", name: "Report" } }),
        row("t2", { parent: { thread_id: "t1", scope: null } }),
      );
    const el = mount(THREADS);
    await settle();

    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(el.welcomeShown).toEqual({ form: "card", newcomer: true });
  });

  it("shows the short card when the list fails", async () => {
    answers["/threads/"] = () => new Response("down", { status: 503 });
    const el = mount(THREADS);
    await settle();

    expect(find(el, ".welcome")).not.toBeNull();
    expect(facts(el)).toEqual([]);
  });

  it.each([
    ["true", [APPROVAL, STOP]],
    ["false", []],
  ])("takes the host's %s, and does not ask for the list", async (said, drawn) => {
    answers["/threads/"] = () => (said === "true" ? listed(row("t1")) : listed());
    const el = mount({ ...THREADS, "data-newcomer": said });
    await settle();

    expect(asked).toEqual([]);
    expect(facts(el)).toEqual(drawn);
  });

  it("goes by the list for any other value", async () => {
    const el = mount({ ...THREADS, "data-newcomer": "" });
    await settle();

    expect(asked).toEqual(["/threads/"]);
    expect(el.welcomeShown?.newcomer).toBe(true);
  });

  it("takes an answer the host gives while the list is out, or after it", async () => {
    const land = held("/threads/");
    const el = mount(THREADS);
    await settle();
    el.setAttribute("data-newcomer", "true");
    land(listed(row("t1")));
    await settle();
    expect(facts(el)).toEqual([APPROVAL, STOP]);

    el.setAttribute("data-newcomer", "false");
    await settle(0);
    expect(facts(el)).toEqual([]);
    el.removeAttribute("data-newcomer");
    await settle(0);
    expect(facts(el)).toEqual([]);
    expect(told.map(({ newcomer }) => newcomer)).toEqual([true, false]);
  });

  it("is asked again of a store the host gave meanwhile", async () => {
    const first = new MemoryStore();
    let land = (): void => {};
    first.listThreads = () =>
      new Promise((resolve) => {
        land = () => resolve([]);
      });
    const el = mount({}, (chat) => {
      chat.conversationStore = first;
    });
    await settle();
    const second = new MemoryStore();
    second.listThreads = async () => [{ threadId: "other", title: "", updatedAt: 1, preview: "" }];
    el.conversationStore = second;
    land();
    await settle();

    expect(el.welcomeShown?.newcomer).toBe(false);
  });
});

describe("when it is decided", () => {
  it("waits half a second at most, and what is drawn then stays", async () => {
    vi.useFakeTimers();
    const land = held("/threads/");
    const el = mount({ ...THREADS, "data-starters": '["Plan my week"]' });
    await vi.advanceTimersByTimeAsync(490);
    expect(waits(el)).toBe(true);
    expect(find(el, ".welcome")).toBeNull();
    expect(el.welcomeShown).toBeNull();

    await vi.advanceTimersByTimeAsync(10);
    expect(waits(el)).toBe(false);
    const drawn = find(el, ".empty")?.innerHTML;
    expect(facts(el)).toEqual([]);

    land(listed());
    await vi.advanceTimersByTimeAsync(1000);
    expect(find(el, ".empty")?.innerHTML).toBe(drawn);
    expect(told).toEqual([{ form: "card", newcomer: false }]);
  });

  it("asks nothing while the chat is collapsed, and then as it opens", async () => {
    const el = mount({ ...THREADS, placement: "floating" }, (chat) =>
      chat.removeAttribute("data-start-open"),
    );
    expect(el.collapsed).toBe(true);
    await settle();
    expect(asked).toEqual([]);
    expect(told).toEqual([]);

    el.setCollapsed(false);
    await settle();
    expect(asked).toEqual(["/threads/"]);
    expect(facts(el)).toEqual([APPROVAL, STOP]);

    el.setCollapsed(true);
    el.setCollapsed(false);
    await settle();
    expect(asked).toEqual(["/threads/"]);
    expect(told.length).toBe(1);
  });

  it("takes no notice of collapsed in a placement that has no collapsed state", async () => {
    const el = mount({ placement: "page", collapsed: "" });
    await settle();

    expect(find(el, ".welcome")).not.toBeNull();
  });

  it("asks nothing for a conversation that has messages", async () => {
    const store = new MemoryStore();
    store.saveMessages(store.threadId(), [{ id: "u1", role: "user", content: "earlier" }]);
    const list = vi.spyOn(store, "listThreads");
    const el = mount({}, (chat) => {
      chat.conversationStore = store;
    });
    await settle();

    expect(find(el, ".message")).not.toBeNull();
    expect(list).not.toHaveBeenCalled();
    expect(told).toEqual([]);
  });

  it("asks nothing before the chat is in the page, where the half second starts", async () => {
    const land = held("/threads/");
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("data-threads-url", "/threads/");
    el.setAttribute("data-start-open", "");
    el.setAttribute("data-welcome", "card");
    await settle(600);
    expect(asked).toEqual([]);

    document.body.append(el);
    await settle();
    land(listed());
    await settle();
    expect(el.welcomeShown?.newcomer).toBe(true);
  });

  describe("with a conversation that is slow to load", () => {
    /** A chat whose conversation is out until `land` gives its messages. */
    function slow() {
      const store: ClientConversationStore = new MemoryStore();
      let land = (_: readonly Message[]): void => {};
      store.loadMessages = () =>
        new Promise((resolve) => {
          land = (messages) => resolve([...messages]);
        });
      const list = vi.spyOn(store, "listThreads");
      const el = mount({}, (chat) => {
        chat.conversationStore = store;
      });
      return { el, store, list, land: (given: readonly Message[]) => land(given) };
    }

    it("asks once it has landed empty, and not before, though Stop was pressed", async () => {
      const { el, list, land } = slow();
      await el.stop();
      el.setAttribute("data-welcome-text", "I find orders.");
      await settle();
      expect(list).not.toHaveBeenCalled();

      land([]);
      await settle();
      expect(list).toHaveBeenCalled();
      expect(el.welcomeShown?.newcomer).toBe(true);
    });

    it("has the whole half second again where the chat was out of the page meanwhile", async () => {
      const { el, store, list, land } = slow();
      await settle();
      el.remove();
      land([]);
      await settle(600);
      expect(list).not.toHaveBeenCalled();

      store.loadMessages = async () => [];
      list.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve([]), 50)));
      document.body.append(el);
      await settle(100);
      expect(el.welcomeShown?.newcomer).toBe(true);
    });

    it("asks nothing where a message waits for it", async () => {
      const { el, list, land } = slow();
      await settle();
      void el.sendMessage("Which orders are late?");
      await settle();
      land([]);
      await settle();

      expect(find(el, ".message--user")).not.toBeNull();
      expect(list).not.toHaveBeenCalled();
      expect(told).toEqual([]);
    });

    it("draws nothing over a conversation that did not load", async () => {
      const { el, store, land } = slow();
      store.loadFailed = () => true;
      land([]);
      await settle();

      expect(el.hasAttribute("data-empty")).toBe(false);
      expect(told).toEqual([]);
    });
  });

  it("draws nothing of a wait that a message ended", async () => {
    const land = held("/threads/");
    const el = mount(THREADS);
    await settle();
    el.appendMessage("assistant", "from the page");
    land(listed());
    await settle();

    expect(find(el, ".welcome")).toBeNull();
    expect(told).toEqual([]);
  });

  it("is decided anew for a new chat, and leaves with a conversation that has messages", async () => {
    const store = new MemoryStore();
    const el = mount({}, (chat) => {
      chat.conversationStore = store;
    });
    await settle();
    expect(el.welcomeShown?.newcomer).toBe(true);
    const first = el.threadId as string;
    store.saveMessages(first, [{ id: "u1", role: "user", content: "hi" }]);

    el.newChat();
    await settle();
    expect(facts(el)).toEqual([]);
    expect(told.map(({ newcomer }) => newcomer)).toEqual([true, false]);

    await el.switchThread(first);
    await settle();
    expect(find(el, ".welcome")).toBeNull();
    expect(el.welcomeShown).toBeNull();

    el.deleteThread(first);
    await settle();
    expect(facts(el)).toEqual([APPROVAL, STOP]);
  });

  it("is decided again by reload(), for a host that has its headers late", async () => {
    answers["/threads/"] = () => new Response("", { status: 401 });
    const el = mount(THREADS);
    await settle();
    expect(el.welcomeShown?.newcomer).toBe(false);

    answers["/threads/"] = () => listed();
    await el.reload();
    await settle();
    expect(facts(el)).toEqual([APPROVAL, STOP]);
  });

  it("gives the full card to a chat removed during the wait and put back later", async () => {
    held("/threads/");
    const el = mount(THREADS);
    await settle(100);
    el.remove();
    await settle(600);
    answers["/threads/"] = async () => {
      await settle(30);
      return listed();
    };
    document.body.append(el);
    await settle(100);

    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(told).toEqual([{ form: "card", newcomer: true }]);
  });

  it("gives the next ask what was left of the wait, however long the chat was away", async () => {
    vi.useFakeTimers();
    held("/threads/");
    const el = mount(THREADS);
    await vi.advanceTimersByTimeAsync(300);
    el.remove();
    await vi.advanceTimersByTimeAsync(1000);
    document.body.append(el);
    await vi.advanceTimersByTimeAsync(199);
    expect(waits(el)).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(waits(el)).toBe(false);
  });

  it("takes no answer to what was asked before reload()", async () => {
    const first = held("/threads/");
    const el = mount(THREADS);
    await settle();
    const second = held("/threads/");
    await el.reload();
    await settle();
    first(listed());
    await settle();
    second(listed(row("t1")));
    await settle();

    expect(told).toEqual([{ form: "card", newcomer: false }]);
  });

  it("says nothing again where reload() finds the same", async () => {
    const el = mount(THREADS);
    await settle();
    await el.reload();
    await settle();

    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(told.length).toBe(1);
  });

  it("tells each empty conversation, though the answer is the same", async () => {
    const el = mount(THREADS);
    await settle();
    el.newChat();
    await settle();

    expect(told).toEqual([
      { form: "card", newcomer: true },
      { form: "card", newcomer: true },
    ]);
  });

  it("shows the empty state once data-welcome is taken away during the wait", async () => {
    held("/threads/");
    const el = mount(THREADS);
    await settle();
    expect(waits(el)).toBe(true);

    el.removeAttribute("data-welcome");
    await settle();
    expect(waits(el)).toBe(false);
  });

  it("tells again once data-welcome went and came back", async () => {
    const el = mount(THREADS);
    await settle();
    el.removeAttribute("data-welcome");
    await settle();
    el.setAttribute("data-welcome", "card");
    await settle();

    expect(told.length).toBe(2);
  });

  it("starts the card at its first line, wherever the panel was scrolled to", async () => {
    const land = held("/threads/");
    const el = mount(THREADS);
    await settle();
    const list = find(el, ".messages") as HTMLElement;
    list.scrollTop = 60;
    land(listed());
    await settle();

    expect(list.scrollTop).toBe(0);
  });

  it("keeps what the person was told while the conversation has messages", async () => {
    const el = mount(THREADS);
    await settle();
    el.appendMessage("assistant", "from the page");
    el.setAttribute("data-newcomer", "false");
    await settle();

    expect(el.welcomeShown?.newcomer).toBe(true);
    expect(told.length).toBe(1);

    el.newChat();
    await settle();
    expect(el.welcomeShown?.newcomer).toBe(false);
  });

  it("draws on opening what the host changed while the chat was collapsed", async () => {
    const el = mount({ ...THREADS, placement: "floating" });
    await settle();
    el.setCollapsed(true);
    el.setAttribute("data-newcomer", "false");
    el.setAttribute("data-welcome-text", "I find orders.");
    // The table is resolved as the chat connects, so a new one comes with a move.
    el.strings = { greetingNoName: "Good day" };
    document.body.append(el);
    await settle();

    expect(texts(el, ".welcome-hello")).toEqual([HELLO]);
    expect(el.welcomeShown?.newcomer).toBe(true);
    expect(told.length).toBe(1);

    el.setCollapsed(false);
    await settle();
    expect(texts(el, ".welcome-hello")).toEqual(["Good day"]);
    expect(texts(el, ".welcome-text")).toEqual(["I find orders."]);
    expect(facts(el)).toEqual([]);
    expect(told.map((each) => each.newcomer)).toEqual([true, false]);
  });

  it("keeps what it showed when the element is moved", async () => {
    const el = mount(THREADS);
    await settle();
    answers["/threads/"] = () => listed(row("t1"));
    const box = document.createElement("div");
    document.body.append(box);
    box.append(el);
    await settle();

    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(asked).toEqual(["/threads/"]);
    expect(told.length).toBe(1);
  });
});

describe("when user-key changes under a store of the host's", () => {
  /** A chat whose thread id stays through the change, since the store is not scoped to a person. */
  const own = (attributes: Record<string, string> = {}) =>
    mount(attributes, (chat) => {
      chat.conversationStore = new RemoteConversationStore("/threads/");
    });

  it("goes by the next person's own list", async () => {
    const el = own({ "user-key": "ada" });
    await settle();
    const thread = el.threadId;

    answers["/threads/"] = () => listed(row("t1"));
    el.userKey = "grace";
    await settle();

    expect(el.threadId).toBe(thread);
    expect(el.welcomeShown?.newcomer).toBe(false);
    expect(facts(el)).toEqual([]);
    expect(told.map((each) => each.newcomer)).toEqual([true, false]);
  });

  it("tells the next person too, though both are new", async () => {
    const el = own({ "user-key": "ada" });
    await settle();
    el.userKey = "grace";
    await settle();

    expect(told.map((each) => each.newcomer)).toEqual([true, true]);
  });

  it("says nothing again for a key that arrives late", async () => {
    const el = own();
    await settle();
    el.userKey = "ada";
    await settle();

    expect(told.length).toBe(1);
  });
});

describe("with the capabilities document unread", () => {
  const document_ = () => Response.json({ contractVersion: 1, surfaces: ["threads"] });

  it("does not take this tab's own list for an answer", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    held("/caps/");
    const el = mount({ ...THREADS, ...CAPABILITIES });
    await vi.advanceTimersByTimeAsync(499);
    expect(waits(el)).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(el.welcomeShown?.newcomer).toBe(false);
  });

  it("nor after a document that could not be read", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    answers["/caps/"] = () => new Response("down", { status: 503 });
    const el = mount({ ...THREADS, ...CAPABILITIES });
    await settle();

    expect(el.welcomeShown?.newcomer).toBe(false);
    expect(asked).toEqual(["/caps/"]);
  });

  it("goes by the server's list once the document names it, in the time that is left", async () => {
    vi.useFakeTimers();
    const document = held("/caps/");
    const el = mount({ ...THREADS, ...CAPABILITIES });
    await vi.advanceTimersByTimeAsync(300);
    const list = held("/threads/");
    document(document_());
    await vi.advanceTimersByTimeAsync(100);
    expect(asked).toEqual(["/caps/", "/threads/"]);
    expect(waits(el)).toBe(true);
    list(listed());
    await vi.advanceTimersByTimeAsync(0);
    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(told.length).toBe(1);
  });

  it("does not start the half second over", async () => {
    vi.useFakeTimers();
    const document = held("/caps/");
    const el = mount({ ...THREADS, ...CAPABILITIES });
    await vi.advanceTimersByTimeAsync(300);
    held("/threads/");
    document(document_());
    await vi.advanceTimersByTimeAsync(199);
    expect(waits(el)).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(el.welcomeShown?.newcomer).toBe(false);
  });
});

describe("what the host slots in", () => {
  const child = (slot: string) => {
    const el = document.createElement("p");
    el.slot = slot;
    el.textContent = "Ours";
    return el;
  };

  it("replaces the words with slot=welcome, and keeps the rest", async () => {
    const el = mount({ "data-welcome-facts": "[]" }, (chat) => chat.append(child("welcome")));
    await settle();

    expect(find(el, ".welcome")?.hasAttribute("data-filled")).toBe(true);
    expect(find(el, '.welcome > slot[name="welcome"]')).not.toBeNull();
    expect(told).toEqual([{ form: "card", newcomer: true }]);
  });

  it("draws, asks and says nothing where the host fills slot=empty", async () => {
    const el = mount(THREADS, (chat) => chat.append(child("empty")));
    await settle();

    expect(find(el, ".welcome")).toBeNull();
    expect(waits(el)).toBe(false);
    expect(asked).toEqual([]);
    expect(told).toEqual([]);
  });
});
