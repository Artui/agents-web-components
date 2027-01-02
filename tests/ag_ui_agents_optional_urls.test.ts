/**
 * The directory keys an older server does not send (`connectors_url`,
 * `named_agents_url`, `widgets_url`, `mentions_url`): a URL fills the chat's attribute, `null` removes it, and an
 * entry without the key leaves the chat's attribute as it is.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentEntry } from "../src/agents/types.js";
import { AGENTS_TAG, ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();
defineAgents();

const DIRECTORY = "/home/agents/";

function entry(id: string, overrides: Partial<AgentEntry> = {}): AgentEntry {
  return {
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
    ...overrides,
  };
}

let agents: readonly unknown[] = [];

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) =>
    url === DIRECTORY
      ? new Response(JSON.stringify({ agents }))
      : new Response("{}", { status: 404 }),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mounted(
  listed: readonly unknown[],
  attributes: Record<string, string> = {},
): Promise<{ home: AgUiAgents; chat: AgUiChat }> {
  agents = listed;
  const home = document.createElement(AGENTS_TAG) as AgUiAgents;
  home.setAttribute("data-agents-url", DIRECTORY);
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.agentFactory = () => makeFakeAgent({ script: () => undefined }).agent;
  for (const [name, value] of Object.entries(attributes)) {
    chat.setAttribute(name, value);
  }
  home.append(chat);
  document.body.append(home);
  await vi.waitFor(() => expect(home.agent).not.toBeNull());
  return { home, chat };
}

describe.each([
  ["connectors_url", "data-connectors-url"],
  ["named_agents_url", "data-named-agents-url"],
  ["widgets_url", "data-widgets-url"],
  ["mentions_url", "data-mentions-url"],
] as const)("<ag-ui-agents> and an entry's optional %s", (key, attribute) => {
  it("fills the attribute from a URL, over the page's own, and removes it at null", async () => {
    const { home, chat } = await mounted(
      [
        entry("a", { [key]: "/a/own/" }),
        entry("b", { [key]: "/b/own/" }),
        entry("c", { [key]: null }),
      ],
      { [attribute]: "/page/own/" },
    );
    expect(chat.getAttribute(attribute)).toBe("/a/own/");

    home.agent = "b";
    expect(chat.getAttribute(attribute)).toBe("/b/own/");

    home.agent = "c";
    expect(chat.hasAttribute(attribute)).toBe(false);
  });

  it("leaves the page's own attribute alone where no entry has the key", async () => {
    const { home, chat } = await mounted([entry("a"), entry("b")], { [attribute]: "/page/own/" });
    expect(chat.getAttribute(attribute)).toBe("/page/own/");

    home.agent = "b";
    expect(chat.getAttribute("endpoint")).toBe("/b/");
    expect(chat.getAttribute(attribute)).toBe("/page/own/");
  });

  it("keeps what the entry before it left, for an entry without the key", async () => {
    const { home, chat } = await mounted(
      [entry("a", { [key]: "/a/own/" }), entry("b"), entry("c", { [key]: null })],
      { [attribute]: "/page/own/" },
    );

    home.agent = "b";
    expect(chat.getAttribute("endpoint")).toBe("/b/");
    expect(chat.getAttribute(attribute)).toBe("/a/own/");

    home.agent = "c";
    home.agent = "b";
    expect(chat.getAttribute("endpoint")).toBe("/b/");
    expect(chat.hasAttribute(attribute)).toBe(false);
  });

  it("remounts the chat when a re-listing changes only this URL", async () => {
    const { home, chat } = await mounted([entry("a")]);
    expect(chat.hasAttribute(attribute)).toBe(false);

    agents = [entry("a", { [key]: "/a/own/" })];
    await home.refresh();

    expect(chat.getAttribute(attribute)).toBe("/a/own/");
  });
});

it("removes every other attribute an entry has no key for", async () => {
  const { tools_url: _, ...older } = entry("a");
  const { chat } = await mounted([older], { "data-tools-url": "/page/tools/" });

  expect(chat.hasAttribute("data-tools-url")).toBe(false);
});
