/** The ready-made message of `data-welcome`: where it stands, when it is drawn, and what a run is told. */

import type { Context, Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, WELCOME_CONTEXT, WELCOME_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { WelcomeDetail } from "../src/core/events/welcome_detail.js";
import { MemoryStore } from "../src/core/memory_store.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { FakeAgUiServer } from "./helpers/fake_ag_ui_server.js";

const { welcomeApproval: APPROVAL, welcomeStop: STOP, greetingNoName: HELLO } = DEFAULT_UI_STRINGS;

interface Body {
  readonly threadId: string;
  readonly runId: string;
  readonly context: readonly Context[];
  readonly messages: readonly Message[];
}

interface Request {
  readonly method: string;
  readonly path: string;
}

/** The requests made, the runs among them, the rows and messages the server keeps. */
let asked: Request[];
let runs: Body[];
let rows: object[];
let saved: Record<string, readonly object[]>;
let list: () => Response | Promise<Response>;
let told: WelcomeDetail[];

const row = (id: string, more: object = {}) => ({
  thread_id: id,
  title: id,
  updated_at: "2027-01-01T10:00:00+00:00",
  preview: "",
  parent: null,
  routine: null,
  ...more,
});
const TURNS = [
  { id: "u1", role: "user", content: "Which orders are late?" },
  { id: "a1", role: "assistant", content: "Two of them." },
];

function answer({ threadId, runId }: Body): Response {
  const events = [
    { type: "RUN_STARTED", threadId, runId },
    { type: "TEXT_MESSAGE_START", messageId: `a-${runId}`, role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: `a-${runId}`, delta: "Done." },
    { type: "TEXT_MESSAGE_END", messageId: `a-${runId}` },
    { type: "RUN_FINISHED", threadId, runId },
  ];
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  asked = [];
  runs = [];
  rows = [];
  saved = {};
  told = [];
  list = () => Response.json({ threads: rows });
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    const path = String(url);
    asked.push({ method: init?.method ?? "GET", path });
    if (path === "/agent/") {
      const body = JSON.parse(String(init?.body)) as Body;
      runs.push(body);
      return answer(body);
    }
    if (path === "/threads/") {
      return list();
    }
    const messages = saved[path.split("/")[2] as string];
    return messages === undefined ? new Response("", { status: 404 }) : Response.json({ messages });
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
  const all = {
    endpoint: "/agent/",
    "data-start-open": "",
    "data-welcome": "message",
    "data-welcome-text": "I find orders.",
    ...attributes,
  };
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

const REMOTE = { "data-threads-url": "/threads/" };
const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const list_ = (el: AgUiChat) => el.shadowRoot?.querySelector(".messages") as HTMLElement;
const all = (el: AgUiChat, selector: string) => [
  ...(el.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? []),
];
const texts = (el: AgUiChat, selector: string) => all(el, selector).map((each) => each.textContent);
const facts = (el: AgUiChat) => texts(el, ".welcome-fact");
const drawn = (el: AgUiChat) => all(el, ".welcome-message").length;
const spoken = (run: Body | undefined) =>
  run?.context.filter(({ description }) => description === WELCOME_CONTEXT) ?? [];
const store = (id: string, ...messages: object[]) => {
  saved[id] = messages;
};

/** Hold every answer to the list until what this returns gives them all `threads`. */
function holdList(): (...threads: object[]) => void {
  const held: ((response: Response) => void)[] = [];
  list = () => new Promise((resolve) => held.push(resolve));
  return (...threads) => {
    list = () => Response.json({ threads });
    for (const resolve of held) {
      resolve(list() as Response);
    }
  };
}

/** A chat whose own store holds a conversation with messages, which it opens with. */
function saying(messages: readonly Message[] = TURNS as readonly Message[]) {
  const kept = new MemoryStore();
  kept.saveMessages(kept.threadId(), messages);
  return kept;
}

describe("the ready-made message", () => {
  it("is the first row, marked, with nothing to press but How this works, over the starters", async () => {
    const el = mount({ "user-name": "Ada", "data-starters": '["Plan my week"]' });
    await settle();

    const first = list_(el).firstElementChild as HTMLElement;
    expect(first.querySelector(".welcome-message")).not.toBeNull();
    expect(
      [...first.querySelectorAll(".welcome-message > *")].map((each) => each.className),
    ).toEqual(["welcome-mark", "", "welcome-how"]);
    expect(texts(el, ".welcome-mark")).toEqual(["Ready-made"]);
    expect(texts(el, ".welcome-hello")).toEqual(["Hello, Ada"]);
    expect(texts(el, ".welcome-text")).toEqual(["I find orders."]);
    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(first.querySelector("button:not(.welcome-how), .message-actions")).toBeNull();
    expect(all(el, ".suggestion-chip").length).toBe(1);
    expect(el.hasAttribute("data-empty")).toBe(true);
    expect(all(el, ".welcome").length).toBe(0);
    expect(told).toEqual([{ form: "message", newcomer: true }]);
    expect(el.welcomeShown).toEqual({ form: "message", newcomer: true });
  });

  it("names itself in its parts, and the person's state beside them", async () => {
    const el = mount();
    await settle();
    const part = () => all(el, ".welcome-message")[0]?.getAttribute("part");
    expect(part()).toBe("message message-assistant welcome-message welcome-newcomer");
    expect(all(el, '[part="welcome-mark"]').length).toBe(1);

    el.setAttribute("data-newcomer", "false");
    await settle();
    expect(part()).toBe("message message-assistant welcome-message");
    expect(facts(el)).toEqual([]);
  });

  it("has the host's avatar beside it, as an answer does", async () => {
    const el = mount({}, (chat) => {
      chat.innerHTML = '<i slot="assistant-avatar">o</i>';
    });
    await settle();

    expect(list_(el).querySelector(".message-avatar + .welcome-message")).not.toBeNull();
  });

  it("stays above the conversation, and the starters go with its first message", async () => {
    const el = mount({ "data-starters": '["Plan my week"]' });
    await settle();
    await el.sendMessage("Yes, the second one");
    await settle();

    const order = all(el, ".message").map((each) => each.className.split(" ").at(-1));
    expect(order).toEqual(["welcome-message", "message--user", "message--assistant"]);
    expect(el.hasAttribute("data-empty")).toBe(false);
    expect(drawn(el)).toBe(1);
    expect(told.length).toBe(1);
    expect(el.welcomeShown).toEqual({ form: "message", newcomer: true });
  });

  it("is kept through Retry, which draws the conversation again", async () => {
    const el = mount();
    await settle();
    await el.sendMessage("Hi");
    await settle();
    await el.retryLastTurn();
    await settle();

    expect(list_(el).firstElementChild?.querySelector(".welcome-message")).not.toBeNull();
    expect(drawn(el)).toBe(1);
    expect(runs.map((run) => spoken(run).length)).toEqual([1, 1]);
  });

  it("leaves slot=empty to the starters", async () => {
    const el = mount({}, (chat) => {
      chat.innerHTML = '<p slot="empty">Ours</p>';
    });
    await settle();

    expect(drawn(el)).toBe(1);
  });

  it("goes with the attribute, and gives way to the card", async () => {
    const el = mount();
    await settle();
    el.setAttribute("data-welcome", "card");
    await settle();
    expect(drawn(el)).toBe(0);
    expect(all(el, ".welcome").length).toBe(1);
    expect(list_(el).children.length).toBe(1);

    el.setAttribute("data-welcome", "message");
    await settle();
    expect(drawn(el)).toBe(1);
    expect(all(el, ".welcome").length).toBe(0);
    expect(told.map(({ form }) => form)).toEqual(["message", "card", "message"]);

    el.removeAttribute("data-welcome");
    await settle();
    expect(list_(el).children.length).toBe(1);
    expect(el.welcomeShown).toBeNull();
  });
});

describe("a conversation that was saved", () => {
  it("has it above its messages, and no second telling, in a tab that opens it", async () => {
    store("t1", ...TURNS);
    rows = [row("t1")];
    const el = mount(REMOTE);
    await settle();
    expect(facts(el)).toEqual([]);
    await el.switchThread("t1");
    await settle();

    expect(all(el, ".message").map((each) => each.textContent?.trim())).toEqual([
      `Ready-made${HELLO}I find orders.${APPROVAL}${STOP}How this works`,
      "Which orders are late?",
      "Two of them.",
    ]);
    expect(el.welcomeShown).toEqual({ form: "message", newcomer: true });
    // Said once, for the empty conversation that the tab began with.
    expect(told).toEqual([{ form: "message", newcomer: false }]);

    await el.sendMessage("Yes, the second one");
    await settle();
    expect(spoken(runs[0]).length).toBe(1);
    expect(runs[0]?.messages.map(({ content }) => content)).toEqual([
      "Which orders are late?",
      "Two of them.",
      "Yes, the second one",
    ]);
  });

  it("has it after a reload, as the full one where it is the only conversation", async () => {
    const el = mount({ id: "kept" });
    await settle();
    await el.sendMessage("Hi");
    await settle();
    el.remove();
    told = [];
    const again = mount({ id: "kept" });
    await settle();

    expect(all(again, ".message").length).toBe(3);
    expect(list_(again).firstElementChild?.querySelector(".welcome-message")).not.toBeNull();
    expect(facts(again)).toEqual([APPROVAL, STOP]);
    expect(told).toEqual([]);
    expect(again.welcomeShown?.newcomer).toBe(true);
  });

  it("asks for the list while its messages load, so that both come together", async () => {
    const kept = saying();
    let land = (): void => {};
    kept.loadMessages = () =>
      new Promise((resolve) => {
        land = () => resolve(TURNS as readonly Message[]);
      });
    const listed = vi.spyOn(kept, "listThreads");
    const el = mount({}, (chat) => {
      chat.conversationStore = kept;
    });
    await settle();
    expect(listed).toHaveBeenCalledTimes(1);
    expect(drawn(el)).toBe(0);

    land();
    await settle();
    expect(listed).toHaveBeenCalledTimes(1);
    expect(all(el, ".message")[0]?.className).toContain("welcome-message");
    expect(told).toEqual([]);
  });

  it.each([
    ["a routine", { routine: { id: "r", name: "Report" } }],
    ["another conversation", { parent: { thread_id: "t0", scope: null } }],
  ])("has none where %s started it, whatever the page says of the person", async (_, more) => {
    store("t1", ...TURNS);
    store("t2", ...TURNS);
    rows = [row("t1", more), row("t2")];
    const el = mount({ ...REMOTE, "data-newcomer": "true" });
    await settle();
    await el.switchThread("t1");
    await settle();

    expect(drawn(el)).toBe(0);
    expect(el.welcomeShown).toBeNull();
    await el.sendMessage("Go on");
    await settle();
    expect(runs.length).toBe(1);
    expect(spoken(runs[0])).toEqual([]);

    await el.switchThread("t2");
    await settle();
    expect(drawn(el)).toBe(1);
  });

  it("has the short one where the list fails or is late", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    store("t1", ...TURNS);
    list = () => new Response("down", { status: 503 });
    const el = mount(REMOTE);
    await settle();
    await el.switchThread("t1");
    await settle();

    expect(drawn(el)).toBe(1);
    expect(facts(el)).toEqual([]);
  });

  it("has the short one where the host's store cannot list", async () => {
    const kept = saying();
    kept.listThreads = () => Promise.reject(new Error("down"));
    const el = mount({}, (chat) => {
      chat.conversationStore = kept;
    });
    await settle();

    expect(drawn(el)).toBe(1);
    expect(facts(el)).toEqual([]);
  });

  it("has none over a conversation that did not load", async () => {
    const kept: ClientConversationStore = saying();
    kept.loadFailed = () => true;
    const el = mount({}, (chat) => {
      chat.conversationStore = kept;
    });
    await settle();

    expect(drawn(el)).toBe(0);
    expect(told).toEqual([]);
  });

  it("keeps it on view while reload() decides again", async () => {
    rows = [];
    const el = mount(REMOTE);
    await settle();
    await el.sendMessage("Hi");
    await settle();
    store(el.threadId as string, ...TURNS);
    const land = holdList();
    void el.reload();
    await settle();
    expect(drawn(el)).toBe(1);
    expect(facts(el)).toEqual([APPROVAL, STOP]);

    land(row("t9"));
    await settle();
    expect(all(el, ".message--user").length).toBe(1);
    expect(drawn(el)).toBe(1);
    expect(facts(el)).toEqual([]);
  });

  it("is taken from a person who left the chat to another", async () => {
    const el = mount({ "user-key": "ada", "user-name": "Ada" });
    await settle();
    await el.sendMessage("Hi");
    await settle();
    el.userName = "Grace";
    el.userKey = "grace";
    await settle();

    expect(texts(el, ".welcome-hello")).toEqual(["Hello, Grace"]);
    expect(told.length).toBe(2);
  });
});

describe("what is kept of it", () => {
  it("is nothing: no conversation is written or listed before the person writes", async () => {
    const el = mount(REMOTE);
    await settle(50);

    expect(asked.every(({ method }) => method === "GET")).toBe(true);
    expect(await el.conversationStore.listThreads()).toEqual([]);
    expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain("I find orders");
  });

  it("is nothing after a message either, and no routine is made of it", async () => {
    const kept = new MemoryStore();
    const el = mount({}, (chat) => {
      chat.conversationStore = kept;
    });
    await settle();
    expect(el.routineSeed()).toBeNull();
    await el.sendMessage("Hi");
    await settle();

    const messages = await kept.loadMessages(el.threadId as string);
    expect(messages?.map(({ content }) => content)).toEqual(["Hi", "Done."]);
    expect(el.routineSeed()?.prompt).toBe("Hi");
  });
});

describe("what a run is told", () => {
  it("is the text, as context and never as a message, on every turn", async () => {
    const el = mount({ "user-name": "Ada" });
    await settle();
    await el.sendMessage("Yes, the second one");
    await settle();
    await el.sendMessage("And the first");
    await settle();

    const entry = {
      description: WELCOME_CONTEXT,
      value: `${HELLO}\nI find orders.\n- ${APPROVAL}\n- ${STOP}`,
    };
    expect(runs.map(spoken)).toEqual([[entry], [entry]]);
    expect(runs[0]?.messages.map(({ content }) => content)).toEqual(["Yes, the second one"]);
    // The name is drawn and, as user-name promises, not sent.
    expect(JSON.stringify(runs)).not.toContain("Ada");
  });

  it("is there for the first turn of a fork, which goes on with the message", async () => {
    const server = new FakeAgUiServer();
    const bodies: Body[] = [];
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        bodies.push(JSON.parse(String(init.body)) as Body);
      }
      return server.fetch(url, init);
    });
    const el = mount({ "data-runs-url": "/agent/runs/", "data-welcome-text": "" });
    await settle(40);
    await el.sendMessage("one");
    await settle(40);
    const forked = el.threadId;
    el.openCheckpoints();
    await settle(40);
    const input = all(el, ".input")[0] as HTMLTextAreaElement;
    input.value = "instead";
    // A list that is slow from here on.
    el.conversationStore.listThreads = () => new Promise(() => {});
    all(el, ".checkpoint-fork")[0]?.click();
    await settle(40);

    expect(el.threadId).not.toBe(forked);
    expect(facts(el)).toEqual([APPROVAL, STOP]);
    expect(bodies.map((body) => spoken(body)[0]?.value)).toEqual([
      `${HELLO}\n- ${APPROVAL}\n- ${STOP}`,
      `${HELLO}\n- ${APPROVAL}\n- ${STOP}`,
    ]);
    expect(told.length).toBe(1);
  });

  it("names itself in no more than the server keeps of a description", () => {
    expect(WELCOME_CONTEXT.length).toBeLessThanOrEqual(120);
  });

  it("is the host's hello where that names nobody", async () => {
    const el = mount({
      "user-name": "Ada",
      "data-newcomer": "false",
      "data-strings": '{"greeting": "Welcome to the order desk"}',
    });
    await settle();
    await el.sendMessage("Hi");
    await settle();

    expect(spoken(runs[0])[0]?.value).toBe("Welcome to the order desk\nI find orders.");
  });

  it.each([
    ["in the same task as the send", false],
    ["while the chat is collapsed", true],
  ])("has no name in it where user-name changes %s", async (_case, collapsed) => {
    const el = mount({ placement: "floating", "user-name": "Ada", "data-newcomer": "false" });
    await settle();
    if (collapsed) {
      el.setCollapsed(true);
    }
    el.setAttribute("user-name", "Grace");
    if (collapsed) {
      await settle();
    }
    const sent = el.sendMessage("Hi");
    // What is on view has not been drawn again.
    expect(texts(el, ".welcome-hello")).toEqual(["Hello, Ada"]);
    await sent;
    await settle();

    expect(spoken(runs[0])[0]?.value).toBe(`${HELLO}\nI find orders.`);
    expect(JSON.stringify(runs)).not.toContain("Ada");
  });

  it("is what the person sees in slot=welcome, as it is by then", async () => {
    const el = mount({}, (chat) => {
      chat.innerHTML =
        '<p slot="welcome">I am the <b>order desk</b>.</p><p slot="welcome" style="display: none">Hidden</p>';
    });
    await settle();
    await el.sendMessage("Hi");
    await settle();
    expect(spoken(runs[0])[0]?.value).toBe("I am the order desk.");

    (el.firstElementChild as HTMLElement).textContent = "Closed today.";
    await el.sendMessage("Hi");
    await settle();
    expect(spoken(runs[1])[0]?.value).toBe("Closed today.");

    (el.firstElementChild as HTMLElement).textContent = " ";
    await el.sendMessage("Hi");
    await settle();
    expect(spoken(runs[2])).toEqual([]);
  });

  it("is today's words, once they are on view", async () => {
    const el = mount({ "data-newcomer": "false" });
    await settle();
    await el.sendMessage("Hi");
    await settle();
    el.setAttribute("data-welcome-text", "I find parcels.");
    await settle();
    expect(texts(el, ".welcome-text")).toEqual(["I find parcels."]);
    await el.sendMessage("Hi");
    await settle();

    expect(runs.map((run) => spoken(run)[0]?.value)).toEqual([
      `${HELLO}\nI find orders.`,
      `${HELLO}\nI find parcels.`,
    ]);
  });

  it("is what was last on view while the chat is collapsed", async () => {
    const el = mount({ placement: "floating", "data-newcomer": "false" });
    await settle();
    el.setCollapsed(true);
    el.setAttribute("data-welcome-text", "I find parcels.");
    await settle();
    await el.sendMessage("Hi");
    await settle();
    expect(spoken(runs[0])[0]?.value).toBe(`${HELLO}\nI find orders.`);

    el.setCollapsed(false);
    await settle();
    expect(texts(el, ".welcome-text")).toEqual(["I find parcels."]);
  });

  it("is nothing of a message that was never on view, nor of the card", async () => {
    const closed = mount({ placement: "floating" }, (chat) =>
      chat.removeAttribute("data-start-open"),
    );
    await settle();
    await closed.sendMessage("Hi");
    await settle();
    expect(spoken(runs[0])).toEqual([]);
    closed.remove();

    const card = mount({ "data-welcome": "card" });
    await settle();
    await card.sendMessage("Hi");
    await settle();
    expect(spoken(runs[1])).toEqual([]);
  });

  it("is what the host makes of it, or nothing", async () => {
    const el = mount({ "data-newcomer": "false" });
    await settle();
    el.getWelcomeContext = ({ value }) => ({ description: "Our greeting", value });
    await el.sendMessage("Hi");
    await settle();
    el.getWelcomeContext = () => null;
    await el.sendMessage("Hi");
    await settle();

    expect(runs[0]?.context).toEqual([
      { description: "Our greeting", value: `${HELLO}\nI find orders.` },
    ]);
    expect(runs[1]?.context).toEqual([]);
  });

  it("is nothing where the host's callback returns nothing at all, and the message goes", async () => {
    const el = mount({ "data-newcomer": "false" });
    await settle();
    // A page in plain JavaScript can forget to return.
    el.getWelcomeContext = () => undefined as unknown as null;
    await el.sendMessage("Hi");
    await settle();

    expect(runs).toHaveLength(1);
    expect(runs[0]?.context).toEqual([]);
  });

  it("starts with the next run where a message is sent while the list is out", async () => {
    const land = holdList();
    const el = mount(REMOTE);
    await settle();
    await el.sendMessage("Hi");
    land();
    await settle();
    expect(list_(el).firstElementChild?.querySelector(".welcome-message")).not.toBeNull();
    expect(told).toEqual([{ form: "message", newcomer: true }]);
    await el.sendMessage("Hi again");
    await settle();

    expect(runs.map((run) => spoken(run).length)).toEqual([0, 1]);
  });
});

