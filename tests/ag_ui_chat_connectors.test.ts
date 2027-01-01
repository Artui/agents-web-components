import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONNECTOR_AUTHORIZED_MESSAGE,
  CONNECTORS_CHANGED_CUSTOM_NAME,
  CUSTOM_AGENT_EVENT,
  ELEMENT_TAG,
  OPEN_EDITOR_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { registerMcpApps } from "../src/mcp_apps.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import STATES from "./fixtures/connector_states.json";
import VIEWS from "./fixtures/connector_views.json";
import recorded from "./fixtures/connectors.json";
import unconnected from "./fixtures/connectors_need_connect.json";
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
/** The first run's RUN_FINISHED in place of the plain one, such as an interrupt; a resume run ends plainly. */
let finish: Record<string, unknown> | null;
/** Answers a PUT in place of the reviewed entry. */
let onPut: ((body: { name: string; tools: Record<string, unknown>[] }) => Promise<Response>) | null;
/** Answers a test in place of the first test. */
let onTest: { status: number; body: unknown } | null;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The connectors editor and the agent on `fetch`, answering as django-ag-ui 0.94.0 does. */
function install(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
      seen.push({ url, method, headers: new Headers(init.headers), body });
      if (url === "/agent/") {
        const finished = { type: "RUN_FINISHED", threadId: "t1", runId: "r1" };
        const resumed = Array.isArray(body?.resume) && body.resume.length > 0;
        const frames = [
          { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
          ...(resumed ? [] : streamed),
          resumed ? finished : (finish ?? finished),
        ]
          .map((event) => `data: ${JSON.stringify(event)}\n\n`)
          .join("");
        return new Response(frames, { headers: { "Content-Type": "text/event-stream" } });
      }
      if (url === `${URL_BASE}available/` && method === "GET") {
        return json(200, { connectors: rows });
      }
      if (url === URL_BASE && method === "GET") {
        return json(200, { connectors: rows.filter((one) => one["editable"] !== false) });
      }
      if (url === URL_BASE && method === "POST") {
        rows = [{ ...A.created.body, name: body.name, url: body.url }];
        return json(201, rows[0]);
      }
      if (url.endsWith("/test/")) {
        return onTest === null ? json(200, A.firstTest.body) : json(onTest.status, onTest.body);
      }
      if (method === "PUT" && onPut !== null) {
        return onPut(body);
      }
      if (method === "PUT") {
        rows = [A.reviewed.body];
        return json(200, A.reviewed.body);
      }
      return json(404, { error: "not found" });
    }),
  );
  finish = null;
  onPut = null;
  onTest = null;
  popup = { location: { href: "" }, close: () => undefined };
  vi.spyOn(window, "open").mockImplementation(() => popup as unknown as Window);
}

