import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, NAMED_AGENT_ASK_EVENT, OPEN_EDITOR_EVENT } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { NamedAgentAskDetail } from "../src/core/events/named_agent_ask_detail.js";
import {
  json,
  NAMED_AGENTS_URL,
  NamedAgentsScreen,
  NamedAgentsServer,
  settle,
  TRIAGE,
  WEEKLY,
  WORK_URL,
} from "./helpers/named_agents_server.js";
import { settleChunks } from "./helpers/settle_chunks.js";

const DOCUMENT = "/agent/capabilities/";
const ROW = ".header-menu > .header-btn--named-agents";

let server: NamedAgentsServer;
/** What the capabilities document declares. */
let surfaces: readonly string[];

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  server = new NamedAgentsServer();
  server.install();
  surfaces = [];
  const answer = fetch;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
    url === DOCUMENT
      ? Promise.resolve(json(200, { contractVersion: 1, surfaces }))
      : answer(url, init),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function drawn(): Promise<void> {
  await settleChunks();
  await settle();
}

class ChatScreen extends NamedAgentsScreen {
  constructor(readonly chat: AgUiChat) {
    super(chat);
  }

  get isPanelOpen(): boolean {
    return this.one(".chat").hasAttribute("data-panel-view");
  }

  /** The chat's message box. */
  get composer(): HTMLTextAreaElement {
    return this.one<HTMLTextAreaElement>("textarea.input");
  }

  one<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.root.querySelector(selector) as T;
  }

  async open(id?: string): Promise<void> {
    this.chat.openNamedAgents(id);
    await drawn();
  }
}

async function mounted(
  attributes: Readonly<Record<string, string>> = { "data-named-agents-url": NAMED_AGENTS_URL },
): Promise<ChatScreen> {
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({ endpoint: "/agent/", ...attributes })) {
    chat.setAttribute(name, value);
  }
  document.body.append(chat);
  await drawn();
  return new ChatScreen(chat);
}

describe("a chat without data-named-agents-url", () => {
  it.each([
    ["absent", {}],
    ["empty", { "data-named-agents-url": "" }],
    ["blank", { "data-named-agents-url": "  " }],
  ])("has no Agents row, opens nothing and asks nothing: %s", async (_, attributes) => {
    const screen = await mounted(attributes);
    expect(screen.root.querySelector(".header-btn--named-agents")).toBeNull();
    await screen.open();
    expect(screen.isPanelOpen).toBe(false);
    expect(server.seen).toEqual([]);
  });
});

describe("the Agents row", () => {
  it("is in the More menu, and opens the list in place of the conversation", async () => {
    const screen = await mounted();
    const row = screen.one(ROW);
    expect(row.getAttribute("role")).toBe("menuitem");
    expect(row.getAttribute("aria-label")).toBe("Agents");
    expect(screen.root.querySelectorAll(".header-btn--named-agents")).toHaveLength(1);
    expect(server.reads()).toBe(0);

    screen.one(".header-btn--more").click();
    row.click();
    await drawn();
    expect(screen.one(".header-menu").hidden).toBe(true);
    expect(screen.title()).toBe("Agents");
    expect(screen.names()).toEqual(["Weekly report", "triage"]);
  });

  it("is hidden by data-hidden-controls, which leaves the method", async () => {
    const screen = await mounted({
      "data-named-agents-url": NAMED_AGENTS_URL,
      "data-hidden-controls": "named-agents",
    });
    expect(screen.root.querySelector(".header-btn--named-agents")).toBeNull();
    await screen.open();
    expect(screen.names()).toHaveLength(2);
  });

  it("hands over to the page with its editors external, and the method still opens the panel", async () => {
    const screen = await mounted({
      "data-named-agents-url": NAMED_AGENTS_URL,
      "data-editors": "external",
    });
    const heard = vi.fn();
    screen.chat.addEventListener(OPEN_EDITOR_EVENT, (event) =>
      heard((event as CustomEvent).detail),
    );
    screen.one(ROW).click();
    await drawn();
    expect(heard.mock.calls).toEqual([[{ editor: "namedAgents", fromConversation: false }]]);
    expect(screen.isPanelOpen).toBe(false);
    expect(server.seen).toEqual([]);

    await screen.open();
    expect(screen.title()).toBe("Agents");
    expect(heard).toHaveBeenCalledOnce();
  });
});

