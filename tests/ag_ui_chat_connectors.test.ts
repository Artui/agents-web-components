import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONNECTORS_CHANGED_CUSTOM_NAME,
  CUSTOM_AGENT_EVENT,
  ELEMENT_TAG,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { registerMcpApps } from "../src/mcp_apps.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import recorded from "./fixtures/connectors.json";
import { FakeIntersectionObserver } from "./helpers/fake_intersection.js";

const URL_BASE = "/agent/connectors/";
const A = recorded.answers;

interface Seen {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
}

let seen: Seen[];
let rows: Record<string, unknown>[];
let popup: { location: { href: string }; close: () => void };
/** What the agent streams between its RUN_STARTED and RUN_FINISHED. */
let streamed: Record<string, unknown>[];

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The connectors editor and the agent on `fetch`, answering as django-ag-ui 0.93.0 does. */
function install(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
      seen.push({ url, method, headers: new Headers(init.headers), body });
      if (url === "/agent/") {
        const frames = [
          { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
          ...streamed,
          { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
        ]
          .map((event) => `data: ${JSON.stringify(event)}\n\n`)
          .join("");
        return new Response(frames, { headers: { "Content-Type": "text/event-stream" } });
      }
      if (url === URL_BASE && method === "GET") {
        return json(200, { connectors: rows });
      }
      if (url === URL_BASE && method === "POST") {
        rows = [{ ...A.created.body, name: body.name, url: body.url }];
        return json(201, rows[0]);
      }
      if (url.endsWith("/test/")) {
        return json(200, A.firstTest.body);
      }
      if (method === "PUT") {
        rows = [A.reviewed.body];
        return json(200, A.reviewed.body);
      }
      return json(404, { error: "not found" });
    }),
  );
  popup = { location: { href: "" }, close: () => undefined };
  vi.spyOn(window, "open").mockImplementation(() => popup as unknown as Window);
}

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 20; j += 1) {
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function chat(attrs: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  document.body.append(el);
  return el;
}

function root(el: Element): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function q<T extends Element = HTMLElement>(el: Element, selector: string): T {
  const found = root(el).querySelector<T>(selector);
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

function byText(el: Element, text: string): HTMLButtonElement {
  const found = [...root(el).querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === text,
  );
  if (found === undefined) {
    throw new Error(`expected a button "${text}"`);
  }
  return found;
}

function field(el: Element, key: string, value: string): void {
  const control = q<HTMLInputElement>(el, `#connector-field-${key}`);
  control.value = value;
}

function authorized(): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      data: recorded.pages.callbackOk.message,
      origin: location.origin,
      source: popup as unknown as MessageEventSource,
    }),
  );
}

