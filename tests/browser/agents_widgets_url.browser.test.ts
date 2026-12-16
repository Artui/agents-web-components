import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../../src/a2ui.js";
import type { AgUiAgents } from "../../src/agents/ag_ui_agents.js";
import { defineAgents } from "../../src/agents/define_agents.js";
import { AGENTS_TAG, ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * Saving a drawn surface on an agents home: which agents offer it follows each
 * directory entry's `widgets_url`, with nothing set on the chat by the page.
 */
const DIRECTORY = "/home/agents/";
const MODES = { personal: ["live", "snapshot"], shared: [] };

function entry(id: string, more: Record<string, unknown> = {}) {
  return { id, name: id, description: "", endpoint: `/${id}/`, ...more };
}

function surface(text: string) {
  return {
    a2ui_operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "orders",
          catalogId: A2UI_CATALOG.catalogId,
          components: [{ id: "root", component: "Text", text }],
        },
      },
    ],
  };
}

let agents: readonly unknown[] = [];
let asked: string[] = [];

beforeAll(() => {
  defineChat();
  defineAgents();
});

beforeEach(() => {
  asked = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (url === DIRECTORY) {
      return new Response(JSON.stringify({ agents }));
    }
    if (url.endsWith("/capabilities/")) {
      const surfaces = url.startsWith("/stock/") ? ["widgets"] : [];
      return new Response(JSON.stringify({ contractVersion: 1, surfaces }));
    }
    if (url.endsWith("/widgets/")) {
      asked.push(`${init.method} ${url}`);
      return new Response(JSON.stringify({ widgets: [], modes: MODES }));
    }
    return new Response("{}", { status: 404 });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function home(listed: readonly unknown[], attributes: Record<string, string> = {}) {
  agents = listed;
  let drawn = 0;
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({ placement: "embedded", ...attributes })) {
    chat.setAttribute(name, value);
  }
  chat.style.cssText = "width: 375px; height: 640px";
  chat.agentFactory = () =>
    makeFakeAgent({
      script: (emit: Emit) => {
        emit.runStart();
        emit.activity("a2ui-surface", surface(`Orders ${drawn}`), `surface-${drawn}`);
        emit.runEnd();
      },
    }).agent;
  registerA2ui(chat);
  const provider = document.createElement(AGENTS_TAG) as AgUiAgents;
  provider.setAttribute("data-agents-url", DIRECTORY);
  provider.append(chat);
  document.body.append(provider);
  await vi.waitUntil(() => provider.agent !== null);
  const root = chat.shadowRoot as ShadowRoot;
  const texts = () =>
    [...root.querySelectorAll('[part~="a2ui-text"]')].map((text) => text.textContent?.trim());
  const saves = () =>
    [...root.querySelectorAll<HTMLElement>('[part~="a2ui-save-button"]')].filter(
      (button) => button.getClientRects().length > 0,
    );
  /** Draw one more surface on the agent in front, and wait for the run to settle. */
  const draw = async () => {
    drawn += 1;
    void chat.sendMessage("draw the orders");
    await vi.waitUntil(() => texts().includes(`Orders ${drawn}`) && !chat.running);
  };
  return { provider, chat, root, draw, texts, saves };
}

it("offers Save on an agent whose entry has a widgets URL, and not on one at null", async () => {
  const { provider, root, draw, texts, saves } = await home([
    entry("sales", { widgets_url: "/sales/widgets/" }),
    entry("plain", { widgets_url: null }),
    entry("stock", { widgets_url: "/stock/widgets/" }),
  ]);
  await draw();
  await vi.waitFor(() => expect(saves()).toHaveLength(1));
  await userEvent.click(saves()[0] as HTMLElement);
  await vi.waitFor(() => expect(root.querySelector('[part~="a2ui-save-form"]')).not.toBeNull());
  expect(asked).toEqual(["GET /sales/widgets/"]);

  provider.agent = "plain";
  await draw();
  expect(texts()).toEqual(["Orders 2"]);
  expect(root.querySelector('[part~="a2ui-save"]')).toBeNull();

  provider.agent = "stock";
  await draw();
  await vi.waitFor(() => expect(saves()).toHaveLength(1));
  await userEvent.click(saves()[0] as HTMLElement);
  await vi.waitFor(() => expect(asked).toEqual(["GET /sales/widgets/", "GET /stock/widgets/"]));
});

it("offers Save on a surface that comes back with an agent's own conversation", async () => {
  const { provider, chat, root, texts, saves } = await home([
    entry("sales", { widgets_url: "/sales/widgets/" }),
    entry("plain", { widgets_url: null }),
  ]);
  const keep = (text: string) =>
    chat.conversationStore.saveMessages(chat.threadId as string, [
      { id: "asked", role: "user", content: "draw the orders" },
      { id: "kept", role: "activity", activityType: "a2ui-surface", content: surface(text) },
    ]);
  keep("Kept by sales");
  provider.agent = "plain";
  keep("Kept by plain");

  provider.agent = "sales";
  await vi.waitFor(() => expect(texts()).toEqual(["Kept by sales"]));
  await vi.waitFor(() => expect(saves()).toHaveLength(1));

  provider.agent = "plain";
  await vi.waitFor(() => expect(texts()).toEqual(["Kept by plain"]));
  expect(root.querySelector('[part~="a2ui-save"]')).toBeNull();
});

it("keeps the Save of a page's own widgets URL on an entry without the key", async () => {
  const { provider, draw, saves } = await home([entry("sales"), entry("plain")], {
    "data-widgets-url": "/page/widgets/",
  });
  provider.agent = "plain";
  await draw();
  await vi.waitFor(() => expect(saves()).toHaveLength(1));
  await userEvent.click(saves()[0] as HTMLElement);

  await vi.waitFor(() => expect(asked).toEqual(["GET /page/widgets/"]));
});

it("offers Save on an entry with a capabilities document only where that names widgets", async () => {
  const { provider, chat, root, draw, saves } = await home([
    entry("sales", { widgets_url: "/sales/widgets/", capabilities_url: "/sales/capabilities/" }),
    entry("stock", { widgets_url: "/stock/widgets/", capabilities_url: "/stock/capabilities/" }),
  ]);
  await draw();
  expect((await chat.getCapabilities())?.surfaces).toEqual([]);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(root.querySelector('[part~="a2ui-save"]')).not.toBeNull();
  expect(saves()).toHaveLength(0);

  provider.agent = "stock";
  await draw();
  await vi.waitFor(() => expect(saves()).toHaveLength(1));
});