describe("what is dropped and what is asked again", () => {
  /** A chat's own store whose conversation, saved, loads only when `land` is called. */
  function held() {
    const kept = saying();
    const loads: (() => void)[] = [];
    kept.loadMessages = () =>
      new Promise((resolve) => loads.push(() => resolve(TURNS as readonly Message[])));
    const listed = vi.spyOn(kept, "listThreads");
    const land = (): void => {
      for (const load of loads.splice(0)) {
        load();
      }
    };
    return { kept, listed, land };
  }

  const using = (kept: ClientConversationStore) => (chat: AgUiChat) => {
    chat.conversationStore = kept;
  };

  it("takes one person's message off at once, before the next one's is decided", async () => {
    // A page's own store keeps the conversation it is on, whoever `user-key` names.
    const kept = saying();
    const el = mount({ "user-key": "ada", "user-name": "Ada" }, using(kept));
    await settle();
    expect(texts(el, ".welcome-hello")).toEqual(["Hello, Ada"]);
    kept.listThreads = () => new Promise(() => {});
    el.userName = "Grace";
    el.userKey = "grace";
    await settle();

    expect(drawn(el)).toBe(0);
    expect(told).toEqual([]);
    await settle(700);
    expect(texts(el, ".welcome-hello")).toEqual(["Hello, Grace"]);
  });

  it("asks for no list ahead of a collapsed chat whose conversation loads", async () => {
    const { kept, listed } = held();
    const el = mount({ placement: "floating" }, (chat) => {
      chat.removeAttribute("data-start-open");
      chat.conversationStore = kept;
    });
    await settle();
    expect(el.collapsed).toBe(true);
    expect(listed).not.toHaveBeenCalled();
  });

  it("asks for the list again beside another conversation that loads", async () => {
    const { kept, listed } = held();
    kept.saveMessages("t2", TURNS as readonly Message[]);
    const el = mount({}, using(kept));
    await settle();
    expect(listed).toHaveBeenCalledTimes(1);

    void el.switchThread("t2");
    await settle();
    expect(listed).toHaveBeenCalledTimes(2);
  });

  it("asks for the list again where the chat is put back in the page while it loads", async () => {
    const { kept, listed } = held();
    const el = mount({}, using(kept));
    await settle();
    el.remove();
    await settle();
    document.body.append(el);
    await settle();
    expect(listed).toHaveBeenCalledTimes(2);
  });

  it("does not take what the list said of one conversation for another", async () => {
    const { kept } = held();
    const routine = kept.threadId();
    const list = kept.listThreads.bind(kept);
    kept.listThreads = async () =>
      (await list()).map((thread) =>
        thread.threadId === routine ? { ...thread, routine: { id: "r", name: "Report" } } : thread,
      );
    const el = mount({}, using(kept));
    await settle();
    el.newChat();
    await settle();

    expect(el.threadId).not.toBe(routine);
    expect(drawn(el)).toBe(1);
  });

  it("does not take what was asked before the chat left the page for what it says now", async () => {
    const { kept, land } = held();
    let asks = 0;
    kept.listThreads = () => {
      asks += 1;
      // The first answer never comes; there is nothing in the list by the next.
      return asks === 1 ? new Promise(() => {}) : Promise.resolve([]);
    };
    const el = mount({ placement: "floating" }, using(kept));
    await settle();
    el.remove();
    await settle();
    el.setCollapsed(true);
    document.body.append(el);
    await settle();
    land();
    await settle();
    el.setCollapsed(false);
    await settle(700);

    expect(facts(el)).toEqual([APPROVAL, STOP]);
  });

  it("draws the message named while the card is still being decided, over a conversation begun", async () => {
    const land = holdList();
    const el = mount({ ...REMOTE, "data-welcome": "card" });
    await settle();
    await el.sendMessage("Hi");
    el.setAttribute("data-welcome", "message");
    await settle();
    land();
    await settle(700);

    expect(drawn(el)).toBe(1);
  });

  it("does not keep the starters of an empty conversation it did not start out of sight", async () => {
    store("t1");
    rows = [row("t1", { routine: { id: "r", name: "Report" } })];
    const el = mount({ ...REMOTE, "data-starters": '["Plan my week"]' });
    await settle();
    await el.switchThread("t1");
    await settle();

    expect(drawn(el)).toBe(0);
    const empty = el.shadowRoot?.querySelector(".empty");
    expect(empty).not.toBeNull();
    expect(empty?.hasAttribute("data-waiting")).toBe(false);
  });
});

describe("what listens for the chat leaving the page", () => {
  it("does not grow with the conversations opened in it", async () => {
    let live = 0;
    const { addEventListener, removeEventListener } = AbortSignal.prototype;
    vi.spyOn(AbortSignal.prototype, "addEventListener").mockImplementation(function (
      this: AbortSignal,
      ...args: Parameters<typeof addEventListener>
    ) {
      live += 1;
      addEventListener.apply(this, args);
    });
    vi.spyOn(AbortSignal.prototype, "removeEventListener").mockImplementation(function (
      this: AbortSignal,
      ...args: Parameters<typeof removeEventListener>
    ) {
      live -= 1;
      removeEventListener.apply(this, args);
    });
    const el = mount({ "data-welcome": "card" });
    await settle();
    el.newChat();
    await settle();
    const before = live;
    for (let each = 0; each < 5; each += 1) {
      el.newChat();
      await settle();
    }

    expect(live - before).toBe(0);
  });
});