describe("<ag-ui-chat>'s connectors panel", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    seen = [];
    rows = [];
    streamed = [];
    install();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens the same panel in place of the conversation, through the chat's request", async () => {
    rows = [A.list.body.connectors[0] as Record<string, unknown>];
    const el = chat({ "data-connectors-url": URL_BASE });
    el.headers = { "X-Tenant": "t1" };
    el.openConnectors();
    await flush();
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(true);
    expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
    expect(q(el, ".header-btn--back").hidden).toBe(false);
    expect(q(el, ".skill-row-name").textContent).toBe("Linear");
    expect(seen.find((one) => one.url === URL_BASE)?.headers.get("X-Tenant")).toBe("t1");

    q<HTMLButtonElement>(el, ".header-btn--back").click();
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(false);
    expect(root(el).activeElement).toBe(q(el, "textarea"));
    el.closeConnectors();
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(false);
  });

  it("does nothing without a connectors URL, or with an empty one", async () => {
    for (const attrs of [{}, { "data-connectors-url": "" }]) {
      const el = chat(attrs);
      el.openConnectors();
      await flush();
      expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(false);
      el.remove();
    }
    expect(seen.filter((one) => one.url.includes("connectors"))).toEqual([]);
  });

  it("offers a Connectors row in the More menu by default, which opens the panel", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    const row = q<HTMLButtonElement>(el, ".header-menu > .header-btn--connectors");
    expect(row.getAttribute("role")).toBe("menuitem");
    expect(row.getAttribute("aria-label")).toBe("Connectors");
    expect(root(el).querySelectorAll(".header-btn--connectors")).toHaveLength(1);
    expect(q(el, ".header-controls > .header-btn--more")).toBeTruthy();
    q<HTMLButtonElement>(el, ".header-btn--more").click();
    row.click();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
    expect(q(el, ".header-menu").hidden).toBe(true);
  });

  it("offers no Connectors entry without a connectors URL, or with an empty one", () => {
    for (const attrs of [{ "data-connectors-button": "" }, { "data-connectors-url": "" }]) {
      const el = chat(attrs);
      expect(root(el).querySelector(".header-btn--connectors")).toBeNull();
      el.remove();
    }
  });

  it("puts a header button in the row instead of the menu with data-connectors-button", async () => {
    const el = chat({ "data-connectors-url": URL_BASE, "data-connectors-button": "" });
    const button = q<HTMLButtonElement>(el, ".header-controls > .header-btn--connectors");
    expect(root(el).querySelectorAll(".header-btn--connectors")).toHaveLength(1);
    expect(button.hasAttribute("role")).toBe(false);
    expect(root(el).querySelector(".header-btn--more")).toBeNull();
    button.click();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
  });

  it("keeps at most four controls beside the More button its row seats", () => {
    // History, checkpoints, new chat and the window controls: a row of five, which fits alone.
    const el = chat({ "data-connectors-url": URL_BASE, "data-runs-url": "/runs/" });
    const inline = [...root(el).querySelectorAll(".header-controls > .header-btn")];
    expect(inline.filter((b) => !b.matches(".header-btn--more"))).toHaveLength(4);
    expect(q(el, ".header-menu > .header-btn--checkpoints")).toBeTruthy();
  });

  it("keeps the menu's order: moved controls, Make this a routine, then Connectors", async () => {
    const el = chat({
      "data-connectors-url": URL_BASE,
      "data-routines-url": "/agent/routines/",
      "data-skill-editor-url": "/agent/skills/",
      "data-skill-editor-button": "",
      "data-theme-toggle": "",
    });
    await el.sendMessage("check the build");
    await flush();
    const names = [...q(el, ".header-menu").children].map((item) =>
      item.className.replace("header-btn header-btn--", ""),
    );
    expect(names.at(-1)).toBe("connectors");
    expect(names.at(-2)).toBe("make-routine");
    expect(names.length).toBeGreaterThan(2);
  });

  it("hands the row to the page as the connectors editor under data-editors=external", () => {
    const el = chat({ "data-connectors-url": URL_BASE, "data-editors": "external" });
    const asked: unknown[] = [];
    el.addEventListener("ag-ui-open-editor", (event) => asked.push((event as CustomEvent).detail));
    q<HTMLButtonElement>(el, ".header-btn--connectors").click();
    expect(asked).toEqual([{ editor: "connectors", fromConversation: false }]);
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(false);
  });

  it("puts a connector added, signed in to and chosen into the next run, with no reload", async () => {
    const el = chat({
      "data-connectors-url": URL_BASE,
      "data-connector-presets": '[{"name": "Linear", "url": "https://mcp.linear.app/mcp"}]',
    });
    el.openConnectors();
    await flush();
    byText(el, "Add a connector").click();
    const select = q<HTMLSelectElement>(el, "#connector-field-preset");
    select.value = "0";
    select.dispatchEvent(new Event("change"));
    byText(el, "Save and connect").click();
    await flush();
    expect(popup.location.href).toBe(`${URL_BASE}1/authorize/`);
    authorized();
    await flush();
    byText(el, "Turn all on").click();
    byText(el, "Save").click();
    await flush();
    expect(q(el, ".panel-view-status").textContent).toBe("Saved Linear");
    q<HTMLButtonElement>(el, ".header-btn--back").click();

    await el.sendMessage("What did I close on Linear this week?");
    await flush();
    const put = seen.findIndex((one) => one.method === "PUT");
    const run = seen.findIndex((one) => one.url === "/agent/");
    expect(put).toBeGreaterThan(-1);
    expect(run).toBeGreaterThan(put);
    expect(
      (seen[put]?.body as { tools: { allowed: boolean }[] } | undefined)?.tools.map(
        (t) => t.allowed,
      ),
    ).toEqual([true, true]);
    expect(document.body.contains(el)).toBe(true);
  });

  it("reloads an open list when a run saved or removed a connector, and nothing when closed", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    const lists = (): number => seen.filter((one) => one.url === URL_BASE).length;
    const changed = (name: string): void => {
      el.dispatchEvent(new CustomEvent(CUSTOM_AGENT_EVENT, { detail: { name, value: null } }));
    };
    changed(CONNECTORS_CHANGED_CUSTOM_NAME);
    await flush();
    expect(lists()).toBe(0);
    el.openConnectors();
    await flush();
    changed("ag_ui.other");
    changed(CONNECTORS_CHANGED_CUSTOM_NAME);
    await flush();
    expect(lists()).toBe(2);
  });

  it("drops a wait when another panel view replaces it", async () => {
    const el = chat({ "data-connectors-url": URL_BASE, "data-routines-url": "/agent/routines/" });
    el.openConnectors();
    await flush();
    byText(el, "Add a connector").click();
    field(el, "name", "Linear");
    field(el, "url", "https://mcp.linear.app/mcp");
    byText(el, "Save and connect").click();
    await flush();
    el.openRoutines();
    q(el, ".panel-view").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    authorized();
    await flush();
    expect(seen.some((one) => one.url.endsWith("/test/"))).toBe(false);
  });

  it("drops a sign-in wait and its panel when the chat leaves the page", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    const lists = (): number => seen.filter((one) => one.url === URL_BASE).length;
    el.openConnectors();
    await flush();
    byText(el, "Add a connector").click();
    field(el, "name", "Linear");
    field(el, "url", "https://mcp.linear.app/mcp");
    byText(el, "Save and connect").click();
    await flush();
    const before = lists();
    const removed = vi.spyOn(window, "removeEventListener");
    el.remove();
    authorized();
    window.dispatchEvent(new Event("focus"));
    await flush();
    expect(removed.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(["message", "focus"]),
    );
    expect(seen.some((one) => one.url.endsWith("/test/"))).toBe(false);
    expect(lists()).toBe(before);
    document.body.append(el);
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(false);
  });

  it("steps back through the panel's screens before closing", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    el.openConnectors();
    await flush();
    byText(el, "Add a connector").click();
    q(el, ".panel-view").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(true);
  });

  it("carries its rules in the built-in sheet, so a host's sheet still comes last", () => {
    const el = chat();
    const host = new CSSStyleSheet();
    el.extraStyles = [host];
    const [builtIn, last] = root(el).adoptedStyleSheets;
    expect(root(el).adoptedStyleSheets).toHaveLength(2);
    expect(last).toBe(host);
    const rules = [...(builtIn?.cssRules ?? [])].map((rule) => rule.cssText).join("\n");
    expect(rules).toContain(".connector-tools-head");
  });
});