describe("the named-agents surface of the capabilities document", () => {
  const attributes = {
    "data-named-agents-url": NAMED_AGENTS_URL,
    "data-capabilities-url": DOCUMENT,
  };

  it("holds the panel shut where it is not declared", async () => {
    surfaces = ["routines"];
    const screen = await mounted(attributes);
    expect(screen.root.querySelector(ROW)).toBeNull();
    await screen.open();
    expect(screen.isPanelOpen).toBe(false);
    expect(server.seen).toEqual([]);
  });

  it("lets it open where it is", async () => {
    surfaces = ["named-agents"];
    const screen = await mounted(attributes);
    expect(screen.root.querySelector(ROW)).not.toBeNull();
    await screen.open();
    expect(screen.names()).toHaveLength(2);
  });

  it.each([
    { declared: ["named-agents"], hidden: true, reads: 0 },
    { declared: ["named-agents", "routines"], hidden: false, reads: 1 },
  ])("shows an agent's scheduled work only with routines: $declared", async (expected) => {
    surfaces = expected.declared;
    const screen = await mounted({ ...attributes, "data-routines-url": WORK_URL });
    await screen.open("12");
    expect(screen.part("named-agent-work-section").hidden).toBe(expected.hidden);
    expect(server.reads(WORK_URL)).toBe(expected.reads);
  });
});

describe("openNamedAgents and closeNamedAgents", () => {
  it("sends the list through the chat's own request", async () => {
    const screen = await mounted();
    const request = vi.spyOn(screen.chat, "request");
    await screen.open();
    expect(request.mock.calls.map(([url]) => url)).toEqual([NAMED_AGENTS_URL]);
  });

  it("opens on the agent named, and steps back to the list and then the conversation", async () => {
    const screen = await mounted();
    await screen.open("12");
    expect(screen.title()).toBe("Weekly report");
    await screen.press("back-button");
    expect(screen.title()).toBe("Agents");
    await screen.press("back-button");
    expect(screen.isPanelOpen).toBe(false);
    expect(screen.root.activeElement).toBe(screen.composer);
  });

  it("opens on the list for an agent it does not hold, and at the next open", async () => {
    const screen = await mounted();
    await screen.open("999");
    expect(screen.names()).toHaveLength(2);
    await screen.open("12");
    await screen.open();
    expect(screen.names()).toHaveLength(2);
  });

  it("closes from an agent's page to the composer, and does nothing when it is not open", async () => {
    const screen = await mounted();
    screen.chat.closeNamedAgents();
    expect(screen.root.activeElement).toBeNull();
    await screen.open("12");
    screen.chat.closeNamedAgents();
    expect(screen.isPanelOpen).toBe(false);
    expect(screen.root.activeElement).toBe(screen.composer);
  });
});

describe("a list that arrives late", () => {
  it.each([
    ["the panel was closed", (chat: AgUiChat) => chat.closeNamedAgents()],
    ["a new chat was started", (chat: AgUiChat) => chat.newChat()],
  ])("is not drawn once %s", async (_, leave) => {
    const screen = await mounted();
    server.held.set("GET", []);
    await screen.open();
    leave(screen.chat);
    await server.release("GET");
    expect(screen.isPanelOpen).toBe(false);
    expect(screen.part("panel-view").hidden).toBe(true);
    expect(screen.names()).toEqual([]);
  });

  it("is not drawn over another panel", async () => {
    const screen = await mounted({
      "data-named-agents-url": NAMED_AGENTS_URL,
      "data-routines-url": WORK_URL,
    });
    server.held.set("GET", []);
    await screen.open();
    screen.chat.openRoutines();
    await drawn();
    await server.release("GET");
    expect(screen.title()).toBe("Routines");
    expect(screen.names()).toEqual([]);
  });
});