async function flush(): Promise<void> {
  // A panel loads its chunk on first open; the first load in a file outlasts the microtasks below.
  await vi.dynamicImportSettled();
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
    expect(seen.find((one) => one.url === `${URL_BASE}available/`)?.headers.get("X-Tenant")).toBe(
      "t1",
    );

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
    const lists = (): number => seen.filter((one) => one.url === `${URL_BASE}available/`).length;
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

  it("drops a sign-out's answer that lands once the page has changed its user", async () => {
    rows = [{ ...A.reviewed.body, authorized: true }];
    const el = chat({ "data-connectors-url": URL_BASE, "user-key": "ada" });
    el.openConnectors();
    await flush();
    q<HTMLButtonElement>(el, ".skill-row-open").click();
    await flush();
    const real = globalThis.fetch;
    let answer = (_: Response): void => {};
    vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) =>
      init.method === "DELETE"
        ? new Promise<Response>((resolve) => {
            answer = resolve;
          })
        : real(url, init),
    );
    q<HTMLButtonElement>(el, "[part~='connector-sign-out']").click();
    el.setAttribute("user-key", "grace");
    await flush();
    el.openConnectors();
    await flush();
    q<HTMLButtonElement>(el, ".skill-row-open").click();
    await flush();
    const footer = (): string => q(el, ".panel-view-footer").textContent ?? "";
    const shown = footer();
    expect(shown).toContain("Sign out");
    answer(new Response(null, { status: 204 }));
    await flush();
    expect(footer()).toBe(shown);
    expect(q(el, ".panel-view-status").textContent).toBe("");
    const out = q(el, "[part~='connector-sign-out']");
    expect(out.getAttribute("aria-disabled")).toBe("false");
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

  it("splices its rules into the built-in sheet once it loads, so a host's sheet still comes last", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    const host = new CSSStyleSheet();
    el.extraStyles = [host];
    const text = () =>
      [...(root(el).adoptedStyleSheets[0]?.cssRules ?? [])].map((rule) => rule.cssText).join("\n");
    expect(text()).not.toContain(".connector-tools-head");
    el.openConnectors();
    await flush();
    const [builtIn, last] = root(el).adoptedStyleSheets;
    expect(root(el).adoptedStyleSheets).toHaveLength(2);
    expect(last).toBe(host);
    expect(builtIn).toBeDefined();
    expect(text()).toContain(".connector-tools-head");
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
    expect(provenance(el, recorded.toolCallStart.toolCallName)).toBe(
      "From Linear (mcp.linear.app), your connector",
    );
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
    expect(provenance(again, recorded.toolCallStart.toolCallName)).toBe(
      "From Linear (mcp.linear.app), your connector",
    );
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

describe("<ag-ui-chat>'s approval card for a connector's call", () => {
  const LISTED = A.list.body.connectors[0] as Record<string, unknown> & {
    approvedTools: { name: string; schemaHash: string }[];
  };
  const CONNECTOR = recorded.toolCallStart.metadata;

  /** A gated call to each named tool over the wire, the run finishing on the recorded interrupt. */
  function gate(...names: string[]): void {
    const template = recorded.approvalFinished.outcome.interrupts[0] as Record<string, unknown>;
    streamed = names.flatMap((name, index) => [
      { ...recorded.toolCallStart, toolCallId: `call-${index + 1}`, toolCallName: name },
      { type: "TOOL_CALL_ARGS", toolCallId: `call-${index + 1}`, delta: "{}" },
      { type: "TOOL_CALL_END", toolCallId: `call-${index + 1}` },
    ]);
    finish = {
      ...recorded.approvalFinished,
      threadId: "t1",
      runId: "r1",
      outcome: {
        type: "interrupt",
        interrupts: names.map((_name, index) => ({
          ...template,
          id: `ask-${index + 1}`,
          toolCallId: `call-${index + 1}`,
        })),
      },
    };
  }

  async function asked(attrs: Record<string, string> = { "data-connectors-url": URL_BASE }) {
    const el = chat(attrs);
    void el.sendMessage("Clean up the board");
    await flush();
    return el;
  }

  function approve(el: Element, tick: boolean, index = 0): void {
    const card = root(el).querySelectorAll(".approval")[index] as HTMLElement;
    const box = card.querySelector<HTMLInputElement>(".approval-always input");
    if (box !== null) {
      box.checked = tick;
    }
    card.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
  }

  function connectorCalls(): Seen[] {
    return seen.filter((one) => one.url.startsWith(URL_BASE));
  }

  function resumes(): number {
    return seen.filter(
      (one) => one.url === "/agent/" && Array.isArray((one.body as never)?.["resume"]),
    ).length;
  }

  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    seen = [];
    rows = [LISTED];
    streamed = [];
    install();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("names the connector under the prompt and offers Always allow by the server's tool name", async () => {
    gate("linear__delete_issue");
    const el = await asked();
    const card = q(el, ".tool-call .approval");
    expect(card.querySelector(".connector-provenance")?.textContent).toBe(
      "From Linear (mcp.linear.app), your connector",
    );
    expect(card.querySelector(".approval-always")?.textContent).toBe("Always allow delete_issue");
    expect(connectorCalls()).toEqual([]);
  });

  it("says shared connector and offers no box for a read-only connector, from the run alone", async () => {
    const { toolCallStart, approvalFinished } = recorded.readOnly;
    streamed = [
      toolCallStart,
      { type: "TOOL_CALL_ARGS", toolCallId: toolCallStart.toolCallId, delta: "{}" },
      { type: "TOOL_CALL_END", toolCallId: toolCallStart.toolCallId },
    ];
    finish = { ...approvalFinished, threadId: "t1", runId: "r1" };
    const el = await asked();
    const card = q(el, ".tool-call");
    expect(card.querySelector(":scope > .connector-provenance")?.textContent).toBe(
      "From Shared wiki (mcp.wiki.example), a shared connector",
    );
    const approval = q(el, ".tool-call .approval");
    expect(approval.querySelector(".connector-provenance")?.textContent).toBe(
      "From Shared wiki (mcp.wiki.example), a shared connector",
    );
    expect(approval.querySelector(".approval-always")).toBeNull();
    expect(approval.querySelector(".approval-always-asks")?.textContent).toBe(
      "Every call to a shared connector asks you first.",
    );
    expect(connectorCalls()).toEqual([]);
  });

  it("offers no box for a tool the run says may not be always allowed", async () => {
    gate("linear__delete_issue");
    const outcome = (finish as { outcome: { interrupts: Record<string, unknown>[] } }).outcome;
    const metadata = { connector: { ...CONNECTOR.connector, canAlwaysAllow: false } };
    outcome.interrupts = [{ ...(outcome.interrupts[0] as object), metadata }];
    const el = await asked();
    const card = q(el, ".tool-call .approval");
    expect(card.querySelector(".approval-always")).toBeNull();
    expect(card.querySelector(".approval-always-asks")?.textContent).toBe(
      "Every call to this tool asks you first.",
    );
    expect(connectorCalls()).toEqual([]);
  });

  it("names the connector with no box when the chat has no connectors URL", async () => {
    gate("linear__delete_issue");
    const el = await asked({});
    expect(q(el, ".approval .connector-provenance")).not.toBeNull();
    expect(root(el).querySelector(".approval-always")).toBeNull();
  });

  it("names the connector with no box when the interrupt names no call it holds", async () => {
    gate("linear__delete_issue");
    const outcome = (finish as { outcome: { interrupts: Record<string, unknown>[] } }).outcome;
    outcome.interrupts = [{ ...(outcome.interrupts[0] as object), toolCallId: "call-elsewhere" }];
    const el = await asked();
    expect(q(el, ".approval .connector-provenance")).not.toBeNull();
    expect(root(el).querySelector(".approval-always")).toBeNull();
  });

  it("writes nothing when the call is approved with the box unticked", async () => {
    gate("linear__delete_issue");
    const el = await asked();
    approve(el, false);
    await flush();
    expect(resumes()).toBe(1);
    expect(connectorCalls()).toEqual([]);
  });

  it("resumes at once, then puts the listed entry back whole with the tool always allowed", async () => {
    gate("linear__delete_issue");
    let release: (response: Response) => void = () => undefined;
    onPut = () => new Promise<Response>((resolve) => (release = resolve));
    const el = await asked();
    approve(el, true);
    await flush();
    expect(resumes()).toBe(1);
    expect(connectorCalls().map((one) => [one.method, one.url])).toEqual([
      ["GET", URL_BASE],
      ["PUT", `${URL_BASE}1/`],
    ]);
    const [search, deleteIssue] = LISTED.approvedTools;
    expect(connectorCalls()[1]?.body).toEqual({
      name: "Linear",
      tools: [
        { ...search, allowed: true, alwaysAllowed: true },
        { ...deleteIssue, allowed: true, alwaysAllowed: true, newAlwaysAllow: true },
      ],
    });
    release(json(200, { ...LISTED, alwaysAllowedTools: ["delete_issue", "search"] }));
    await flush();
    expect(root(el).querySelector(".approval-always input")).not.toBeNull();
    expect(root(el).querySelector(".approval-always-note")).toBeNull();
  });

  it("puts an approved tool that is not allowed back off, and not always allowed", async () => {
    gate("linear__delete_issue");
    const parked = { name: "archive_issue", schemaHash: "parked-hash" };
    rows = [
      {
        ...LISTED,
        approvedTools: [...LISTED.approvedTools, parked],
        allowedTools: ["search", "delete_issue"],
        alwaysAllowedTools: [],
      },
    ];
    const el = await asked();
    approve(el, true);
    await flush();
    const put = connectorCalls().find((one) => one.method === "PUT")?.body as {
      tools: { name: string; allowed: boolean; alwaysAllowed: boolean }[];
    };
    expect(put.tools.find((tool) => tool.name === "archive_issue")).toEqual({
      ...parked,
      allowed: false,
      alwaysAllowed: false,
    });
  });

  it("shows the server's rule in the box's place when the policy refuses", async () => {
    gate("linear__delete_issue");
    onPut = async () => json(A.alwaysRefused.status, A.alwaysRefused.body);
    const el = await asked();
    approve(el, true);
    await flush();
    expect(resumes()).toBe(1);
    expect(q(el, ".approval-always-note").textContent).toBe(A.alwaysRefused.body.error);
    expect(root(el).querySelector(".approval-always")).toBeNull();
  });

  it("says which was ticked where it is stored already, its always-allow having ended", async () => {
    gate("linear__search");
    rows = STATES.answers.endedList.body.connectors;
    const el = await asked();
    approve(el, true);
    await flush();
    expect(connectorCalls().find((one) => one.method === "PUT")?.body).toEqual(STATES.renewal);
  });

  it.each([
    ["a tool the server no longer lists", STATES.answers.renewedNotListed],
    ["a person who is not signed in themselves", STATES.answers.neverSignedInTest],
  ])("never reads a 409 as saved: %s", async (_, answer) => {
    gate("linear__search");
    onPut = async () => json(answer.status, answer.body);
    const el = await asked();
    approve(el, true);
    await flush();
    expect(q(el, ".approval-always-note").textContent).toBe(
      "Always allow search was not saved, so it will ask again next time.",
    );
    expect(root(el).querySelector(".approval-always")).toBeNull();
  });

  it("shows the failure line when the write is answered with anything else", async () => {
    gate("linear__delete_issue");
    onPut = async () => json(A.notFound.status, A.notFound.body);
    const el = await asked();
    approve(el, true);
    await flush();
    expect(q(el, ".approval-always-note").textContent).toBe(
      "Always allow delete_issue was not saved, so it will ask again next time.",
    );
  });

  it.each([
    ["the connector is not listed", "linear__delete_issue", [] as unknown[]],
    ["the list is refused", "linear__delete_issue", null],
    [
      "the tool is allowed but not one the connector approved",
      "linear__delete_issue",
      [{ ...LISTED, approvedTools: LISTED.approvedTools.slice(0, 1) }],
    ],
    [
      "the name carries no prefix, so the whole name is no approved tool",
      "linear_search",
      [LISTED],
    ],
    [
      "the tool is approved but not allowed",
      "linear__delete_issue",
      [{ ...LISTED, allowedTools: ["search"] }],
    ],
  ])("fails without a write when %s", async (_case, name, listed) => {
    gate(name);
    rows = (listed ?? []) as Record<string, unknown>[];
    const el = await asked();
    if (listed === null) {
      // Refuse the connectors list itself, not whichever request comes next: the
      // run resumes while the panel's chunk is still loading.
      const served = vi.mocked(fetch).getMockImplementation();
      vi.mocked(fetch).mockImplementation(async (url, init) => {
        if (!String(url).startsWith(URL_BASE)) {
          return (served as typeof fetch)(url, init);
        }
        seen.push({
          url: String(url),
          method: init?.method ?? "GET",
          headers: new Headers(),
          body: null,
        });
        return json(401, A.unauthenticated.body);
      });
    }
    approve(el, true);
    await flush();
    expect(connectorCalls().map((one) => one.method)).toEqual(["GET"]);
    expect(q(el, ".approval-always-note").textContent).toMatch(/was not saved/);
  });

  it("writes two ticked cards of one connector in turn, so the second keeps the first's tool", async () => {
    rows = [{ ...LISTED, alwaysAllowedTools: [] }];
    gate("linear__search", "linear__delete_issue");
    onPut = async (body) => {
      const always = body.tools.filter((tool) => tool["alwaysAllowed"]).map((tool) => tool["name"]);
      rows = [{ ...(rows[0] as object), alwaysAllowedTools: always }];
      return json(200, rows[0]);
    };
    const el = await asked();
    approve(el, true, 0);
    approve(el, true, 1);
    await flush();
    expect(connectorCalls().map((one) => one.method)).toEqual(["GET", "PUT", "GET", "PUT"]);
    expect((rows[0] as { alwaysAllowedTools: string[] }).alwaysAllowedTools).toEqual([
      "search",
      "delete_issue",
    ]);
  });

  it("keeps writing after one write rejects, so the next card still saves", async () => {
    gate("linear__search", "linear__delete_issue");
    const lone = "\ud800";
    const first = (finish as never as { outcome: { interrupts: Record<string, unknown>[] } })
      .outcome.interrupts[0] as { metadata: Record<string, unknown> };
    first.metadata = { ...first.metadata, connector: { ...CONNECTOR.connector, id: lone } };
    rows = [
      { ...LISTED, id: lone },
      { ...LISTED, alwaysAllowedTools: [] },
    ];
    const el = await asked();
    approve(el, true, 0);
    approve(el, true, 1);
    await flush();
    expect(connectorCalls().map((one) => one.method)).toEqual(["GET", "GET", "PUT"]);
    expect(q(el, ".approval-always-note").textContent).toMatch(/search was not saved/);
    expect(root(el).querySelectorAll(".approval-always-note")).toHaveLength(1);
  });

  it("says why a connector may not be used, which a save answers with a 409 of only a reason", async () => {
    gate("linear__delete_issue");
    const { status, body } = STATES.answers.unavailableTurnedOn;
    onPut = async () => json(status, body);
    const el = await asked();
    approve(el, true);
    await flush();
    expect(q(el, ".approval-always-note").textContent).toBe(body.error);
  });

  it.each([
    ["a changed tool", { error: "search changed since its test.", field: "tools" }],
    ["a sign-in that is gone", { error: "Sign in again.", status: "needs_sign_in" }],
  ])("calls a 409 about %s a failure, as before", async (_, body) => {
    gate("linear__delete_issue");
    onPut = async () => json(409, body);
    const el = await asked();
    approve(el, true);
    await flush();
    expect(q(el, ".approval-always-note").textContent).toBe(
      "Always allow delete_issue was not saved, so it will ask again next time.",
    );
  });

  it("calls a 403 that is not the policy's JSON a failure, not a refusal", async () => {
    gate("linear__delete_issue");
    onPut = async () =>
      new Response("<h1>CSRF verification failed</h1>", {
        status: 403,
        headers: { "Content-Type": "text/html" },
      });
    const el = await asked();
    approve(el, true);
    await flush();
    expect(q(el, ".approval-always-note").textContent).toBe(
      "Always allow delete_issue was not saved, so it will ask again next time.",
    );
  });

  it("reloads the chat's open connectors list once saved, and not after a refusal", async () => {
    gate("linear__delete_issue", "linear__search");
    rows = [{ ...LISTED, alwaysAllowedTools: [] }];
    let refuse = false;
    onPut = async () =>
      refuse ? json(A.alwaysRefused.status, A.alwaysRefused.body) : json(200, rows[0]);
    const el = await asked();
    el.openConnectors();
    await flush();
    const lists = (): number => connectorCalls().filter((one) => one.method === "GET").length;
    expect(lists()).toBe(1);
    approve(el, true, 0);
    await flush();
    expect(lists()).toBe(3);
    refuse = true;
    approve(el, true, 1);
    await flush();
    expect(lists()).toBe(4);
  });

  it("carries the recorded connector on the interrupt it reads", () => {
    expect(recorded.approvalFinished.outcome.interrupts[0]?.metadata.connector).toEqual(
      CONNECTOR.connector,
    );
  });
});

describe("<ag-ui-chat>'s connect row", () => {
  const NEED = unconnected.needConnect;

  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    seen = [];
    rows = A.available.body.connectors as Record<string, unknown>[];
    streamed = [NEED];
    install();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function connectRows(el: Element): HTMLElement[] {
    return [...root(el).querySelectorAll<HTMLElement>('[part~="connector-connect"]')];
  }

  function ids(el: Element): (string | undefined)[] {
    return connectRows(el).map((row) => row.dataset["connectorId"]);
  }

  function connectOn(el: Element, id: string): HTMLButtonElement {
    const row = connectRows(el).find((one) => one.dataset["connectorId"] === id);
    return row?.querySelector("button") as HTMLButtonElement;
  }

  function signedIn(id: string): void {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { ...recorded.pages.callbackOk.message, id },
        origin: location.origin,
        source: popup as unknown as MessageEventSource,
      }),
    );
  }

  it("draws a row per connector inside the answer, and forwards the event to the page", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    const heard: unknown[] = [];
    el.addEventListener(CUSTOM_AGENT_EVENT, (event) => {
      heard.push((event as CustomEvent<{ name: string }>).detail.name);
    });
    await el.sendMessage("What is on my calendar?");
    await flush();
    expect(ids(el)).toEqual(["7", "6", "2"]);
    expect(connectRows(el).every((row) => row.closest(".answer") !== null)).toBe(true);
    expect(connectRows(el)[0]?.getAttribute("role")).toBe("status");
    expect(heard).toEqual([NEED.name]);
  });

  it("opens the panel on a read-only connector's screen from its Connect", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "7").click();
    await flush();
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(true);
    expect(q(el, ".panel-view-title").textContent).toBe("Calendar");
    expect(q(el, '[part~="connector-action"]').textContent).toBe("Connect");
  });

  it("opens the panel on an editable connector's screen from its Connect", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "2").click();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Down");
  });

  it("stays on the list for an id the list does not hold, and jumps only on the first load", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    el.openConnectors("99");
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
    el.openConnectors("7");
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Calendar");
    q<HTMLButtonElement>(el, ".header-btn--back").click();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
    streamed = [recorded.connectorsChanged];
    await el.sendMessage("Rename it");
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
  });

  it("does nothing on openConnectors(id) without a connectors URL", async () => {
    const el = chat();
    el.openConnectors("7");
    await flush();
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(false);
  });

  it("clears a read-only connector's row when the viewer signs in to it", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "7").click();
    await flush();
    q<HTMLButtonElement>(el, '[part~="connector-action"]').click();
    await flush();
    signedIn("7");
    await flush();
    expect(ids(el)).toEqual(["6", "2"]);
  });

  it("clears every run's row of a connector when the viewer signs in to it", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    await el.sendMessage("And tomorrow?");
    await flush();
    expect(ids(el)).toEqual(["7", "6", "2", "7", "6", "2"]);
    connectOn(el, "2").click();
    await flush();
    byText(el, "Connect").click();
    await flush();
    signedIn("2");
    await flush();
    expect(ids(el)).toEqual(["7", "6", "7", "6"]);
  });

  it("clears an editable connector's row when the viewer signs in to it", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "2").click();
    await flush();
    byText(el, "Connect").click();
    await flush();
    signedIn("2");
    await flush();
    expect(ids(el)).toEqual(["7", "6"]);
  });

  it("clears a row when the viewer signs in again to a connector whose credential was gone", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    rows = rows.map((one) => (one["id"] === "2" ? { ...one, authorized: true } : one));
    onTest = VIEWS.needsSignInTest;
    const shut = { ...popup, closed: false };
    vi.spyOn(window, "open").mockImplementation(() => shut as unknown as Window);
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "2").click();
    await flush();
    byText(el, "Connect").click();
    await flush();
    expect(q(el, ".panel-view-title").textContent).toBe("Connect Down");
    expect(ids(el)).toEqual(["7", "6", "2"]);
    onTest = null;
    shut.closed = true;
    vi.advanceTimersByTime(500);
    await flush();
    vi.useRealTimers();
    expect(q(el, ".panel-view-title").textContent).toBe("Down");
    expect(ids(el)).toEqual(["7", "6"]);
  });

  it.each([
    ["the server is down", { status: 502, body: { error: "x", status: "unreachable" } }],
    ["the URL policy refuses it", { status: 422, body: { error: "x", status: "refused" } }],
  ])("keeps the row of a Sign in again where %s", async (_, reply) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    rows = rows.map((one) => (one["id"] === "2" ? { ...one, authorized: true } : one));
    onTest = VIEWS.needsSignInTest;
    const shut = { ...popup, closed: false };
    vi.spyOn(window, "open").mockImplementation(() => shut as unknown as Window);
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "2").click();
    await flush();
    byText(el, "Connect").click();
    await flush();
    onTest = reply;
    shut.closed = true;
    vi.advanceTimersByTime(500);
    await flush();
    vi.useRealTimers();
    expect(ids(el)).toEqual(["7", "6", "2"]);
  });

  it.each([
    ["it still needs a sign-in", VIEWS.needsSignInTest],
    ["the server is down", { status: 502, body: { error: "x", status: "unreachable" } }],
    ["the URL policy refuses it", { status: 422, body: { error: "x", status: "refused" } }],
  ])("keeps the row where the popup reports success and %s", async (_, reply) => {
    rows = rows.map((one) => (one["id"] === "2" ? { ...one, authorized: true } : one));
    onTest = VIEWS.needsSignInTest;
    const open = { ...popup, closed: false };
    vi.spyOn(window, "open").mockImplementation(() => open as unknown as Window);
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "2").click();
    await flush();
    byText(el, "Connect").click();
    await flush();
    onTest = reply;
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: CONNECTOR_AUTHORIZED_MESSAGE, id: "2", ok: true },
        origin: location.origin,
        source: open as unknown as MessageEventSource,
      }),
    );
    await flush();
    expect(ids(el)).toEqual(["7", "6", "2"]);
  });

  it("offers Connect to an editor of a shared connector", async () => {
    streamed = [
      {
        type: "CUSTOM",
        name: NEED.name,
        value: {
          connectors: [{ id: "1", name: "A", host: "a", editable: true, sharedCredential: true }],
        },
      },
    ];
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("Hello");
    await flush();
    expect(connectOn(el, "1").textContent).toBe("Connect");
  });

  it("draws nothing for a connectors object, and still hands the event to the page", async () => {
    streamed = [{ type: "CUSTOM", name: NEED.name, value: { connectors: {} } }];
    const el = chat({ "data-connectors-url": URL_BASE });
    const heard: unknown[] = [];
    el.addEventListener(CUSTOM_AGENT_EVENT, (event) => {
      heard.push((event as CustomEvent<{ name: string }>).detail.name);
    });
    await el.sendMessage("Hello");
    await flush();
    expect(ids(el)).toEqual([]);
    expect(heard).toEqual([NEED.name]);
  });

  it("clears the row a connectors_changed names, and no other", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    streamed = [recorded.connectorsChanged];
    await el.sendMessage("Fix the calendar");
    await flush();
    expect(recorded.connectorsChanged.value.id).toBe("7");
    expect(ids(el)).toEqual(["6", "2"]);
  });

  it("shows no row in a reopened thread", async () => {
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("What is on my calendar?");
    await flush();
    const thread = el.threadId as string;
    expect(ids(el)).toHaveLength(3);
    el.newChat();
    await el.switchThread(thread);
    await flush();
    expect(root(el).textContent).toContain("What is on my calendar?");
    expect(ids(el)).toEqual([]);
  });

  it("hands Connect to the page with the connector's id when editors are external", async () => {
    const el = chat({ "data-connectors-url": URL_BASE, "data-editors": "external" });
    const asked: unknown[] = [];
    el.addEventListener(OPEN_EDITOR_EVENT, (event) => {
      asked.push((event as CustomEvent).detail);
    });
    await el.sendMessage("What is on my calendar?");
    await flush();
    connectOn(el, "7").click();
    await flush();
    expect(asked).toEqual([{ editor: "connectors", fromConversation: false, connectorId: "7" }]);
    expect(q(el, ".chat").hasAttribute("data-panel-view")).toBe(false);
  });

  it.each([
    ["no value", null],
    ["no list", { connectors: "Calendar" }],
    [
      "entries missing a field",
      {
        connectors: [
          null,
          { name: "A", host: "a.example" },
          { id: "1", host: "a.example" },
          { id: "1", name: "A" },
          { id: 1, name: "A", host: "a.example" },
        ],
      },
    ],
  ])("draws nothing for a payload with %s", async (_label, value) => {
    streamed = [{ type: "CUSTOM", name: NEED.name, value }];
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("Hello");
    await flush();
    expect(ids(el)).toEqual([]);
  });

  it("offers Connect for a connector whose flags are missing", async () => {
    streamed = [
      {
        type: "CUSTOM",
        name: NEED.name,
        value: { connectors: [{ id: "1", name: "A", host: "a" }] },
      },
    ];
    const el = chat({ "data-connectors-url": URL_BASE });
    await el.sendMessage("Hello");
    await flush();
    expect(connectOn(el, "1").textContent).toBe("Connect");
  });
});
