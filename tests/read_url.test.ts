/** An address attribute that names nothing, empty or only whitespace, reads as one not set. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import { defineConnectors } from "../src/connectors/define_connectors.js";
import { AGENTS_TAG, ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { defineInbox } from "../src/inbox/define_inbox.js";
import { defineRoutines } from "../src/routines/define_routines.js";
import { defineSkills } from "../src/skills/define_skills.js";
import { defineWidget } from "../src/widget/define_widget.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();
defineAgents();
defineConnectors();
defineInbox();
defineRoutines();
defineSkills();
defineWidget();
defineWidgets();

const BLANKS = [
  ["empty", ""],
  ["whitespace only", " \n "],
] as const;

const fetchMock = vi.fn<(url: string) => Promise<Response>>();

const flush = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

const asked = (): readonly string[] => fetchMock.mock.calls.map(([url]) => url);

/** Connect `tag` with `attributes`; what it asked for, and what it drew with the minted ids left out. */
async function mounted(
  tag: string,
  attributes: Record<string, string>,
): Promise<{ asked: readonly string[]; drawn: string }> {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
  fetchMock.mockClear();
  const element = document.createElement(tag) as HTMLElement & { agentFactory?: unknown };
  if (tag === ELEMENT_TAG) {
    element.agentFactory = () => makeFakeAgent({ script: () => undefined }).agent;
  }
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  document.body.append(element);
  await flush();
  const drawn = (element.shadowRoot?.innerHTML ?? "").replace(
    /[0-9a-f]{8}-[0-9a-f-]{27}|(?<=[-_])\d+(?=")/g,
    "N",
  );
  return { asked: asked(), drawn };
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const CHAT_ATTRIBUTES = [
  "data-threads-url",
  "data-runs-url",
  "data-tools-url",
  "data-skills-url",
  "data-skill-editor-url",
  "data-routines-url",
  "data-attachments-url",
  "data-transcribe-url",
  "data-connectors-url",
  "data-mentions-url",
  "data-capabilities-url",
  "data-icon-url",
  "data-launcher-icon-url",
];

describe.each(BLANKS)("an address that is %s, on <ag-ui-chat>", (_, blank) => {
  it.each(CHAT_ATTRIBUTES)("%s is as if absent", async (attribute) => {
    const base = { endpoint: "/agent/", placement: "floating" };

    const without = await mounted(ELEMENT_TAG, base);
    const withBlank = await mounted(ELEMENT_TAG, { ...base, [attribute]: blank });

    expect(withBlank.asked).toEqual(without.asked);
    expect(withBlank.drawn).toBe(without.drawn);
  });

  it("does not hold a conversation for the document of a server with no threads address", async () => {
    // A document that never answers.
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
    await mounted(ELEMENT_TAG, {
      endpoint: "/agent/",
      "data-capabilities-url": "/capabilities/",
      "data-threads-url": blank,
    });
    const chat = document.querySelector<AgUiChat>(ELEMENT_TAG) as AgUiChat;

    await chat.sendMessage("hello");

    expect(Object.values({ ...sessionStorage }).join()).toContain("hello");
  });

  it("asks for no conversation, and keeps the ones it has in the tab", async () => {
    await mounted(ELEMENT_TAG, { endpoint: "/agent/", "data-threads-url": blank });
    const chat = document.querySelector<AgUiChat>(ELEMENT_TAG) as AgUiChat;
    const first = chat.threadId as string;

    await chat.sendMessage("hello");
    await chat.switchThread("older");
    await chat.switchThread(first);
    await chat.conversationStore.listThreads();

    expect(asked()).toEqual([]);
    expect(chat.conversationStore).toBeInstanceOf(SessionStorageStore);
  });

  it("launcher falls back to data-icon-url", async () => {
    await mounted(ELEMENT_TAG, {
      endpoint: "/agent/",
      placement: "floating",
      "data-icon-url": "/icon.png",
      "data-launcher-icon-url": blank,
    });
    const chat = document.querySelector(ELEMENT_TAG) as HTMLElement;

    const image = chat.shadowRoot?.querySelector('[part="launcher-icon"] img');

    expect(image?.getAttribute("src")).toBe("/icon.png");
  });
});

describe.each(BLANKS)("an address that is %s, on the other elements", (_, blank) => {
  it.each([
    ["ag-ui-routines", "data-routines-url"],
    ["ag-ui-skills", "data-skill-editor-url"],
    ["ag-ui-connectors", "data-connectors-url"],
    ["ag-ui-widgets", "data-widgets-url"],
    [AGENTS_TAG, "data-agents-url"],
    [AGENTS_TAG, "data-inbox-url"],
  ])("<%s %s> asks for nothing", async (tag, attribute) => {
    expect((await mounted(tag, { [attribute]: blank })).asked).toEqual([]);
  });

  it("<ag-ui-widget data-widgets-url> asks for nothing", async () => {
    const attributes = { "widget-id": "one", "data-widgets-url": blank };

    expect((await mounted("ag-ui-widget", attributes)).asked).toEqual([]);
  });

  it.each([
    ["ag-ui-routines", "data-routines-url"],
    ["ag-ui-skills", "data-skill-editor-url"],
    ["ag-ui-connectors", "data-connectors-url"],
  ])("<%s for> reads the chat's %s as unset", async (tag, attribute) => {
    await mounted(ELEMENT_TAG, { id: "chat", endpoint: "/agent/", [attribute]: blank });
    const element = document.createElement(tag) as HTMLElement & { url: string | null };
    element.setAttribute("for", "chat");
    document.body.append(element);

    expect(element.url).toBeNull();
  });

  // <ag-ui-connectors agents> takes no address from the entry.
  it.each([
    ["ag-ui-routines", "routines_url"],
    ["ag-ui-skills", "skill_editor_url"],
  ])("<%s agents> reads the entry's %s as unset", async (tag, key) => {
    fetchMock.mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ agents: [{ id: "a", name: "a", endpoint: "/a/", [key]: blank }] }),
          { headers: { "content-type": "application/json" } },
        ),
    );
    await mounted(AGENTS_TAG, { id: "home", "data-agents-url": "/agents/" });
    const element = document.createElement(tag) as HTMLElement & { url: string | null };
    element.setAttribute("agents", "home");
    document.body.append(element);

    expect(element.url).toBeNull();
  });

  it("<ag-ui-agents> reads its inbox as off", async () => {
    await mounted(AGENTS_TAG, { "data-inbox-url": blank });

    expect(document.querySelector<AgUiAgents>(AGENTS_TAG)?.inboxState).toBe("off");
  });

  it("<ag-ui-inbox> reads a provider of the page's own as off", () => {
    document.body.innerHTML = '<div id="home"></div><ag-ui-inbox agents="home"></ag-ui-inbox>';
    const home = document.getElementById("home") as HTMLElement;
    const inbox = document.querySelector("ag-ui-inbox") as HTMLElement & {
      provider: HTMLElement;
    };
    home.setAttribute("data-inbox-url", blank);

    inbox.provider = home;

    const loading = inbox.shadowRoot?.querySelector<HTMLElement>('slot[name="loading"]');
    expect(loading?.closest("[hidden]") ?? loading?.parentElement?.closest("[hidden]")).not.toBe(
      null,
    );
  });
});