describe("a write's answer that comes late", () => {
  /** Each write of an agent's page: what is typed before it, and the field that shows it kept. */
  const WRITES = [
    ["PUT", "named-agent-save", "name", "Renamed", "Weekly report"],
    ["PATCH", "named-agent-limits-save", "runUsd", "0.75", "0.50"],
    ["PATCH", "named-agent-switch", "name", "", "Weekly report"],
  ] as const;

  /** A chat of `ada`'s, with a write of `method` sent by `control` and held. */
  async function sent(
    method: string,
    control: string,
    key: string,
    typed: string,
  ): Promise<ChatScreen> {
    const screen = await mounted({
      "data-named-agents-url": NAMED_AGENTS_URL,
      "data-routines-url": WORK_URL,
      "user-key": "ada",
    });
    await screen.open("12");
    if (typed !== "") {
      await screen.type(key, typed);
    }
    server.held.set(method, []);
    await screen.press(control);
    return screen;
  }

  /** Move the chat to another user, on the same agent's page, where the server holds the old row. */
  async function changeUser(screen: ChatScreen, before: Record<string, unknown>): Promise<void> {
    screen.chat.setAttribute("user-key", "grace");
    await drawn();
    server.list = before;
    await screen.open("12");
  }

  it.each(WRITES)("of %s by %s says and draws nothing for the next user", async (...write) => {
    const [method, control, key, typed, kept] = write;
    const before = server.list;
    const screen = await sent(method, control, key, typed);
    await changeUser(screen, before);
    await server.release(method);
    expect(screen.said()).toBe("");
    expect(screen.input(key).value).toBe(kept);
    expect(screen.part("named-agent-switch").getAttribute("aria-checked")).toBe("true");
  });

  it.each(WRITES)("of %s by %s refuses nothing to the next user", async (...write) => {
    const [method, control, key, typed] = write;
    const before = server.list;
    server.next.set(method, [[400, { error: "No." }]]);
    const screen = await sent(method, control, key, typed);
    await changeUser(screen, before);
    await server.release(method);
    expect(screen.said()).toBe("");
    expect(screen.errors()).toEqual([]);
  });

  it("of a new agent says nothing to the next user", async () => {
    const before = server.list;
    const screen = await mounted({
      "data-named-agents-url": NAMED_AGENTS_URL,
      "user-key": "ada",
    });
    await screen.open();
    await screen.press("new-named-agent-button");
    await screen.type("name", "Zed");
    server.held.set("POST", []);
    await screen.press("named-agent-create");
    screen.chat.setAttribute("user-key", "grace");
    await drawn();
    server.list = before;
    await screen.open();
    await server.release("POST");
    expect(screen.said()).toBe("");
  });

  it.each(WRITES)("of %s by %s says nothing in another panel", async (...write) => {
    const [method, control, key, typed] = write;
    const screen = await sent(method, control, key, typed);
    screen.chat.openRoutines();
    await drawn();
    await server.release(method);
    expect(screen.title()).toBe("Routines");
    expect(screen.said()).toBe("");
  });

  it.each(WRITES)("of %s by %s refuses nothing in another panel", async (...write) => {
    const [method, control, key, typed] = write;
    server.next.set(method, [[400, { error: "No." }]]);
    const screen = await sent(method, control, key, typed);
    screen.chat.openRoutines();
    await drawn();
    await server.release(method);
    expect(screen.said()).toBe("");
  });

  it("of a new agent says nothing in another panel", async () => {
    const screen = await mounted({
      "data-named-agents-url": NAMED_AGENTS_URL,
      "data-routines-url": WORK_URL,
    });
    await screen.open();
    await screen.press("new-named-agent-button");
    await screen.type("name", "Zed");
    server.held.set("POST", []);
    await screen.press("named-agent-create");
    screen.chat.openRoutines();
    await drawn();
    await server.release("POST");
    expect(screen.said()).toBe("");
  });
});

describe("Escape in the search box", () => {
  function pressEscape(on: HTMLElement): void {
    const init = { key: "Escape", bubbles: true, composed: true, cancelable: true };
    on.dispatchEvent(new KeyboardEvent("keydown", init));
  }

  it("clears a filled box, and leaves the list from an empty one", async () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ ...WEEKLY, id: `a${i}`, name: `A ${i}` }));
    server.list = { ...server.list, agents: many };
    const screen = await mounted();
    await screen.open();
    const box = screen.part<HTMLInputElement>("named-agent-search");
    box.value = "A 1";
    box.dispatchEvent(new Event("input"));
    pressEscape(box);
    expect(box.value).toBe("");
    expect(screen.names()).toHaveLength(10);
    expect(screen.isPanelOpen).toBe(true);
    pressEscape(box);
    expect(screen.isPanelOpen).toBe(false);
  });
});

describe("Ask it in the chat's panel", () => {
  it.each([
    ["a row", async (screen: ChatScreen) => screen.press("named-agent-ask", "12")],
    [
      "the page",
      async (screen: ChatScreen) => {
        await screen.press("named-agent-row-button", "12");
        await screen.press("named-agent-ask");
      },
    ],
  ])("closes the panel and puts a mention in the message box, from %s", async (_, ask) => {
    const screen = await mounted();
    const heard: NamedAgentAskDetail[] = [];
    screen.chat.addEventListener(NAMED_AGENT_ASK_EVENT, (event) =>
      heard.push((event as CustomEvent<NamedAgentAskDetail>).detail),
    );
    const mention = vi.spyOn(screen.chat, "mention");
    await screen.open();
    await ask(screen);
    expect(screen.isPanelOpen).toBe(false);
    expect(screen.composer.value).toBe("@Weekly report ");
    expect(screen.root.activeElement).toBe(screen.composer);
    expect(heard).toEqual([{ agent: WEEKLY }]);
    expect(mention.mock.calls).toEqual([
      [{ id: WEEKLY["handle"], kind: "agent", label: "Weekly report" }],
    ]);
    expect(server.written()).toEqual([]);
  });

  it("does nothing more once the page took it over", async () => {
    const screen = await mounted();
    screen.chat.addEventListener(NAMED_AGENT_ASK_EVENT, (event) => event.preventDefault());
    await screen.open();
    await screen.press("named-agent-ask", "12");
    expect(screen.isPanelOpen).toBe(true);
    expect(screen.composer.value).toBe("");
  });

  it("names an agent that has no name by its handle", async () => {
    server.list = { ...server.list, agents: [{ ...TRIAGE, state: "on", canMention: true }] };
    const screen = await mounted();
    await screen.open();
    await screen.press("named-agent-ask");
    expect(screen.composer.value).toBe("@triage ");
  });
});
