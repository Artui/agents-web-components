/** The directory django-ag-ui 0.113.0 recorded: one entry names its saved widgets, the rest say null. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import { AGENTS_TAG, ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import recorded from "./fixtures/agents_directory.json";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();
defineAgents();

const DIRECTORY = "/home/agents/";
const entries = recorded.agents.body.agents as { id: string; widgets_url: string | null }[];

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) =>
    url === DIRECTORY
      ? new Response(JSON.stringify(recorded.agents.body))
      : new Response("{}", { status: 404 }),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("the recorded agents directory and widgets_url", () => {
  it("records a URL for one mount and null for the others", () => {
    expect(recorded.djangoAgUi).toBe("0.113.0");
    expect(entries.map((entry) => [entry.id, entry.widgets_url])).toEqual([
      ["helper", "/helper/widgets/"],
      ["plain", null],
      ["bare", null],
    ]);
  });

  it("sets data-widgets-url on the chat for the entry with a URL and removes it for the rest", async () => {
    const home = document.createElement(AGENTS_TAG) as AgUiAgents;
    home.setAttribute("data-agents-url", DIRECTORY);
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.agentFactory = () => makeFakeAgent({ script: () => undefined }).agent;
    chat.setAttribute("data-widgets-url", "/page/own/");
    home.append(chat);
    document.body.append(home);
    await vi.waitFor(() => expect(home.agent).toBe("helper"));
    expect(chat.getAttribute("data-widgets-url")).toBe("/helper/widgets/");

    home.agent = "plain";
    expect(chat.hasAttribute("data-widgets-url")).toBe(false);
    home.agent = "bare";
    expect(chat.hasAttribute("data-widgets-url")).toBe(false);
  });
});