describe("<ag-ui-chat>'s cards for a connector's tool calls", () => {
  const OTHER_START = {
    type: "TOOL_CALL_START",
    toolCallId: "call-2",
    toolCallName: "lookup_order",
    parentMessageId: "m-1",
  };

  /** One call over the wire, from the given start to its result. */
  function call(start: Record<string, unknown>): Record<string, unknown>[] {
    const id = start["toolCallId"];
    return [
      start,
      { type: "TOOL_CALL_ARGS", toolCallId: id, delta: '{"query": "bugs"}' },
      { type: "TOOL_CALL_END", toolCallId: id },
      { type: "TOOL_CALL_RESULT", messageId: `result-${id}`, toolCallId: id, content: "3 found" },
    ];
  }

  function view(messageId: string, serverId: string): Record<string, unknown> {
    return {
      type: "ACTIVITY_SNAPSHOT",
      messageId,
      activityType: "mcp-apps",
      content: {
        resourceUri: "ui://board/view.html",
        toolInput: { query: "bugs" },
        result: { content: [{ type: "text", text: "3 found" }] },
        serverId,
        serverHash: serverId,
      },
    };
  }

  function provenance(el: Element, tool: string): string | null | undefined {
    const card = q(el, `.tool-call[data-tool-name="${tool}"]`);
    return card.querySelector(".connector-provenance")?.textContent;
  }

  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    seen = [];
    rows = [];
    streamed = [];
    install();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("names the connector, its host and that it is yours, on that call's card alone", async () => {
    streamed = [...call(recorded.toolCallStart), ...call(OTHER_START)];
    const el = chat();
    await el.sendMessage("Find my bugs");
    await flush();
    expect(provenance(el, "linear_search")).toBe("From Linear (mcp.linear.app), your connector");
    expect(provenance(el, "lookup_order")).toBeUndefined();
  });

  it("names it again when the conversation is read back", async () => {
    streamed = call(recorded.toolCallStart);
    const el = chat();
    await el.sendMessage("Find my bugs");
    await flush();
    el.remove();
    const again = chat();
    await flush();
    expect(provenance(again, "linear_search")).toBe("From Linear (mcp.linear.app), your connector");
  });

  it("shows a connector's MCP App view as one line, and frames any other server's", async () => {
    FakeIntersectionObserver.install();
    streamed = [
      ...call(recorded.toolCallStart),
      view("v-1", `connector-${recorded.toolCallStart.metadata.connector.id}`),
      ...call(OTHER_START),
      view("v-2", "sales"),
    ];
    const el = chat();
    registerMcpApps(el, { url: "/agent/mcp-apps/" });
    await el.sendMessage("Show the board");
    await flush();
    expect(root(el).querySelectorAll(".mcp-app-view")).toHaveLength(1);
    const notices = [...root(el).querySelectorAll(".run-notice--mcp-app")];
    expect(notices.map((notice) => notice.textContent)).toEqual([
      expect.stringContaining(DEFAULT_UI_STRINGS.connectorViewWithheld),
    ]);
  });
});
