import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentEntry } from "../src/agents/types.js";
import {
  AGENTS_TAG,
  ELEMENT_TAG,
  NAMED_AGENT_ASK_EVENT,
  NAMED_AGENTS_TAG,
  OPEN_EDITOR_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { AgUiNamedAgents } from "../src/named_agents/ag_ui_named_agents.js";
import { defineNamedAgents } from "../src/named_agents/define_named_agents.js";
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

const OTHER_URL = "/other/named-agents/";
const DOCUMENT = "/agent/capabilities/";
const DIRECTORY = "/home/agents/";

let server: NamedAgentsServer;
let directory: readonly AgentEntry[];
/** What the capabilities document declares. */
let surfaces: readonly string[];

beforeAll(() => {
  defineChat();
  defineAgents();
  defineNamedAgents();
});

beforeEach(() => {
  server = new NamedAgentsServer();
  server.install();
  directory = [];
  surfaces = [];
  const answer = fetch;
  const own = new Map<string, () => unknown>([
    [DIRECTORY, () => ({ agents: directory })],
    [DOCUMENT, () => ({ contractVersion: 1, surfaces })],
    // Another list, so that what is drawn says where it was read.
    [OTHER_URL, () => ({ agents: [TRIAGE], canCreate: false, grantable: [] })],
  ]);
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const body = own.get(url);
    return body === undefined ? answer(url, init) : Promise.resolve(json(200, body()));
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function made<T extends HTMLElement>(tag: string, attributes: Readonly<Record<string, string>>): T {
  const el = document.createElement(tag) as T;
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  return el;
}

const chat = (attributes: Readonly<Record<string, string>> = {}): AgUiChat =>
  made(ELEMENT_TAG, {
    id: "chat",
    endpoint: "/agent/",
    "data-named-agents-url": NAMED_AGENTS_URL,
    ...attributes,
  });

const element = (attributes: Readonly<Record<string, string>> = {}): AgUiNamedAgents =>
  made(NAMED_AGENTS_TAG, attributes);

/** Put `nodes` on the page and read what the last of them draws. */
async function shown(...nodes: HTMLElement[]): Promise<NamedAgentsScreen> {
  document.body.append(...nodes);
  await settle();
  return new NamedAgentsScreen(nodes.at(-1) as HTMLElement);
}

function inside<T extends HTMLElement>(of: AgUiChat, selector: string): T {
  return (of.shadowRoot as ShadowRoot).querySelector(selector) as T;
}

/** What the chat's message box holds. */
function composer(of: AgUiChat): string {
  return inside<HTMLTextAreaElement>(of, "textarea.input").value;
}

describe("<ag-ui-named-agents> alone", () => {
  it("draws nothing and asks nothing until it has a URL", async () => {
    const el = element({ "data-named-agents-url": " " });
    const screen = await shown(el);
    expect(screen.part("panel-view").hidden).toBe(true);
    expect(server.seen).toEqual([]);
    el.setAttribute("data-named-agents-url", NAMED_AGENTS_URL);
    await settle();
    expect(screen.names()).toHaveLength(2);
    expect(screen.part("back-button").hidden).toBe(true);
  });

  it("sends its own CSRF header and cookie policy", async () => {
    const sent = vi.spyOn(globalThis, "fetch");
    await shown(
      element({
        "data-named-agents-url": NAMED_AGENTS_URL,
        "data-csrf-token": "t1",
        credentials: "include",
      }),
    );
    const [, init] = sent.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe("include");
    expect(new Headers(init.headers).get("X-CSRFToken")).toBe("t1");
  });

  it("reads the scheduled work from its own URL", async () => {
    const screen = await shown(
      element({ "data-named-agents-url": NAMED_AGENTS_URL, "data-routines-url": WORK_URL }),
    );
    await screen.press("named-agent-row-button", "12");
    expect(server.reads(WORK_URL)).toBe(1);
  });

  it("fires Ask it and does nothing else, bound to no chat", async () => {
    const beside = chat();
    const screen = await shown(beside, element({ "data-named-agents-url": NAMED_AGENTS_URL }));
    const heard = vi.fn();
    document.body.addEventListener(NAMED_AGENT_ASK_EVENT, (event) =>
      heard((event as CustomEvent).detail),
    );
    await screen.press("named-agent-ask", "12");
    expect(heard.mock.calls).toEqual([[{ agent: WEEKLY }]]);
    expect(composer(beside)).toBe("");
    expect(screen.title()).toBe("Agents");
  });

  it("draws the page's strings, over the English it was not given", async () => {
    const el = element({ "data-named-agents-url": NAMED_AGENTS_URL });
    const screen = await shown(el);
    el.strings = { namedAgents: "Helpers" };
    await settle();
    expect(screen.title()).toBe("Helpers");
    expect(screen.part("named-agent-ask").textContent).toBe("Ask it");
  });

  it("reads its list again in place on refresh", async () => {
    const el = element({ "data-named-agents-url": NAMED_AGENTS_URL });
    const screen = await shown(el);
    server.list = { ...server.list, agents: [TRIAGE] };
    await el.refresh();
    expect(screen.names()).toEqual(["triage"]);
  });

  it("reads nothing on refresh before it has a URL, nor once it left the page", async () => {
    const el = element();
    await shown(el);
    await el.refresh();
    el.setAttribute("data-named-agents-url", NAMED_AGENTS_URL);
    await settle();
    el.remove();
    await el.refresh();
    expect(server.reads()).toBe(1);
  });
});

describe("<ag-ui-named-agents> bound to a chat", () => {
  it("takes both URLs from the chat and sends through its request", async () => {
    const host = chat({ "data-routines-url": WORK_URL });
    const request = vi.spyOn(host, "request");
    const screen = await shown(host, element({ for: "chat" }));
    await screen.press("named-agent-row-button", "12");
    expect(request.mock.calls.map(([url]) => url)).toEqual([NAMED_AGENTS_URL, WORK_URL]);
  });

  it("shows no scheduled work where the chat's document leaves routines out", async () => {
    surfaces = ["named-agents"];
    const screen = await shown(
      chat({ "data-routines-url": WORK_URL, "data-capabilities-url": DOCUMENT }),
      element({ for: "chat" }),
    );
    await screen.press("named-agent-row-button", "12");
    expect(screen.part("named-agent-work-section").hidden).toBe(true);
    expect(server.reads(WORK_URL)).toBe(0);
  });

  it("puts a mention of the agent in the chat's message box on Ask it", async () => {
    const host = chat();
    const mention = vi.spyOn(host, "mention");
    const screen = await shown(host, element({ for: "chat" }));
    await screen.press("named-agent-ask", "12");
    expect(mention.mock.calls).toEqual([
      [{ id: WEEKLY["handle"], kind: "agent", label: "Weekly report" }],
    ]);
    expect(composer(host)).toBe("@Weekly report ");
  });

  it("leaves the chat alone when the page cancels Ask it", async () => {
    const host = chat();
    const screen = await shown(host, element({ for: "chat" }));
    document.body.addEventListener(NAMED_AGENT_ASK_EVENT, (event) => event.preventDefault(), {
      once: true,
    });
    await screen.press("named-agent-ask", "12");
    expect(composer(host)).toBe("");
  });

  it("starts from the list of another chat's URL, whatever it showed of the one before", async () => {
    const el = element({ for: "chat" });
    const other = chat({ id: "other", "data-named-agents-url": OTHER_URL });
    const screen = await shown(chat(), other, el);
    await screen.press("named-agent-row-button", "12");
    expect(screen.title()).toBe("Weekly report");
    el.setAttribute("for", "other");
    await settle();
    expect(screen.title()).toBe("Agents");
    expect(screen.names()).toEqual(["triage"]);
  });

  it("starts again through a chat of the same URL, and asks that one", async () => {
    const el = element({ for: "chat" });
    const other = chat({ id: "other" });
    const screen = await shown(chat(), other, el);
    await screen.press("named-agent-row-button", "12");
    const request = vi.spyOn(other, "request");
    el.chat = other;
    await settle();
    expect(screen.names()).toHaveLength(2);
    expect(request).toHaveBeenCalledOnce();
    await screen.press("named-agent-ask", "12");
    expect(composer(other)).toBe("@Weekly report ");
  });

  it("answers the chat's Agents row with its editors external, as it stands", async () => {
    const host = chat({ "data-editors": "external" });
    const screen = await shown(host, element({ for: "chat" }));
    await screen.press("named-agent-row-button", "12");
    const asked = vi.fn();
    document.body.addEventListener(OPEN_EDITOR_EVENT, (event) => asked(event.defaultPrevented), {
      once: true,
    });
    inside(host, ".header-btn--named-agents").click();
    await settle();
    expect(asked.mock.calls).toEqual([[true]]);
    expect(screen.title()).toBe("Weekly report");
    expect(screen.focused()).toBe("panel-view-title");
  });
});

describe("<ag-ui-named-agents> under <ag-ui-agents>", () => {
  const entry = (id: string, url: string | null): AgentEntry => ({
    id,
    name: id,
    description: "",
    endpoint: `/${id}/`,
    tools_url: null,
    threads_url: null,
    runs_url: null,
    skills_url: null,
    skill_editor_url: null,
    attachments_url: null,
    transcribe_url: null,
    routines_url: WORK_URL,
    named_agents_url: url,
  });

  async function home(): Promise<{
    readonly provider: AgUiAgents;
    readonly chat: AgUiChat;
    readonly screen: NamedAgentsScreen;
  }> {
    directory = [entry("a", NAMED_AGENTS_URL), entry("b", OTHER_URL), entry("c", null)];
    const provider = made<AgUiAgents>(AGENTS_TAG, { "data-agents-url": DIRECTORY, agent: "a" });
    const own = made<AgUiChat>(ELEMENT_TAG, { endpoint: "/agent/" });
    const el = element();
    provider.append(own, el);
    await shown(provider);
    return { provider, chat: own, screen: new NamedAgentsScreen(el) };
  }

  it("reads the entry's URLs through the provider, which gives the chat the same", async () => {
    const { chat: own, screen } = await home();
    expect(own.getAttribute("data-named-agents-url")).toBe(NAMED_AGENTS_URL);
    expect(screen.names()).toHaveLength(2);
    await screen.press("named-agent-row-button", "12");
    expect(server.reads(WORK_URL)).toBe(1);
  });

  it("follows the provider to another entry's list, and to none", async () => {
    const { provider, chat: own, screen } = await home();
    await screen.press("named-agent-row-button", "12");
    provider.agent = "b";
    await settle();
    expect(screen.names()).toEqual(["triage"]);
    provider.agent = "c";
    await settle();
    expect(screen.part("panel-view").hidden).toBe(true);
    expect(own.hasAttribute("data-named-agents-url")).toBe(false);
  });

  it("asks the provider's chat", async () => {
    const { chat: own, screen } = await home();
    await screen.press("named-agent-ask", "12");
    expect(composer(own)).toBe("@Weekly report ");
  });
});
