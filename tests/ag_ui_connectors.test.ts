import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiAgents } from "../src/agents/ag_ui_agents.js";
import { defineAgents } from "../src/agents/define_agents.js";
import type { AgentEntry } from "../src/agents/types.js";
import type { AgUiConnectors } from "../src/connectors/ag_ui_connectors.js";
import { DEFAULT_CONNECTORS_STRINGS } from "../src/connectors/connectors_strings.js";
import { defineConnectors } from "../src/connectors/define_connectors.js";
import {
  AGENTS_TAG,
  CONNECTOR_AUTHORIZED_MESSAGE,
  CONNECTORS_CHANGED_CUSTOM_NAME,
  CONNECTORS_TAG,
  CUSTOM_AGENT_EVENT,
  ELEMENT_TAG,
  OPEN_EDITOR_EVENT,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import STATES from "./fixtures/connector_states.json";
import VIEWS from "./fixtures/connector_views.json";
import recorded from "./fixtures/connectors.json";

const URL_BASE = "/c/";
const A = recorded.answers;
const LINEAR = A.created.body;
const REVIEWED = A.reviewed.body;
const OK = recorded.pages.callbackOk.message;
const FAILED = recorded.pages.callbackFailed.message;

const [VIEW_TOOL, PLAIN_TOOL] = VIEWS.viewTest.body.tools;
/** The connector the view answers were recorded against, its tools approved. */
const VIEWED = VIEWS.viewSaved.body;
/** The app-only tool as Save sends it turned on, recorded against django-ag-ui 0.98.0. */
const APP_SAVED = VIEWS.appToolsSavedRequest.tools[2] as Record<string, unknown>;

/** A test's tool with `view` laid over it, under `status`. */
function listed(
  tool: object | undefined,
  view: Record<string, unknown>,
  status = "approved",
): Record<string, unknown> {
  return { ...tool, status, ...view };
}

interface Seen {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
}

type Reply = { readonly status: number; readonly body: unknown };

let seen: Seen[];
let rows: Record<string, unknown>[];
let tests: Map<string, Reply>;
let replies: Map<string, Reply>;
let popups: { location: { href: string }; close: ReturnType<typeof vi.fn>; closed: boolean }[];
let opened: (string | undefined)[];
/** How many requests had gone out when each popup opened. */
let openedAfter: number[];
let blocked: boolean;

function respond(reply: Reply): Response {
  return reply.body === null
    ? new Response(null, { status: reply.status })
    : new Response(JSON.stringify(reply.body), {
        status: reply.status,
        headers: { "Content-Type": "application/json" },
      });
}

function install(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
      seen.push({ url, method, headers: new Headers(init.headers), body });
      const key = `${method} ${url}`;
      const reply = replies.get(key);
      if (reply !== undefined) {
        return respond(reply);
      }
      if (url === "/agents/") {
        return respond({ status: 200, body: { agents: [agentEntry()] } });
      }
      if (key === `GET ${URL_BASE}available/`) {
        return respond({ status: 200, body: { connectors: rows } });
      }
      if (key === `GET ${URL_BASE}`) {
        // The editor's own list never carries a row the caller cannot edit.
        const editable = rows.filter((one) => one?.["editable"] !== false);
        return respond({ status: 200, body: { connectors: editable } });
      }
      if (key === `POST ${URL_BASE}`) {
        const created = { ...LINEAR, id: String(rows.length + 1), name: body.name, url: body.url };
        rows.push(created);
        return respond({ status: 201, body: created });
      }
      const test = /^\/c\/([^/]+)\/test\/$/.exec(url);
      if (test !== null && method === "POST") {
        return respond(tests.get(test[1] as string) ?? A.firstTest);
      }
      if (method === "PUT" || method === "PATCH") {
        return respond({ status: 200, body: { ...REVIEWED, enabled: body.enabled !== false } });
      }
      if (method === "DELETE") {
        return respond({ status: 204, body: null });
      }
      if (url.endsWith("/authorize/") && method === "POST") {
        return respond(A.authorizePosted);
      }
      return respond({ status: 404, body: { error: "not found" } });
    }),
  );
  vi.spyOn(window, "open").mockImplementation((url?: string | URL) => {
    opened.push(url === undefined ? undefined : String(url));
    openedAfter.push(seen.length);
    if (blocked) {
      return null;
    }
    const popup = { location: { href: String(url ?? "") }, close: vi.fn(), closed: false };
    popups.push(popup);
    return popup as unknown as Window;
  });
}

function agentEntry(): AgentEntry {
  return {
    id: "a",
    name: "a",
    description: "a",
    endpoint: "/a/",
    tools_url: null,
    threads_url: null,
    runs_url: null,
    skills_url: null,
    skill_editor_url: "/a/skills/editor/",
    routines_url: "/a/routines/",
    attachments_url: null,
    transcribe_url: null,
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 20; j += 1) {
      await Promise.resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function connectors(attrs: Record<string, string> = { "data-connectors-url": URL_BASE }) {
  const el = document.createElement(CONNECTORS_TAG) as AgUiConnectors;
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return el;
}

async function mounted(attrs?: Record<string, string>): Promise<AgUiConnectors> {
  const el = connectors(attrs);
  document.body.append(el);
  await flush();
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

function all(el: Element, selector: string): HTMLElement[] {
  return [...root(el).querySelectorAll<HTMLElement>(selector)];
}

/** The first button reading `text` that is shown: a question's stay in the tree while it is closed. */
function byText(el: Element, text: string): HTMLButtonElement {
  const found = all(el, "button").find(
    (button) => button.textContent === text && button.closest("[hidden]") === null,
  );
  if (found === undefined) {
    throw new Error(`expected a button "${text}"`);
  }
  return found as HTMLButtonElement;
}

/** Press Remove, and agree to what it asks. */
function removeIt(el: Element): void {
  q<HTMLButtonElement>(el, "[part~='connector-remove']").click();
  q<HTMLButtonElement>(el, "[part~='connector-remove-agree']").click();
}

function title(el: Element): string {
  return q(el, ".panel-view-title").textContent ?? "";
}

function status(el: Element): string {
  return q(el, ".panel-view-status").textContent ?? "";
}

function row(el: Element, name: string): HTMLElement {
  const found = all(el, ".skill-row").find(
    (one) => one.querySelector(".skill-row-name")?.textContent === name,
  );
  if (found === undefined) {
    throw new Error(`expected a row ${name}`);
  }
  return found;
}

function post(data: unknown, origin = location.origin, source: unknown = popups.at(-1)): void {
  window.dispatchEvent(
    new MessageEvent("message", { data, origin, source: source as MessageEventSource }),
  );
}

function entry(overrides: Record<string, unknown>): Record<string, unknown> {
  return { ...LINEAR, ...overrides };
}

function setField(el: Element, key: string, value: string): void {
  const control = q<HTMLInputElement | HTMLSelectElement>(el, `#connector-field-${key}`);
  control.value = value;
  control.dispatchEvent(new Event("change"));
}

async function addConnector(el: Element, name: string, url: string): Promise<void> {
  byText(el, "Add a connector").click();
  setField(el, "name", name);
  setField(el, "url", url);
  byText(el, "Save and connect").click();
  await flush();
}

describe("<ag-ui-connectors>", () => {
  beforeAll(() => {
    defineChat();
    defineAgents();
    defineConnectors();
    defineConnectors();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    seen = [];
    rows = [];
    tests = new Map();
    replies = new Map();
    popups = [];
    opened = [];
    openedAfter = [];
    blocked = false;
    install();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("a test of the tools that is never answered", () => {
    let limits: AbortSignal[] = [];
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    const notices = (el: Element) => all(el, ".connector-notice").map((one) => one.textContent);

    /** A signed in connector whose every test is left unanswered. */
    async function unanswered(): Promise<AgUiConnectors> {
      vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "clearTimeout"] });
      rows = [entry({ id: "1", name: "Linear", authorized: true })];
      limits = [];
      const served = window.fetch;
      vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
        if (url !== "/c/1/test/") {
          return served(url, init);
        }
        limits.push(init?.signal as AbortSignal);
        return new Promise<Response>(() => undefined);
      });
      return mounted();
    }

    it("reads as not reachable in the list after a time limit", async () => {
      const el = await unanswered();
      expect(row(el, "Linear").dataset["status"]).toBe("connected");

      await pass(60_000);

      expect(row(el, "Linear").dataset["status"]).toBe("unreachable");
      expect(limits.map((signal) => signal.aborted)).toEqual([true]);
    });

    it("says so on the connector's screen, where Test again asks anew", async () => {
      const el = await unanswered();
      row(el, "Linear").querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      await flush();
      expect(notices(el)).toContain(DEFAULT_CONNECTORS_STRINGS.connectorTesting);

      await pass(60_000);

      expect(notices(el)).toContain(DEFAULT_CONNECTORS_STRINGS.connectorUnreachableBody);
      expect(notices(el)).not.toContain(DEFAULT_CONNECTORS_STRINGS.connectorTesting);
      const asked = limits.length;
      byText(el, DEFAULT_CONNECTORS_STRINGS.connectorTestAgain).click();
      await flush();
      expect(limits.length).toBe(asked + 1);
      expect(notices(el)).toContain(DEFAULT_CONNECTORS_STRINGS.connectorTesting);
    });
  });

  describe("the list", () => {
    it("alone, with only its URL, lists with no back arrow and every status", async () => {
      rows = [
        entry({ id: "1", name: "Fresh", authorized: true }),
        entry({ id: "2", name: "Unsigned" }),
        entry({ id: "3", name: "Paused", enabled: false, authorized: true }),
        entry({ id: "4", name: "Wiki", authorized: true }),
        entry({ id: "5", name: "Down", authorized: true }),
        { ...REVIEWED, id: "6", name: "Moved" },
        { ...REVIEWED, id: "7", name: "Steady" },
      ];
      tests.set("4", A.refusedTest);
      tests.set("5", A.unreachableTest);
      tests.set("6", A.changedTest);
      tests.set("7", { status: 200, body: { tools: A.changedTest.body.tools, removed: [] } });
      const el = await mounted({ "data-connectors-url": URL_BASE, "data-csrf-token": "tok" });
      expect(title(el)).toBe("Connectors");
      expect(q(el, ".panel-view-sub").textContent).toBe("7");
      expect(q(el, ".header-btn--back").hidden).toBe(true);
      const statuses = all(el, ".skill-row").map((one) => [
        one.dataset["status"],
        one.querySelector(".connector-status")?.textContent,
        one.querySelector(":scope > .skill-editor-btn")?.textContent ?? null,
      ]);
      expect(statuses).toEqual([
        ["connected", "Connected · 0 of 2 tools on", null],
        ["auth", "Needs authorization", "Connect"],
        ["off", "Off", "Turn on"],
        ["refused", "Refused by the URL policy", null],
        ["unreachable", "Not reachable", null],
        ["changed", "Tools changed", "Review"],
        ["changed", "Tools changed", "Review"],
      ]);
      expect(row(el, "Wiki").querySelector(".connector-reason")?.textContent).toBe(
        "Resolves to a private address.",
      );
      expect(row(el, "Paused").className).toBe("skill-row skill-row--off");
      const tested = seen.filter((one) => one.url.endsWith("/test/")).map((one) => one.url);
      expect(tested).toEqual([
        "/c/1/test/",
        "/c/4/test/",
        "/c/5/test/",
        "/c/6/test/",
        "/c/7/test/",
      ]);
      expect(seen.every((one) => one.headers.get("X-CSRFToken") === "tok")).toBe(true);
      expect(seen.find((one) => one.url === "/c/1/test/")?.body).toEqual({});
      expect(seen.find((one) => one.url === "/c/1/test/")?.headers.get("Content-Type")).toBe(
        "application/json",
      );
    });

    it("counts a connected row's tools from the approved snapshot until a test answers", async () => {
      rows = [{ ...REVIEWED, id: "7", name: "Steady" }];
      replies.set("POST /c/7/test/", { status: 200, body: { tools: [], removed: [] } });
      let answer: (value: Response) => void = () => undefined;
      const pending = new Promise<Response>((resolve) => {
        answer = resolve;
      });
      const plain = globalThis.fetch;
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) =>
          url.endsWith("/test/") ? pending : plain(url, init),
        ),
      );
      const el = await mounted();
      expect(q(el, ".connector-status").textContent).toBe("Connected · 2 of 2 tools on");
      answer(respond({ status: 200, body: { tools: A.firstTest.body.tools, removed: [] } }));
      await flush();
      expect(q(el, ".connector-status").textContent).toBe("Tools changed");
    });

    it("draws the empty state, whose Add opens the form", async () => {
      const el = await mounted();
      expect(q(el, ".skill-empty h3").textContent).toBe("No connectors yet");
      expect(root(el).querySelector(".panel-view-footer")?.hasAttribute("hidden")).toBe(true);
      q<HTMLButtonElement>(el, ".skill-empty button").click();
      expect(title(el)).toBe("Add a connector");
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      q<HTMLButtonElement>(el, ".header-btn--new-connector").click();
      expect(title(el)).toBe("Add a connector");
    });

    it("says the list could not be loaded", async () => {
      replies.set(`GET ${URL_BASE}available/`, A.unauthenticated);
      const el = await mounted();
      expect(q(el, ".panel-view-unavailable").textContent).toBe("Connectors could not be loaded.");
    });

    it("treats a request that never answered, or a body without a list, as not loaded", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
      const el = await mounted();
      expect(q(el, ".panel-view-unavailable")).toBeTruthy();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => respond({ status: 200, body: { rows: [] } })),
      );
      el.reload();
      await flush();
      expect(q(el, ".panel-view-unavailable")).toBeTruthy();
    });

    it("drops what a list answers when the payload is malformed, keeping what it can read", async () => {
      rows = [
        null as unknown as Record<string, unknown>,
        { id: 1, name: "x", url: "u" },
        { id: "1", name: 2, url: "u" },
        { id: "1", name: "x", url: 3 },
        {
          id: "9",
          name: "Bare",
          url: "https://bare.example/mcp",
          allowedTools: "all",
          approvedTools: [null, { name: "a" }, { name: "b", schemaHash: "h" }],
          alwaysAllowedTools: [1, "b"],
        },
        { id: "8", name: "Loose", url: "https://loose.example/mcp", approvedTools: "all" },
      ];
      const el = await mounted();
      expect(all(el, ".skill-row")).toHaveLength(2);
      expect(row(el, "Loose").dataset["status"]).toBe("auth");
      expect(row(el, "Bare").querySelector(".skill-row-desc")?.textContent).toBe("");
      expect(row(el, "Bare").dataset["status"]).toBe("auth");
    });

    it("turns an off connector on from its row, and announces a refusal", async () => {
      rows = [entry({ id: "3", name: "Paused", enabled: false })];
      const el = await mounted();
      byText(el, "Turn on").click();
      await flush();
      expect(seen.find((one) => one.method === "PATCH")?.body).toEqual({ enabled: true });
      replies.set("PATCH /c/3/", A.badPatch);
      byText(el, "Turn on").click();
      await flush();
      expect(status(el)).toBe(A.badPatch.body.error);
    });
  });

  describe("adding and connecting", () => {
    it("opens the popup inside the click, then completes on the callback's message alone", async () => {
      const el = await mounted();
      byText(el, "Add a connector").click();
      setField(el, "name", " Linear ");
      setField(el, "url", "https://mcp.linear.app/mcp");
      byText(el, "Save and connect").click();
      expect(opened).toEqual([""]);
      expect(openedAfter).toEqual([seen.findIndex((one) => one.method === "POST")]);
      await flush();
      expect(seen.find((one) => one.method === "POST")?.body).toEqual({
        name: "Linear",
        url: "https://mcp.linear.app/mcp",
      });
      expect(popups[0]?.location.href).toBe("/c/1/authorize/");
      expect(title(el)).toBe("Connect Linear");
      expect(q(el, ".connector-wait h3").textContent).toBe("Waiting for Linear");
      expect(q(el, ".connector-wait [role=alert]").hidden).toBe(true);

      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
      expect(status(el)).toBe("Signed in to Linear; choose its tools");
      const boxes = all(el, ".connector-tool input[type=checkbox]") as HTMLInputElement[];
      expect(boxes.map((box) => box.checked)).toEqual([false, false]);
      expect(all(el, ".connector-ask").every((ask) => ask.hidden)).toBe(true);
      expect(q(el, ".connector-count").textContent).toBe("0 of 2 on");
      expect(all(el, ".connector-tag").map((tag) => tag.textContent)).toEqual(["New", "New"]);
    });

    it("turns all on, sets Always allow where the policy permits, and saves every tool", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post(OK);
      await flush();
      byText(el, "Turn all on").click();
      expect(q(el, ".connector-count").textContent).toBe("2 of 2 on");
      const [search, remove] = all(el, ".connector-tool");
      expect(remove?.querySelector(".connector-locked")?.textContent).toBe("Asks every time");
      expect(remove?.querySelector(".connector-seg")).toBeNull();
      expect(all(el, ".connector-notice").at(-1)?.textContent).toBe(
        DEFAULT_CONNECTORS_STRINGS.connectorAlwaysSomeForbidden,
      );
      const always = search?.querySelectorAll<HTMLButtonElement>(".connector-seg-btn")[1];
      always?.click();
      expect(always?.getAttribute("aria-pressed")).toBe("true");
      search?.querySelectorAll<HTMLButtonElement>(".connector-seg-btn")[0]?.click();
      always?.click();
      byText(el, "Save").click();
      await flush();
      const put = seen.find((one) => one.method === "PUT");
      expect(put?.url).toBe("/c/1/");
      expect(put?.body).toEqual({
        name: "Linear",
        tools: [
          {
            name: "search",
            schemaHash: A.firstTest.body.tools[0]?.schemaHash,
            allowed: true,
            alwaysAllowed: true,
          },
          {
            name: "delete_issue",
            schemaHash: A.firstTest.body.tools[1]?.schemaHash,
            allowed: true,
            alwaysAllowed: false,
          },
        ],
      });
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe("Saved Linear");
    });

    it("never stores Always allow for a tool switched off", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post(OK);
      await flush();
      const [search] = all(el, ".connector-tool");
      const box = search?.querySelector("input") as HTMLInputElement;
      box.checked = true;
      box.dispatchEvent(new Event("change"));
      expect(search?.querySelector<HTMLElement>(".connector-ask")?.hidden).toBe(false);
      search?.querySelectorAll<HTMLButtonElement>(".connector-seg-btn")[1]?.click();
      box.checked = false;
      box.dispatchEvent(new Event("change"));
      expect(search?.className).toContain("connector-tool--off");
      byText(el, "Save").click();
      await flush();
      const put = seen.find((one) => one.method === "PUT")?.body as {
        tools: { allowed: boolean; alwaysAllowed: boolean }[];
      };
      expect(put.tools[0]).toMatchObject({ allowed: false, alwaysAllowed: false });
    });

    it("ignores a message from another origin, even from the popup", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post(OK, "https://evil.example");
      await flush();
      expect(title(el)).toBe("Connect Linear");
      expect(seen.some((one) => one.url.endsWith("/test/"))).toBe(false);
    });

    it("ignores a message on the right origin from a window other than the popup", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post(OK, location.origin, window);
      await flush();
      expect(title(el)).toBe("Connect Linear");
      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
    });

    it("ignores another message type, another connector's id and a body that is not an object", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post({ ...OK, type: "other" });
      post({ ...OK, id: "2" });
      post("ag_ui.connector_authorized");
      post(null);
      await flush();
      expect(title(el)).toBe("Connect Linear");
    });

    it("takes the origin from the URL as the document resolves it, not the page's", async () => {
      replies.set("GET https://api.example/c/available/", {
        status: 200,
        body: { connectors: [] },
      });
      replies.set("POST https://api.example/c/", A.created);
      const el = await mounted({ "data-connectors-url": "https://api.example/c" });
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      expect(popups[0]?.location.href).toBe("https://api.example/c/1/authorize/");
      post(OK, location.origin);
      await flush();
      expect(title(el)).toBe("Connect Linear");
      post(OK, "https://api.example");
      await flush();
      expect(title(el)).toBe("Linear");
    });

    it("leaves the form for the list on Cancel, writing nothing", async () => {
      const el = await mounted();
      byText(el, "Add a connector").click();
      byText(el, "Cancel").click();
      await flush();
      expect(title(el)).toBe("Connectors");
      expect(seen.some((one) => one.method !== "GET")).toBe(false);
    });

    it("stops listening once the wait is cancelled", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      byText(el, "Cancel").click();
      await flush();
      expect(title(el)).toBe("Connectors");
      post(OK);
      await flush();
      expect(title(el)).toBe("Connectors");
      expect(seen.some((one) => one.url.endsWith("/1/test/"))).toBe(false);
    });

    it("says a blocked popup was blocked, completes nothing without one, and opens it again", async () => {
      blocked = true;
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      const line = q(el, ".connector-wait [role=alert]");
      expect(line.hidden).toBe(false);
      expect(line.textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorBlocked);
      post(OK, location.origin, null);
      await flush();
      expect(title(el)).toBe("Connect Linear");
      byText(el, "Open again").click();
      expect(line.hidden).toBe(false);
      blocked = false;
      byText(el, "Open again").click();
      expect(opened.at(-1)).toBe("/c/1/authorize/");
      expect(line.hidden).toBe(true);
      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
    });

    describe("a popup that closes without a message", () => {
      const lists = (): number =>
        seen.filter((one) => one.method === "GET" && one.url === `${URL_BASE}available/`).length;
      const tick = async (): Promise<void> => {
        vi.advanceTimersByTime(500);
        await flush();
      };

      beforeEach(() => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it("reads the list again once it closes, and completes if the connector now reads signed in", async () => {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        const before = lists();
        await tick();
        expect(lists()).toBe(before);
        (rows[0] as Record<string, unknown>)["authorized"] = true;
        (popups[0] as { closed: boolean }).closed = true;
        await tick();
        await tick();
        expect(lists()).toBe(before + 1);
        expect(title(el)).toBe("Linear");
        expect(status(el)).toBe("Signed in to Linear; choose its tools");
      });

      it("keeps waiting while it still reads unauthorized, and reads again each time the page regains focus", async () => {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        const before = lists();
        (popups[0] as { closed: boolean }).closed = true;
        await tick();
        await tick();
        expect(lists()).toBe(before + 1);
        expect(title(el)).toBe("Connect Linear");
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(lists()).toBe(before + 2);
        expect(title(el)).toBe("Connect Linear");
        // Back mid-consent reads unauthorized; the return after Allow still completes.
        (rows[0] as Record<string, unknown>)["authorized"] = true;
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(lists()).toBe(before + 3);
        expect(title(el)).toBe("Linear");
        // Done waiting, a focus asks nothing.
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(lists()).toBe(before + 3);
      });

      it("asks a connector to sign in again by its test, not the list, which already reads it signed in", async () => {
        rows = [VIEWED];
        tests.set("1", VIEWS.needsSignInTest);
        const el = await mounted();
        byText(el, "Connect").click();
        const before = lists();
        (popups[0] as { closed: boolean }).closed = true;
        await tick();
        await tick();
        expect(title(el)).toBe("Connect Linear");
        expect(status(el)).toBe("");
        expect(lists()).toBe(before);
        tests.set("1", VIEWS.viewApproved);
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(title(el)).toBe("Linear");
        expect(status(el)).toBe("Signed in to Linear; choose its tools");
        expect(all(el, ".connector-tools > .connector-tool")).toHaveLength(2);
        expect(seen.filter((one) => one.url === "/c/1/test/")).toHaveLength(3);
      });

      it("watches the popup Open again opens in place of a closed one", async () => {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        (popups[0] as { closed: boolean }).closed = true;
        await tick();
        byText(el, "Open again").click();
        const before = lists();
        window.dispatchEvent(new Event("focus"));
        await tick();
        expect(lists()).toBe(before);
        (rows[0] as Record<string, unknown>)["authorized"] = true;
        (popups[1] as { closed: boolean }).closed = true;
        await tick();
        expect(title(el)).toBe("Linear");
      });

      it("finds nothing when the list cannot be read, or the connector is gone from it", async () => {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        replies.set(`GET ${URL_BASE}available/`, { status: 500, body: null });
        (popups[0] as { closed: boolean }).closed = true;
        await tick();
        expect(title(el)).toBe("Connect Linear");
        replies.set(`GET ${URL_BASE}available/`, { status: 200, body: { connectors: [] } });
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(title(el)).toBe("Connect Linear");
      });

      it("stops watching once the wait is left, and never watches a blocked popup", async () => {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        byText(el, "Cancel").click();
        await flush();
        const before = lists();
        (popups[0] as { closed: boolean }).closed = true;
        await tick();
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(lists()).toBe(before);
        blocked = true;
        await addConnector(el, "Notion", "https://mcp.notion.com/mcp");
        const after = lists();
        await tick();
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(lists()).toBe(after);
        expect(vi.getTimerCount()).toBe(0);
      });

      const ring = (el: Element): number => all(el, ".connector-wait .connector-spinner").length;
      const line = (el: Element): HTMLElement => q(el, ".connector-wait [role=alert]");
      const closeLast = (): void => {
        (popups.at(-1) as { closed: boolean }).closed = true;
      };

      async function connecting(): Promise<AgUiConnectors> {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        return el;
      }

      /** What the callback's channel hears, by hand. */
      function hearChannel(): (data: unknown) => void {
        let say = (_: unknown): void => undefined;
        vi.stubGlobal(
          "BroadcastChannel",
          class {
            close(): void {}
            addEventListener(_: string, listener: (event: unknown) => void): void {
              say = (data) => listener({ data });
            }
          },
        );
        return (data) => say(data);
      }

      it("stops the spinner and says so once the window closed with no sign-in", async () => {
        const el = await connecting();
        expect(ring(el)).toBe(1);
        closeLast();
        await tick();
        expect(ring(el)).toBe(0);
        expect(line(el).hidden).toBe(false);
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorWindowClosed);
        expect(byText(el, "Open again")).toBeDefined();
        expect(byText(el, "Cancel")).toBeDefined();
      });

      it("says it once, and still completes a sign-in that finishes after the popup read closed", async () => {
        const el = await connecting();
        const says = vi.spyOn(line(el), "textContent", "set");
        closeLast();
        await tick();
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(says).toHaveBeenCalledTimes(1);
        (rows[0] as Record<string, unknown>)["authorized"] = true;
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(title(el)).toBe("Linear");
        expect(status(el)).toBe("Signed in to Linear; choose its tools");
      });

      it("starts the spinner again and clears the line on Open again", async () => {
        const el = await connecting();
        closeLast();
        await tick();
        byText(el, "Open again").click();
        expect(ring(el)).toBe(1);
        expect(line(el).hidden).toBe(true);
        closeLast();
        await tick();
        expect(ring(el)).toBe(0);
        expect(line(el).hidden).toBe(false);
      });

      it("says nothing of a closed window for a read that answers after Open again", async () => {
        const el = await connecting();
        closeLast();
        vi.advanceTimersByTime(500);
        byText(el, "Open again").click();
        await flush();
        expect(ring(el)).toBe(1);
        expect(line(el).hidden).toBe(true);
      });

      it("stops the spinner on a reported failure, whose line stays when the window closes", async () => {
        const el = await connecting();
        post(FAILED);
        expect(ring(el)).toBe(0);
        closeLast();
        await tick();
        expect(line(el).textContent).toBe(
          "Linear was not connected. Open again to retry, or cancel.",
        );
        byText(el, "Open again").click();
        expect(ring(el)).toBe(1);
        expect(line(el).hidden).toBe(true);
      });

      it("gives a failure the channel reports after the popup read closed its own line", async () => {
        const say = hearChannel();
        const el = await connecting();
        closeLast();
        await tick();
        say(FAILED);
        expect(line(el).textContent).toBe(
          "Linear was not connected. Open again to retry, or cancel.",
        );
        expect(ring(el)).toBe(0);
      });

      it("claims nothing by a list it cannot read", async () => {
        const el = await connecting();
        replies.set(`GET ${URL_BASE}available/`, { status: 500, body: null });
        closeLast();
        await tick();
        expect(ring(el)).toBe(1);
        expect(line(el).hidden).toBe(true);
        replies.delete(`GET ${URL_BASE}available/`);
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(ring(el)).toBe(0);
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorWindowClosed);
      });

      it("shows no spinner for a blocked popup until Open again opens a window", async () => {
        blocked = true;
        const el = await connecting();
        expect(ring(el)).toBe(0);
        byText(el, "Open again").click();
        expect(ring(el)).toBe(0);
        blocked = false;
        byText(el, "Open again").click();
        expect(ring(el)).toBe(1);
        expect(line(el).hidden).toBe(true);
      });

      it("takes the spinner away when the popup Open again asks for is blocked", async () => {
        const el = await connecting();
        blocked = true;
        byText(el, "Open again").click();
        expect(ring(el)).toBe(0);
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorBlocked);
      });

      it.each([
        ["still open", false],
        ["blocked", true],
      ])("claims no closed window while the popup is %s", async (_, isBlocked) => {
        const say = hearChannel();
        blocked = isBlocked;
        const el = await connecting();
        const before = lists();
        say(OK);
        await flush();
        expect(lists()).toBe(before + 1);
        expect(ring(el)).toBe(isBlocked ? 0 : 1);
        expect(line(el).hidden).toBe(!isBlocked);
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorBlocked);
      });

      const DOWN: Reply = {
        status: 502,
        body: { error: "The server did not list its tools.", status: "unreachable" },
      };
      const REFUSAL: Reply = {
        status: 422,
        body: { error: "Resolves to a private address.", status: "refused" },
      };
      const NOT_CONNECTED = "Linear was not connected. Open again to retry, or cancel.";

      async function signingInAgain(): Promise<AgUiConnectors> {
        rows = [VIEWED];
        tests.set("1", VIEWS.needsSignInTest);
        const el = await mounted();
        byText(el, "Connect").click();
        return el;
      }
      const focus = async (): Promise<void> => {
        window.dispatchEvent(new Event("focus"));
        await flush();
      };
      const testsMade = (): number => seen.filter((one) => one.url === "/c/1/test/").length;

      it.each([
        ["the connector's server is down", DOWN],
        ["our own request fails", { status: 500, body: null }],
      ])("says a Sign in again could not be checked where %s", async (_, reply) => {
        const el = await signingInAgain();
        tests.set("1", reply);
        closeLast();
        await tick();
        expect(title(el)).toBe("Connect Linear");
        expect(status(el)).toBe("");
        expect(ring(el)).toBe(0);
        expect(line(el).hidden).toBe(false);
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
      });

      it("says it once, and completes when the next read finds the tools", async () => {
        const el = await signingInAgain();
        const says = vi.spyOn(line(el), "textContent", "set");
        tests.set("1", DOWN);
        closeLast();
        await tick();
        await focus();
        expect(says).toHaveBeenCalledTimes(1);
        tests.set("1", VIEWS.viewApproved);
        await focus();
        expect(title(el)).toBe("Linear");
        expect(status(el)).toBe("Signed in to Linear; choose its tools");
      });

      it("shows the line of the newest read, unchecked or closed", async () => {
        const el = await signingInAgain();
        tests.set("1", DOWN);
        closeLast();
        await tick();
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
        tests.set("1", VIEWS.needsSignInTest);
        await focus();
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorWindowClosed);
        tests.set("1", DOWN);
        await focus();
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
        expect(title(el)).toBe("Connect Linear");
      });

      describe("with the window still open, its test finding no server", () => {
        it.each([
          ["message", (): void => post(OK)],
          ["channel", (say: (data: unknown) => void): void => say(OK)],
        ])("says at once it could not check what the callback's %s reported", async (_, report) => {
          const say = hearChannel();
          const el = await signingInAgain();
          tests.set("1", DOWN);

          report(say);
          await flush();

          expect(ring(el)).toBe(0);
          expect(line(el).hidden).toBe(false);
          expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
        });

        it("says nothing yet of a check that no report from the callback asked for", async () => {
          const el = await signingInAgain();
          let answer = (_: Response): void => undefined;
          const served = window.fetch;
          vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
            url === "/c/1/test/"
              ? new Promise<Response>((resolve) => (answer = resolve))
              : served(url, init),
          );
          closeLast();
          await tick();

          // The window reads open again by the time the answer lands, and Open again was not pressed.
          (popups.at(-1) as { closed: boolean }).closed = false;
          answer(respond(DOWN));
          await flush();

          expect(ring(el)).toBe(1);
          expect(line(el).hidden).toBe(true);
        });

        it("stays silent for a test that was only a guess, once Open again has a window", async () => {
          const el = await signingInAgain();
          let answer = (_: Response): void => undefined;
          const served = window.fetch;
          vi.stubGlobal("fetch", (url: string, init?: RequestInit) =>
            url === "/c/1/test/"
              ? new Promise<Response>((resolve) => (answer = resolve))
              : served(url, init),
          );
          closeLast();
          await tick();

          byText(el, "Open again").click();
          answer(respond(DOWN));
          await flush();

          expect(ring(el)).toBe(1);
          expect(line(el).hidden).toBe(true);
        });

        it("says nothing for an earlier window's report once Open again is pressed", async () => {
          const el = await signingInAgain();
          tests.set("1", DOWN);

          post(OK);
          byText(el, "Open again").click();
          await flush();

          expect(ring(el)).toBe(1);
          expect(line(el).hidden).toBe(true);
        });
      });

      describe("whose test is never answered", () => {
        let limits: AbortSignal[] = [];

        // Time is the test's to pass, and still moves by itself for what only waits a turn.
        beforeEach(() => {
          vi.useFakeTimers({
            shouldAdvanceTime: true,
            toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"],
          });
        });

        /** Every test from here on is left unanswered. */
        function neverAnswer(): void {
          const served = window.fetch;
          limits = [];
          vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
            if (url !== "/c/1/test/") {
              return served(url, init);
            }
            limits.push(init?.signal as AbortSignal);
            return new Promise<Response>(() => undefined);
          });
        }
        const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

        it("stops the spinner after a time limit and says to open again or cancel", async () => {
          const el = await signingInAgain();
          neverAnswer();
          closeLast();
          await pass(500);

          await pass(50_000);
          expect(ring(el)).toBe(1);
          expect(line(el).hidden).toBe(true);

          await pass(10_000);
          expect(ring(el)).toBe(0);
          expect(line(el).hidden).toBe(false);
          expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
          expect(limits.map((signal) => signal.aborted)).toEqual([true]);
        });

        it("asks again on the next focus, and completes once answered", async () => {
          const el = await signingInAgain();
          const served = window.fetch;
          neverAnswer();
          closeLast();
          await pass(60_500);

          vi.stubGlobal("fetch", served);
          tests.set("1", VIEWS.viewApproved);
          await focus();

          expect(title(el)).toBe("Linear");
        });

        it("says so with the window still open, where the callback reported the sign-in", async () => {
          const el = await signingInAgain();
          neverAnswer();
          post(OK);

          await pass(60_000);

          expect(ring(el)).toBe(0);
          expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
        });

        it("says nothing once Open again has asked for a new window", async () => {
          const el = await signingInAgain();
          neverAnswer();
          post(OK);
          byText(el, "Open again").click();

          await pass(60_000);

          expect(ring(el)).toBe(1);
          expect(line(el).hidden).toBe(true);
        });
      });

      it("keeps a reported failure's line over a read that could not check", async () => {
        const el = await signingInAgain();
        post(FAILED);
        tests.set("1", DOWN);
        closeLast();
        await tick();
        expect(line(el).textContent).toBe(NOT_CONNECTED);
        expect(ring(el)).toBe(0);
      });

      it.each([
        ["still needs a sign-in", VIEWS.needsSignInTest],
        ["cannot be listed", DOWN],
        ["is refused", REFUSAL],
      ])("claims no sign-in for the popup's own message where the test %s", async (_, reply) => {
        const el = await signingInAgain();
        tests.set("1", reply);
        const before = testsMade();
        post(OK);
        await flush();
        expect(testsMade()).toBe(before + 1);
        expect(status(el)).not.toContain("Signed in");
      });

      it("tests once for the message and for the close and the focus that follow it", async () => {
        const el = await signingInAgain();
        const before = testsMade();
        tests.set("1", VIEWS.viewApproved);
        post(OK);
        closeLast();
        vi.advanceTimersByTime(1000);
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(testsMade()).toBe(before + 1);
        expect(status(el)).toBe("Signed in to Linear; choose its tools");
      });

      it("tests once where the channel's report is followed by the close", async () => {
        const say = hearChannel();
        const el = await signingInAgain();
        const before = testsMade();
        tests.set("1", DOWN);
        say(OK);
        closeLast();
        vi.advanceTimersByTime(1000);
        await flush();
        expect(testsMade()).toBe(before + 1);
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
      });

      it("tests again on focus, once the test for the message has answered", async () => {
        const el = await signingInAgain();
        tests.set("1", DOWN);
        post(OK);
        closeLast();
        await tick();
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorUnchecked);
        tests.set("1", VIEWS.viewApproved);
        await focus();
        expect(title(el)).toBe("Linear");
      });

      it("tests for a message that comes while a test of a close is on its way", async () => {
        await signingInAgain();
        const before = testsMade();
        closeLast();
        vi.advanceTimersByTime(1000);
        post(OK);
        await flush();
        expect(testsMade()).toBe(before + 2);
      });

      it("tests for the message of another window opened while a test is on its way", async () => {
        const el = await signingInAgain();
        const before = testsMade();
        post(OK);
        byText(el, "Open again").click();
        post(OK);
        await flush();
        expect(testsMade()).toBe(before + 2);
      });

      it("shows a refused connector's screen with the reason, claiming no sign-in", async () => {
        const el = await signingInAgain();
        tests.set("1", REFUSAL);
        closeLast();
        await tick();
        expect(title(el)).toBe("Linear");
        expect(status(el)).toBe(DEFAULT_CONNECTORS_STRINGS.connectorRefused);
        expect(q(el, ".connector-notice.connector-reason").textContent).toBe(
          "Resolves to a private address.",
        );
        // The wait is over.
        const made = testsMade();
        await focus();
        expect(testsMade()).toBe(made);
      });

      it("completes a plain Connect by the list, its server down or not", async () => {
        tests.set("1", DOWN);
        const el = await connecting();
        (rows[0] as Record<string, unknown>)["authorized"] = true;
        closeLast();
        await tick();
        await tick();
        expect(status(el)).toBe("Signed in to Linear; choose its tools");
      });

      it("stops the spinner of a Sign in again whose test still asks for one", async () => {
        rows = [VIEWED];
        tests.set("1", VIEWS.needsSignInTest);
        const el = await mounted();
        byText(el, "Connect").click();
        closeLast();
        await tick();
        expect(ring(el)).toBe(0);
        expect(line(el).textContent).toBe(DEFAULT_CONNECTORS_STRINGS.connectorWindowClosed);
      });

      /** Whether the heading and the sentence that say a sign-in is under way are hidden. */
      const underWayHidden = (el: Element) =>
        all(el, ".connector-wait h3, .connector-wait h3 + p").map(
          (node) => (node as HTMLElement).hidden,
        );

      it.each([
        [
          "the popup was blocked",
          "connectorBlocked",
          async (): Promise<AgUiConnectors> => {
            blocked = true;
            return connecting();
          },
        ],
        [
          "the window seems closed",
          "connectorWindowClosed",
          async (): Promise<AgUiConnectors> => {
            const el = await connecting();
            expect(underWayHidden(el)).toEqual([false, false]);
            closeLast();
            await tick();
            return el;
          },
        ],
        [
          "the sign-in could not be checked",
          "connectorUnchecked",
          async (): Promise<AgUiConnectors> => {
            const el = await signingInAgain();
            expect(underWayHidden(el)).toEqual([false, false]);
            tests.set("1", DOWN);
            closeLast();
            await tick();
            return el;
          },
        ],
        [
          "the sign-in reported a failure",
          "connectorNotConnected",
          async (): Promise<AgUiConnectors> => {
            const el = await connecting();
            expect(underWayHidden(el)).toEqual([false, false]);
            post(FAILED);
            await flush();
            return el;
          },
        ],
      ] as const)(
        "hides the heading and sentence while %s, until Open again opens a window",
        async (_, key, reach) => {
          const el = await reach();
          expect(line(el).textContent).toBe(
            DEFAULT_CONNECTORS_STRINGS[key].replace("{name}", "Linear"),
          );
          expect(underWayHidden(el)).toEqual([true, true]);
          blocked = true;
          byText(el, "Open again").click();
          expect(underWayHidden(el)).toEqual([true, true]);
          expect(ring(el)).toBe(0);
          blocked = false;
          byText(el, "Open again").click();
          expect(underWayHidden(el)).toEqual([false, false]);
          expect(ring(el)).toBe(1);
        },
      );
    });

    it("signs in by the message alone where no test said the credential is no good", async () => {
      replies.set(`POST ${URL_BASE}`, {
        status: 201,
        body: { ...A.created.body, authorized: true },
      });
      tests.set("1", { status: 502, body: { error: "x", status: "unreachable" } });
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
    });

    it("says a refused sign-in, and keeps waiting for another try", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post(FAILED);
      await flush();
      const line = q(el, ".connector-wait [role=alert]");
      expect(line.hidden).toBe(false);
      expect(line.textContent).toBe("Linear was not connected. Open again to retry, or cancel.");
      byText(el, "Open again").click();
      expect(line.hidden).toBe(true);
      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
    });

    describe("a callback that says it to the opener and on the channel", () => {
      const heard: BroadcastChannel[] = [];
      let channel: { onmessage: (data: unknown) => void; close: () => void };

      beforeEach(() => {
        heard.length = 0;
        vi.stubGlobal(
          "BroadcastChannel",
          class {
            readonly close = vi.fn();
            constructor(readonly name: string) {
              heard.push(this as unknown as BroadcastChannel);
            }
            addEventListener(_: string, listener: (event: unknown) => void): void {
              channel = { onmessage: (data) => listener({ data }), close: this.close };
            }
          },
        );
      });

      it.each(["the opener first", "the channel first"])("signs in once with %s", async (order) => {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        expect(heard.map((one) => one.name)).toEqual([OK.type]);
        (rows[0] as Record<string, unknown>)["authorized"] = true;
        if (order === "the channel first") {
          channel.onmessage(OK);
        }
        post(OK);
        expect(channel.close).toHaveBeenCalledTimes(1);
        await flush();
        expect(title(el)).toBe("Linear");
        expect(seen.filter((one) => one.url === "/c/1/test/")).toHaveLength(1);
      });

      it("says a refused sign-in once, and again after another try", async () => {
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        const line = q(el, ".connector-wait [role=alert]");
        const says = vi.spyOn(line, "textContent", "set");
        post(FAILED);
        channel.onmessage(FAILED);
        expect(says).toHaveBeenCalledTimes(1);
        expect(line.hidden).toBe(false);
        byText(el, "Open again").click();
        expect(line.hidden).toBe(true);
        channel.onmessage(FAILED);
        expect(line.hidden).toBe(false);
        expect(line.textContent).toBe("Linear was not connected. Open again to retry, or cancel.");
        expect(heard).toHaveLength(1);
      });

      it("takes the place of the line that says the popup was blocked", async () => {
        blocked = true;
        const el = await mounted();
        await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
        channel.onmessage(FAILED);
        expect(q(el, ".connector-wait [role=alert]").textContent).toBe(
          "Linear was not connected. Open again to retry, or cancel.",
        );
      });
    });

    it("waits by the opener's message alone where there is no BroadcastChannel", async () => {
      vi.stubGlobal("BroadcastChannel", undefined);
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
    });

    it("waits by the opener's message alone where a BroadcastChannel is refused", async () => {
      vi.stubGlobal(
        "BroadcastChannel",
        class {
          constructor() {
            throw new DOMException("The operation is insecure.", "SecurityError");
          }
        },
      );
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      expect(title(el)).toBe("Connect Linear");
      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
    });

    it("connects from a row and from the connector's screen, opening the page inside the click", async () => {
      rows = [entry({ id: "2", name: "Unsigned" })];
      const el = await mounted();
      byText(el, "Connect").click();
      expect(opened).toEqual(["/c/2/authorize/"]);
      expect(title(el)).toBe("Connect Unsigned");
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(q(el, ".connector-notice").textContent).toBe(
        "Sign in to Unsigned to choose its tools.",
      );
      byText(el, "Connect").click();
      expect(opened.at(-1)).toBe("/c/2/authorize/");
    });

    it("refuses a form with a field missing, and shows each refusal of the server where it belongs", async () => {
      const el = await mounted();
      byText(el, "Add a connector").click();
      byText(el, "Save and connect").click();
      expect(all(el, ".skill-field-error").map((one) => one.hidden)).toEqual([false, false, true]);
      expect(opened).toEqual([]);
      replies.set(`POST ${URL_BASE}`, A.refusedUrl);
      setField(el, "name", "Wiki");
      setField(el, "url", "http://10.0.0.1/mcp");
      byText(el, "Save and connect").click();
      await flush();
      expect(popups[0]?.close).toHaveBeenCalled();
      const url = q(el, "[data-field=url]");
      expect(url.className).toContain("skill-field--bad");
      expect(url.querySelector(".skill-field-error")?.textContent).toBe(A.refusedUrl.body.error);
      expect(q(el, "[data-field=name] .skill-field-error").hidden).toBe(true);
      replies.set(`POST ${URL_BASE}`, A.missingName);
      byText(el, "Save and connect").click();
      await flush();
      expect(q(el, "[data-field=name] .skill-field-error").textContent).toBe(
        A.missingName.body.error,
      );
      replies.set(`POST ${URL_BASE}`, { status: 403, body: { error: "You may not add this." } });
      byText(el, "Save and connect").click();
      await flush();
      expect(q(el, ".skill-form-error").textContent).toBe("You may not add this.");
      expect(q(el, ".skill-form-error").hidden).toBe(false);
      replies.set(`POST ${URL_BASE}`, { status: 500, body: null });
      blocked = true;
      byText(el, "Save and connect").click();
      await flush();
      expect(q(el, ".skill-form-error").textContent).toBe("Could not save. Try again.");
      replies.set(`POST ${URL_BASE}`, { status: 201, body: { id: 5 } });
      byText(el, "Save and connect").click();
      await flush();
      expect(q(el, ".skill-form-error").textContent).toBe("Could not save. Try again.");
    });

    it("fills and locks the URL from a preset, and a token preset asks for it and tests at once", async () => {
      const presets = [
        { name: "Linear", url: "https://mcp.linear.app/mcp" },
        { name: "Sentry", url: "https://mcp.sentry.dev/mcp", token: true },
        { name: 1 },
        null,
      ];
      const el = await mounted({
        "data-connectors-url": URL_BASE,
        "data-connector-presets": JSON.stringify(presets),
      });
      byText(el, "Add a connector").click();
      const select = q<HTMLSelectElement>(el, "#connector-field-preset");
      expect([...select.options].map((option) => option.textContent)).toEqual([
        "Custom server",
        "Linear",
        "Sentry",
      ]);
      setField(el, "preset", "0");
      const url = q<HTMLInputElement>(el, "#connector-field-url");
      expect([url.value, url.readOnly]).toEqual(["https://mcp.linear.app/mcp", true]);
      expect(q(el, "[data-field=url] .skill-field-hint").textContent).toBe("Set by the preset.");
      expect(q(el, "[data-field=token]").hidden).toBe(true);
      setField(el, "preset", "1");
      expect(q(el, "[data-field=token]").hidden).toBe(false);
      byText(el, "Save and test").click();
      expect(q(el, "[data-field=token] .skill-field-error").hidden).toBe(false);
      setField(el, "token", "sk-1");
      byText(el, "Save and test").click();
      await flush();
      expect(opened).toEqual([]);
      expect(seen.find((one) => one.url === "/c/1/authorize/")?.body).toEqual({ token: "sk-1" });
      expect(title(el)).toBe("Sentry");
      expect(seen.at(-1)?.url).toBe("/c/1/test/");
      expect(all(el, ".connector-tool")).toHaveLength(2);
    });

    it("goes back to the custom server from a preset", async () => {
      const el = await mounted({
        "data-connectors-url": URL_BASE,
        "data-connector-presets": '[{"name": "Sentry", "url": "https://s.example", "token": true}]',
      });
      byText(el, "Add a connector").click();
      setField(el, "preset", "0");
      setField(el, "preset", "");
      const url = q<HTMLInputElement>(el, "#connector-field-url");
      expect([url.value, url.readOnly]).toEqual(["", false]);
      expect(q(el, "[data-field=token]").hidden).toBe(true);
      expect(byText(el, "Save and connect")).toBeTruthy();
    });

    it("offers no presets for an attribute that is not a JSON array", async () => {
      for (const raw of ["{", '{"name": "x"}']) {
        const el = await mounted({
          "data-connectors-url": URL_BASE,
          "data-connector-presets": raw,
        });
        byText(el, "Add a connector").click();
        expect(root(el).querySelector("#connector-field-preset")).toBeNull();
        el.remove();
      }
    });

    it("lands on the connector's screen with the server's refusal when the token is refused", async () => {
      replies.set("POST /c/1/authorize/", { status: 400, body: { error: "Bad token." } });
      const el = await mounted({
        "data-connectors-url": URL_BASE,
        "data-connector-presets": '[{"name": "Sentry", "url": "https://s.example", "token": true}]',
      });
      byText(el, "Add a connector").click();
      setField(el, "preset", "0");
      setField(el, "token", "sk-1");
      byText(el, "Save and test").click();
      await flush();
      expect(title(el)).toBe("Sentry");
      expect(status(el)).toBe("Bad token.");
      expect(byText(el, "Connect")).toBeTruthy();
    });
  });

  describe("a connector's screen", () => {
    it("reviews changed tools: new ones off, changed ones on Ask, removed ones listed and left out", async () => {
      rows = [{ ...REVIEWED, id: "6", name: "Moved" }];
      tests.set("6", A.changedTest);
      const el = await mounted();
      byText(el, "Review").click();
      expect(title(el)).toBe("Moved");
      expect(all(el, ".connector-notice")[0]?.textContent).toBe(
        DEFAULT_CONNECTORS_STRINGS.connectorChangedNotice,
      );
      expect(all(el, ".connector-notice")[1]?.textContent).toBe(
        DEFAULT_CONNECTORS_STRINGS.connectorAskNotice,
      );
      const tools = all(el, ".connector-tool");
      expect(
        tools.map((tool) => [tool.dataset["status"], tool.querySelector("input")?.checked]),
      ).toEqual([
        ["changed", true],
        ["new", false],
        [undefined, undefined],
      ]);
      expect(tools.map((tool) => tool.querySelector(".connector-tag")?.textContent)).toEqual([
        "Changed",
        "New",
        "Removed",
      ]);
      const ask = tools[0]?.querySelectorAll(".connector-seg-btn")[0];
      expect(ask?.getAttribute("aria-pressed")).toBe("true");
      byText(el, "Approve changes").click();
      await flush();
      const put = seen.find((one) => one.method === "PUT")?.body as { tools: { name: string }[] };
      expect(put.tools.map((tool) => tool.name)).toEqual(["search", "create_issue"]);
    });

    /** A changed tool beside an unchanged one, both on and always allowed. */
    async function reviewAlwaysAllowed(): Promise<AgUiConnectors> {
      const [search] = A.changedTest.body.tools;
      rows = [entry({ ...REVIEWED, alwaysAllowedTools: ["search", "delete_issue"] })];
      tests.set("1", {
        status: 200,
        body: {
          tools: [search, { ...search, name: "delete_issue", status: "approved" }],
          removed: [],
        },
      });
      const el = await mounted();
      byText(el, "Review").click();
      await flush();
      return el;
    }

    /** Each row's switch, then whether Ask and Always allow are pressed. */
    function choicesDrawn(el: Element): unknown[] {
      return all(el, ".connector-tool").map((tool) => [
        tool.querySelector("input")?.checked,
        ...[...tool.querySelectorAll(".connector-seg-btn")].map((one) =>
          one.getAttribute("aria-pressed"),
        ),
      ]);
    }

    async function choicesSent(el: Element): Promise<unknown[]> {
      byText(el, "Approve changes").click();
      await flush();
      const put = seen.find((one) => one.method === "PUT")?.body as {
        tools: { name: string; allowed: boolean; alwaysAllowed: boolean }[];
      };
      return put.tools.map((tool) => [tool.name, tool.allowed, tool.alwaysAllowed]);
    }

    it("starts a changed tool on Ask, on as it was, and an unchanged one as it was", async () => {
      const el = await reviewAlwaysAllowed();
      expect.soft(choicesDrawn(el)).toEqual([
        [true, "true", "false"],
        [true, "false", "true"],
      ]);
      expect(await choicesSent(el)).toEqual([
        ["search", true, false],
        ["delete_issue", true, true],
      ]);
    });

    it("sends Always allow chosen again on a changed tool", async () => {
      const el = await reviewAlwaysAllowed();
      all(el, ".connector-tool")[0]
        ?.querySelectorAll<HTMLButtonElement>(".connector-seg-btn")[1]
        ?.click();
      expect(choicesDrawn(el)[0]).toEqual([true, "false", "true"]);
      expect((await choicesSent(el))[0]).toEqual(["search", true, true]);
    });

    it.each([
      ["every tool may be always allowed", [true, true], "connectorAskNotice"],
      ["no tool may be", [false, false], "connectorAlwaysForbidden"],
      ["only some may be", [true, false], "connectorAlwaysSomeForbidden"],
      ["the server lists no tools", [], "connectorAskNotice"],
    ] as const)("states the rule on Always allow where %s", async (_, may, key) => {
      const [search] = A.firstTest.body.tools;
      rows = [entry({ ...REVIEWED })];
      tests.set("1", {
        status: 200,
        body: {
          tools: may.map((canAlwaysAllow, at) => ({
            ...search,
            name: `tool_${at}`,
            status: "approved",
            canAlwaysAllow,
          })),
          removed: [],
        },
      });
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      expect(all(el, ".connector-notice").map((one) => one.textContent)).toEqual([
        DEFAULT_CONNECTORS_STRINGS[key],
      ]);
    });

    it("seeds the choices from the listed entry, not a test cached before another view saved", async () => {
      const approved = (always: boolean): Reply => ({
        status: 200,
        body: {
          ...A.firstTest.body,
          tools: A.firstTest.body.tools.map((tool) => ({
            ...tool,
            status: "approved",
            allowed: true,
            alwaysAllowed: always && tool.name === "search",
          })),
        },
      });
      rows = [entry({ ...REVIEWED, alwaysAllowedTools: [] })];
      tests.set("1", approved(false));
      const el = await mounted();
      rows = [entry({ ...REVIEWED, alwaysAllowedTools: ["search"] })];
      // Back to the list, which keeps the test: only a new one tells an older answer from an end.
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      q<HTMLButtonElement>(el, "[part~='back-button']").click();
      await flush();
      tests.set("1", approved(true));
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      byText(el, "Save").click();
      await flush();
      const put = seen.find((one) => one.method === "PUT")?.body as {
        tools: { name: string; alwaysAllowed: boolean }[];
      };
      expect(put.tools.find((tool) => tool.name === "search")?.alwaysAllowed).toBe(true);
    });

    describe("a tool whose always-allow ended", () => {
      const S = STATES.answers;
      const [ENDED] = S.endedList.body.connectors as Record<string, unknown>[];

      type Sent = { name: string; schemaHash: string }[];

      async function opened(test: Reply = S.endedTest): Promise<AgUiConnectors> {
        rows = [{ ...ENDED, alwaysAllowedTools: ["search", "other"] }];
        tests.set("1", test);
        const el = await mounted();
        q<HTMLButtonElement>(el, ".skill-row-open").click();
        await flush();
        return el;
      }

      async function saved(el: Element): Promise<Sent> {
        byText(el, "Save").click();
        await flush();
        const put = seen.find((one) => one.method === "PUT")?.body as { tools: Sent };
        return put.tools;
      }

      const choose = (el: Element, at: number, label: string): void =>
        [...(all(el, ".connector-tool")[at]?.querySelectorAll("button") ?? [])]
          .find((one) => one.textContent === label)
          ?.click();

      it("starts on Ask though it is stored, and saving for another reason does not renew it", async () => {
        const el = await opened();
        expect(choicesDrawn(el)[0]).toEqual([true, "true", "false"]);
        all(el, ".connector-tool")[1]?.querySelector<HTMLInputElement>("input")?.click();
        const [search, other] = await saved(el);
        expect(search).toEqual({
          name: "search",
          schemaHash: S.endedTest.body.tools[0]?.schemaHash,
          allowed: true,
          alwaysAllowed: false,
          viewUri: null,
        });
        expect(other).toMatchObject({ allowed: false, alwaysAllowed: false });
        expect(other).not.toHaveProperty("newAlwaysAllow");
      });

      it("says it is new on that tool alone when the person always allows it again", async () => {
        const [search, other] = S.endedTest.body.tools;
        const el = await opened({
          status: 200,
          body: {
            tools: [
              search,
              { ...other, name: "other", canAlwaysAllow: true, alwaysAllowed: true },
              { ...other, name: "third", canAlwaysAllow: true, alwaysAllowed: false },
            ],
            appTools: [],
            removed: [],
          },
        });
        choose(el, 0, "Always allow");
        choose(el, 2, "Always allow");
        const sent = await saved(el);
        expect(sent.map((one) => "newAlwaysAllow" in one)).toEqual([true, false, false]);
        expect(sent[0]).toMatchObject({ alwaysAllowed: true, newAlwaysAllow: true });
        expect(sent[2]).toMatchObject({ name: "third" });
      });

      it("never says so where it was chosen and taken back, or the tool turned off", async () => {
        for (const undo of [
          (el: Element) => choose(el, 0, "Ask"),
          (el: Element) => all(el, ".connector-tool")[0]?.querySelector("input")?.click(),
        ]) {
          document.body.replaceChildren();
          seen = [];
          const el = await opened();
          choose(el, 0, "Always allow");
          undo(el);
          const [search] = await saved(el);
          expect(search).toMatchObject({ alwaysAllowed: false });
          expect(search).not.toHaveProperty("newAlwaysAllow");
        }
      });

      it.each([
        ["still stands", S.renewedTest as Reply],
        [
          "is not said to have ended, by a test without the key",
          {
            status: 200,
            body: {
              ...S.endedTest.body,
              tools: S.endedTest.body.tools.map(({ alwaysAllowed, ...tool }) => tool),
            },
          },
        ],
      ])("keeps one that %s, and says nothing of it", async (_, test) => {
        const el = await opened(test);
        expect(choicesDrawn(el)[0]).toEqual([true, "false", "true"]);
        const [search] = await saved(el);
        expect(search).toMatchObject({ alwaysAllowed: true });
        expect(search).not.toHaveProperty("newAlwaysAllow");
      });

      it("tests again and shows the server's words when it refuses the renewal", async () => {
        const el = await opened();
        choose(el, 0, "Always allow");
        replies.set("PUT /c/1/", S.renewedNotListed);
        await saved(el);
        expect(title(el)).toBe("Linear");
        expect(status(el)).toBe(S.renewedNotListed.body.error);
        expect(choicesDrawn(el)[0]).toEqual([true, "true", "false"]);
      });
    });

    it("turns a tool off that another view turned off since the cached test", async () => {
      const allOn: Reply = {
        status: 200,
        body: {
          ...A.firstTest.body,
          tools: A.firstTest.body.tools.map((tool) => ({
            ...tool,
            status: "approved",
            allowed: true,
            alwaysAllowed: false,
          })),
        },
      };
      rows = [
        entry({ ...REVIEWED, allowedTools: ["search", "delete_issue"], alwaysAllowedTools: [] }),
      ];
      tests.set("1", allOn);
      const el = await mounted();
      rows = [entry({ ...REVIEWED, allowedTools: ["delete_issue"], alwaysAllowedTools: [] })];
      el.reload();
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      byText(el, "Save").click();
      await flush();
      const put = seen.find((one) => one.method === "PUT")?.body as {
        tools: { name: string; allowed: boolean }[];
      };
      expect(put.tools.find((tool) => tool.name === "search")?.allowed).toBe(false);
      expect(put.tools.find((tool) => tool.name === "delete_issue")?.allowed).toBe(true);
    });

    it("keeps a listed Always allow off where the test says the policy forbids it", async () => {
      const forbidden: Reply = {
        status: 200,
        body: {
          ...A.firstTest.body,
          tools: A.firstTest.body.tools.map((tool) => ({
            ...tool,
            status: "approved",
            allowed: true,
            alwaysAllowed: false,
            canAlwaysAllow: false,
          })),
        },
      };
      rows = [entry({ ...REVIEWED, alwaysAllowedTools: ["search"] })];
      tests.set("1", forbidden);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      byText(el, "Save").click();
      await flush();
      const put = seen.find((one) => one.method === "PUT")?.body as {
        tools: { name: string; alwaysAllowed: boolean }[];
      };
      expect(put.tools.find((tool) => tool.name === "search")?.alwaysAllowed).toBe(false);
    });

    it("tests again, and shows a refusal and a silence", async () => {
      rows = [entry({ id: "4", name: "Wiki", authorized: true })];
      tests.set("4", A.refusedTest);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(q(el, ".connector-reason").textContent).toBe("Resolves to a private address.");
      tests.set("4", A.unreachableTest);
      byText(el, "Test again").click();
      expect(q(el, ".connector-notice").textContent).toBe("Asking the server for its tools...");
      await flush();
      expect(q(el, ".connector-notice").textContent).toBe(
        "The server did not list its tools. Test again later.",
      );
      tests.set("4", { status: 200, body: { tools: [], removed: [] } });
      byText(el, "Test again").click();
      await flush();
      expect(q(el, ".connector-count").textContent).toBe("The server lists no tools.");
      tests.set("4", { status: 200, body: { tools: "none" } });
      byText(el, "Test again").click();
      await flush();
      expect(q(el, ".connector-notice").textContent).toContain("did not list");
      tests.set("4", { status: 200, body: null });
      byText(el, "Test again").click();
      await flush();
      expect(q(el, ".connector-notice").textContent).toContain("did not list");
      tests.set("4", { status: 422, body: { status: "refused" } });
      byText(el, "Test again").click();
      await flush();
      expect(q(el, ".connector-reason").textContent).toBe("");
    });

    it("reads a test's tools leniently, dropping what it cannot name", async () => {
      rows = [entry({ id: "1", name: "Odd", authorized: true })];
      tests.set("1", {
        status: 200,
        body: {
          tools: [null, { name: "a" }, { name: "b", schemaHash: "h", status: "approved" }],
        },
      });
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      const tools = all(el, ".connector-tool");
      expect(tools).toHaveLength(1);
      expect(tools[0]?.querySelector("small")?.textContent).toBe("");
      expect(tools[0]?.querySelector(".connector-tag")).toBeNull();
    });

    it("turns a connector off keeping its sign-in, on again, and removes it", async () => {
      rows = [entry({ id: "1", name: "Linear", authorized: true })];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Turn off").click();
      await flush();
      expect(seen.find((one) => one.method === "PATCH")?.body).toEqual({ enabled: false });
      expect(status(el)).toBe("Linear is off; its sign-in and tools are kept");
      rows = [entry({ id: "1", name: "Linear", authorized: true, enabled: false })];
      el.reload();
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(all(el, ".panel-view-footer button").map((one) => one.textContent)).toEqual([
        "Remove",
        "Turn on",
        "Sign out",
      ]);
      removeIt(el);
      await flush();
      expect(seen.find((one) => one.method === "DELETE")?.url).toBe("/c/1/");
      expect(status(el)).toBe("Removed Linear and signed out of it");
    });

    it("announces a refused save, removal or toggle, in the server's words or its own", async () => {
      rows = [entry({ id: "1", name: "Linear", authorized: true })];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      replies.set("PUT /c/1/", A.alwaysRefused);
      byText(el, "Save").click();
      await flush();
      expect(status(el)).toBe(A.alwaysRefused.body.error);
      replies.set("DELETE /c/1/", A.notFound);
      removeIt(el);
      await flush();
      expect(status(el)).toBe("not found");
      replies.set("PATCH /c/1/", { status: 500, body: null });
      byText(el, "Turn off").click();
      await flush();
      expect(status(el)).toBe("Could not save. Try again.");
      expect(title(el)).toBe("Linear");
    });

    it("drops an answer for a screen left behind", async () => {
      rows = [entry({ id: "1", name: "Linear", authorized: true })];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Test again").click();
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      expect(title(el)).toBe("Connectors");
    });

    it("steps back from the screen to the list with Escape", async () => {
      rows = [entry({ id: "1", name: "Linear", authorized: true })];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(q(el, ".header-btn--back").getAttribute("aria-label")).toBe("Back to the connectors");
      q(el, ".panel-view").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await flush();
      expect(title(el)).toBe("Connectors");
      q(el, ".panel-view").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(title(el)).toBe("Connectors");
    });

    it("takes the server URL's placeholder from the strings, and marks notices and tags as parts", async () => {
      rows = [];
      const el = await mounted();
      el.strings = { connectorUrlPlaceholder: "https://mcp.internal/" };
      await flush();
      q<HTMLButtonElement>(el, ".header-btn--new-connector").click();
      expect(q<HTMLInputElement>(el, 'input[type="url"]').placeholder).toBe(
        "https://mcp.internal/",
      );
      expect(q(el, ".connector-notice").getAttribute("part")).toBe("connector-notice");
    });

    it("leaves a template key it does not know as written", async () => {
      rows = [entry({ id: "2", name: "Unsigned" })];
      const el = await mounted();
      el.strings = { connectorNeedsAuthBody: "Sign in to {name} at {where}." };
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(q(el, ".connector-notice").textContent).toBe("Sign in to Unsigned at {where}.");
    });
  });

  describe("a tool's view and a lost sign-in", () => {
    function tested(): number {
      return seen.filter((one) => one.url === "/c/1/test/").length;
    }

    function rowState(el: Element): (string | null | undefined)[] {
      const one = row(el, VIEWED.name);
      return [
        one.dataset["status"],
        one.querySelector(".connector-status")?.textContent,
        one.querySelector(":scope > .skill-editor-btn")?.textContent ?? null,
      ];
    }

    function notices(el: Element): (string | null)[] {
      return all(el, ".connector-notice").map((one) => one.textContent);
    }

    function put(): unknown {
      return seen.find((one) => one.method === "PUT")?.body;
    }

    it("lists a connector whose server names another view as View changed, with Review", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.viewTest);
      const el = await mounted();
      expect(rowState(el)).toEqual(["view-changed", "View changed", "Review"]);
      byText(el, "Review").click();
      expect(title(el)).toBe("Linear");
      expect(tested()).toBe(1);
    });

    it("lists Tools changed when a tool changed beside a view, and explains both on the screen", async () => {
      rows = [VIEWED];
      tests.set("1", {
        status: 200,
        body: {
          tools: [
            VIEW_TOOL,
            listed(PLAIN_TOOL, { schemaHash: "moved", viewChanged: false }, "changed"),
          ],
          removed: [],
        },
      });
      const el = await mounted();
      expect(rowState(el)).toEqual(["changed", "Tools changed", "Review"]);
      byText(el, "Review").click();
      expect(notices(el).slice(0, 2)).toEqual([
        DEFAULT_CONNECTORS_STRINGS.connectorChangedNotice,
        "This server shows a new app view for some tools. They keep working; their views stay hidden until you approve them.",
      ]);
      expect(all(el, ".connector-tag").map((one) => one.textContent)).toEqual([
        "View changed",
        "Changed",
      ]);
    });

    it("tags a tool whose view changed, explains it, and approves each reviewed view on Save", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.viewTest);
      const el = await mounted();
      byText(el, "Review").click();
      const tools = all(el, ".connector-tools > .connector-tool");
      expect(tools.map((one) => one.querySelector(".connector-tag")?.textContent ?? null)).toEqual([
        "View changed",
        null,
      ]);
      expect(tools[0]?.dataset["status"]).toBe("approved");
      expect(notices(el)[0]).toBe(
        "This server shows a new app view for some tools. They keep working; their views stay hidden until you approve them.",
      );
      byText(el, "Approve changes").click();
      await flush();
      expect(put()).toEqual({
        ...VIEWS.viewSavedRequest,
        tools: [...VIEWS.viewSavedRequest.tools, { ...APP_SAVED, allowed: false }],
      });
      expect(status(el)).toBe("Saved Linear");
    });

    it("sends no viewUri when the test listed none, as a server before views answers", async () => {
      rows = [VIEWED];
      tests.set("1", {
        status: 200,
        body: {
          tools: VIEWS.viewApproved.body.tools.map(({ viewUri, viewChanged, ...tool }) => tool),
          removed: [],
        },
      });
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Save").click();
      await flush();
      const sent = (put() as { tools: Record<string, unknown>[] }).tools;
      expect(sent).toHaveLength(2);
      expect(sent.some((tool) => "viewUri" in tool)).toBe(false);
    });

    it("reads a view leniently: a URI that is not a string is none, and a change not true is none", async () => {
      rows = [VIEWED];
      tests.set("1", {
        status: 200,
        body: {
          tools: [listed(VIEW_TOOL, { viewUri: 5, viewChanged: "yes" })],
          removed: [],
        },
      });
      const el = await mounted();
      expect(rowState(el)[0]).toBe("connected");
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(root(el).querySelector(".connector-tag")).toBeNull();
      byText(el, "Save").click();
      await flush();
      const sent = (put() as { tools: Record<string, unknown>[] }).tools;
      expect(sent[0]?.["viewUri"]).toBeNull();
    });

    it("tests again when Save finds the review stale, announcing the server's words", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.viewTest);
      const el = await mounted();
      byText(el, "Review").click();
      replies.set("PUT /c/1/", VIEWS.staleReview);
      tests.set("1", VIEWS.viewApproved);
      byText(el, "Approve changes").click();
      await flush();
      expect(tested()).toBe(2);
      expect(title(el)).toBe("Linear");
      expect(status(el)).toBe(VIEWS.staleReview.body.error);
      expect(root(el).querySelector(".connector-tools .connector-tag")).toBeNull();
      expect(byText(el, "Save").textContent).toBe("Save");
    });

    it.each([
      ["a policy's 403 on the tools", A.alwaysRefused],
      ["a 409 naming no field", { status: 409, body: { error: "Conflict." } }],
    ])("only announces a refused Save that is no stale review: %s", async (_, refusal) => {
      rows = [VIEWED];
      tests.set("1", VIEWS.viewTest);
      const el = await mounted();
      byText(el, "Review").click();
      replies.set("PUT /c/1/", refusal);
      byText(el, "Approve changes").click();
      await flush();
      expect(status(el)).toBe(refusal.body.error);
      expect(seen.filter((one) => one.method === "PUT")).toHaveLength(1);
      expect(tested()).toBe(1);
    });

    it("lists a connector whose sign-in the server cannot use as Sign in again, whose Connect tests again", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.needsSignInTest);
      const el = await mounted();
      expect(rowState(el)).toEqual(["sign-in", "Sign in again", "Connect"]);
      tests.set("1", VIEWS.viewApproved);
      byText(el, "Connect").click();
      expect(opened.at(-1)).toBe("/c/1/authorize/");
      expect(title(el)).toBe("Connect Linear");
      post(OK);
      await flush();
      expect(title(el)).toBe("Linear");
      expect(status(el)).toBe("Signed in to Linear; choose its tools");
      expect(tested()).toBe(2);
      expect(byText(el, "Save").textContent).toBe("Save");
    });

    describe("a caller the server holds no credential for", () => {
      const needsSignIn = STATES.answers.neverSignedInTest;
      const unsigned = { ...VIEWED, authorized: false };
      /** To the connector's screen and back, which keeps what its test answered. */
      const readAgain = async (el: Element): Promise<void> => {
        q<HTMLButtonElement>(el, ".skill-row-open").click();
        q<HTMLButtonElement>(el, "[part~='back-button']").click();
        await flush();
      };

      it("reads as needing a sign-in, not one again, and is not tested", async () => {
        rows = [unsigned];
        tests.set("1", needsSignIn);
        const el = await mounted();
        expect(rowState(el)).toEqual(["auth", "Needs authorization", "Connect"]);
        q<HTMLButtonElement>(el, ".skill-row-open").click();
        await flush();
        expect(q(el, ".connector-notice").textContent).toBe(
          "Sign in to Linear to choose its tools.",
        );
        expect(tested()).toBe(0);
      });

      it("reads as needing one again while the list is out of date, and one once it is not", async () => {
        rows = [VIEWED];
        tests.set("1", needsSignIn);
        const el = await mounted();
        expect(rowState(el)).toEqual(["sign-in", "Sign in again", "Connect"]);
        rows = [unsigned];
        await readAgain(el);
        expect(rowState(el)).toEqual(["auth", "Needs authorization", "Connect"]);
        q<HTMLButtonElement>(el, ".skill-row-open").click();
        await flush();
        expect(q(el, ".connector-notice").textContent).toBe(
          "Sign in to Linear to choose its tools.",
        );
      });

      it("completes its Connect by the list, not by a test, once the popup is cut off", async () => {
        rows = [VIEWED];
        tests.set("1", needsSignIn);
        const el = await mounted();
        rows = [unsigned];
        await readAgain(el);
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        byText(el, "Connect").click();
        // What a server before 0.136.0 answers for a caller with no credential.
        tests.set("1", A.unreachableTest);
        (popups[0] as { closed: boolean }).closed = true;
        vi.advanceTimersByTime(500);
        await flush();
        vi.useRealTimers();
        expect(title(el)).toBe("Connect Linear");
        expect(tested()).toBe(1);
        rows = [VIEWED];
        tests.set("1", VIEWS.viewApproved);
        window.dispatchEvent(new Event("focus"));
        await flush();
        expect(title(el)).toBe("Linear");
        expect(all(el, ".connector-tools > .connector-tool")).toHaveLength(2);
      });
    });

    it("shows Sign in again on the connector's screen, naming it, with Connect", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.needsSignInTest);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(notices(el)).toEqual(["Sign in to Linear again to choose its tools."]);
      expect(all(el, ".panel-view-footer button").map((one) => one.textContent)).toEqual([
        "Remove",
        "Turn off",
        "Sign out",
        "Test again",
        "Connect",
      ]);
      byText(el, "Connect").click();
      expect(opened.at(-1)).toBe("/c/1/authorize/");
      expect(title(el)).toBe("Connect Linear");
    });

    it("turns the screen and its row to Sign in again when Save finds the sign-in gone", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.viewApproved);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      replies.set("PUT /c/1/", VIEWS.needsSignInTest);
      byText(el, "Save").click();
      await flush();
      expect(notices(el)).toEqual(["Sign in to Linear again to choose its tools."]);
      expect(status(el)).toBe(VIEWS.needsSignInTest.body.error);
      expect(tested()).toBe(1);
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      expect(rowState(el)).toEqual(["sign-in", "Sign in again", "Connect"]);
      expect(tested()).toBe(1);
    });
  });

  describe("the tools a connector's view calls", () => {
    function tested(): number {
      return seen.filter((one) => one.url === "/c/1/test/").length;
    }

    function put(): { tools: Record<string, unknown>[] } {
      return seen.find((one) => one.method === "PUT")?.body as { tools: Record<string, unknown>[] };
    }

    function section(el: Element): HTMLElement | null {
      return root(el).querySelector<HTMLElement>(".connector-app-tools");
    }

    function appSwitch(el: Element): HTMLInputElement {
      return section(el)?.querySelector<HTMLInputElement>(
        "input[type=checkbox]",
      ) as HTMLInputElement;
    }

    it("draws them apart under their own title, each off, asking every time, with no Always allow", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.viewTest);
      const el = await mounted();
      byText(el, "Review").click();
      const box = section(el) as HTMLElement;
      expect(box.querySelector(".connector-app-tools-title")?.textContent).toBe(
        "Used by this connector's view",
      );
      const rowsIn = [...box.querySelectorAll<HTMLElement>(".connector-tool")];
      expect(rowsIn.map((one) => one.querySelector(".connector-tool-name")?.textContent)).toEqual([
        "close_issue",
      ]);
      expect(appSwitch(el).checked).toBe(false);
      expect(appSwitch(el).getAttribute("aria-label")).toBe("close_issue for the view");
      expect(rowsIn[0]?.querySelector(".connector-tag")?.textContent).toBe("New");
      expect(rowsIn[0]?.querySelector(".connector-locked")?.textContent).toBe("Asks every time");
      expect(box.querySelector(".connector-seg")).toBeNull();
      expect(all(el, ".connector-tools > .connector-tool")).toHaveLength(2);
    });

    it("leaves them out of the count and of Turn all on, and out of the row's count", async () => {
      rows = [VIEWS.appToolsSaved.body];
      tests.set("1", VIEWS.appToolsTest);
      const el = await mounted();
      expect(q(el, ".connector-status").textContent).toBe("Connected · 2 of 2 tools on");
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      const sectionBefore = appSwitch(el).checked;
      expect(q(el, ".connector-count").textContent).toBe("2 of 2 on");
      byText(el, "Turn all on").click();
      expect(appSwitch(el).checked).toBe(sectionBefore);
    });

    it("sends every one on Save, off unless turned on, marked app-only with its view", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.appToolsTest);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Save").click();
      await flush();
      expect(put().tools.at(-1)).toEqual({ ...APP_SAVED, allowed: false });
    });

    it("opens one saved off still off, and sends it off again", async () => {
      const saved = VIEWS.appToolsSaved.body;
      const allowedTools = saved.allowedTools.filter((name: string) => name !== "close_issue");
      rows = [{ ...saved, allowedTools }];
      tests.set("1", VIEWS.appToolsApproved);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(appSwitch(el).checked).toBe(false);
      byText(el, "Save").click();
      await flush();
      expect(put().tools.at(-1)?.["allowed"]).toBe(false);
    });

    it("draws a new one off even when its name is allowed, and leaves it out of the row's count", async () => {
      rows = [{ ...VIEWED, allowedTools: [...VIEWED.allowedTools, "close_issue"] }];
      tests.set("1", VIEWS.appToolsTest);
      const el = await mounted();
      expect(q(el, ".connector-status").textContent).toBe("Connected · 2 of 2 tools on");
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(appSwitch(el).checked).toBe(false);
    });

    it("leaves an approved one out of the row's count until a test answers", async () => {
      rows = [VIEWS.appToolsSaved.body];
      const plain = globalThis.fetch;
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string, init?: RequestInit) =>
          url.endsWith("/test/") ? new Promise<Response>(() => undefined) : plain(url, init),
        ),
      );
      const el = await mounted();
      expect(q(el, ".connector-status").textContent).toBe("Connected · 2 of 2 tools on");
    });

    it("sends one turned on as the server approves it", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.appToolsTest);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      appSwitch(el).checked = true;
      appSwitch(el).dispatchEvent(new Event("change"));
      expect(section(el)?.querySelector(".connector-tool--off")).toBeNull();
      byText(el, "Save").click();
      await flush();
      expect(put()).toEqual(VIEWS.appToolsSavedRequest);
      expect(status(el)).toBe("Saved Linear");
    });

    it("starts one the user approved and turned on, on", async () => {
      rows = [VIEWS.appToolsSaved.body];
      tests.set("1", VIEWS.appToolsApproved);
      const el = await mounted();
      expect(rowState(el)[0]).toBe("connected");
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(appSwitch(el).checked).toBe(true);
      expect(section(el)?.querySelector(".connector-tag")).toBeNull();
      byText(el, "Save").click();
      await flush();
      expect(put()).toEqual(VIEWS.appToolsSavedRequest);
    });

    it("lists Tools changed when an approved one changed, and not for a new one", async () => {
      const [app] = VIEWS.appToolsApproved.body.appTools;
      rows = [VIEWS.appToolsSaved.body];
      tests.set("1", {
        status: 200,
        body: { ...VIEWS.appToolsApproved.body, appTools: [{ ...app, status: "changed" }] },
      });
      const el = await mounted();
      expect(rowState(el)).toEqual(["changed", "Tools changed", "Review"]);
      byText(el, "Review").click();
      expect(section(el)?.querySelector(".connector-tag")?.textContent).toBe("Changed");
      expect(appSwitch(el).checked).toBe(true);
      expect(tested()).toBe(1);
    });

    it("draws no section and sends none when the test lists none, as a server before 0.98.0", async () => {
      rows = [VIEWED];
      tests.set("1", {
        status: 200,
        body: { tools: VIEWS.viewApproved.body.tools, removed: [] },
      });
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(section(el)).toBeNull();
      byText(el, "Save").click();
      await flush();
      expect(put().tools.map((tool) => tool["name"])).toEqual(["search_issues", "create_issue"]);
      expect(put().tools.some((tool) => "appOnly" in tool)).toBe(false);
    });

    it("skips an app-only tool with no name or hash, and reads its view leniently", async () => {
      const [app] = VIEWS.appToolsTest.body.appTools;
      rows = [VIEWED];
      tests.set("1", {
        status: 200,
        body: {
          ...VIEWS.appToolsTest.body,
          appTools: [null, { name: "x" }, { ...app, viewUri: 5 }],
        },
      });
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(all(el, ".connector-app-tools .connector-tool")).toHaveLength(1);
      byText(el, "Save").click();
      await flush();
      expect(put().tools.at(-1)).toEqual({ ...APP_SAVED, allowed: false, viewUri: null });
    });

    function rowState(el: Element): (string | null | undefined)[] {
      const one = q(el, ".skill-row");
      return [
        one.dataset["status"],
        one.querySelector(".connector-status")?.textContent,
        one.querySelector(":scope > .skill-editor-btn")?.textContent ?? null,
      ];
    }
  });

  describe("a connector the caller may not edit", () => {
    const AVAILABLE = A.available.body.connectors;

    beforeEach(() => {
      rows = AVAILABLE.map((one) => ({ ...one }));
    });

    function buttons(of: HTMLElement): string[] {
      return [...of.querySelectorAll("button")]
        .filter((one) => !one.classList.contains("skill-row-open"))
        .map((one) => one.textContent ?? "");
    }

    function act(el: Element, name: string): void {
      row(el, name).querySelector<HTMLButtonElement>("[part~=connector-action]")?.click();
    }

    function badges(of: HTMLElement): string[] {
      return [...of.querySelectorAll(":is(.skill-row-meta, .connector-detail-status) > span")].map(
        (one) => one.textContent ?? "",
      );
    }

    function writes(): Seen[] {
      return seen.filter((one) => one.method !== "GET");
    }

    it("lists every row from available/, a read-only one with its state, sign-in and one action", async () => {
      const el = await mounted();
      expect(seen.map((one) => `${one.method} ${one.url}`)).toEqual([`GET ${URL_BASE}available/`]);
      expect(
        all(el, ".skill-row").map((one) => one.querySelector(".skill-row-name")?.textContent),
      ).toEqual(["Down", "Wiki", "Shared wiki", "Team drive", "Team chat", "Calendar"]);
      const wiki = row(el, "Shared wiki");
      expect(wiki.hasAttribute("data-read-only")).toBe(true);
      expect(wiki.dataset["status"]).toBe("connected");
      expect(wiki.querySelector(".skill-row-desc")?.textContent).toBe("mcp.wiki.example");
      expect(badges(wiki)).toEqual(["On", "Connected"]);
      expect(wiki.querySelector(".connector-state")?.getAttribute("part")).toBe("connector-state");
      expect(buttons(wiki)).toEqual(["Sign out"]);
      const calendar = row(el, "Calendar");
      expect(calendar.dataset["status"]).toBe("auth");
      expect(badges(calendar)).toEqual(["On", "Needs authorization"]);
      expect(buttons(calendar)).toEqual(["Connect"]);
      expect(row(el, "Down").hasAttribute("data-read-only")).toBe(false);
    });

    it("offers a member no button on a shared credential, connected or not", async () => {
      const el = await mounted();
      const drive = row(el, "Team drive");
      expect(drive.dataset["status"]).toBe("team");
      expect(badges(drive)).toEqual(["On", "Connected for the team"]);
      expect(buttons(drive)).toEqual([]);
      const chat = row(el, "Team chat");
      expect(chat.dataset["status"]).toBe("team-missing");
      expect(badges(chat)).toEqual(["On", "Not connected: ask an editor"]);
      expect(buttons(chat)).toEqual([]);
      chat.querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      expect(title(el)).toBe("Team chat");
      expect(all(el, ".panel-view-footer button")).toEqual([]);
      const line = q(el, ".connector-detail-status");
      expect(line.dataset["status"]).toBe("team-missing");
      expect(badges(line)).toEqual(["On", "Not connected: ask an editor"]);
      expect(all(el, ".connector-notice").map((one) => one.textContent)).toEqual([
        "No tools are turned on yet.",
      ]);
      expect(all(el, ".connector-tools-head")).toEqual([]);
    });

    it("shows an off read-only row as off, with no toggle", async () => {
      rows = [{ ...(AVAILABLE[5] as object), enabled: false }];
      const el = await mounted();
      const calendar = row(el, "Calendar");
      expect(calendar.className).toContain("skill-row--off");
      expect(calendar.dataset["enabled"]).toBe("false");
      expect(badges(calendar)).toEqual(["Off", "Needs authorization"]);
      expect(buttons(calendar)).toEqual(["Connect"]);
      calendar.querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      expect(badges(q(el, ".connector-detail-status"))).toEqual(["Off", "Needs authorization"]);
    });

    it("connects, then signs out, and writes nothing to the connector itself", async () => {
      const el = await mounted();
      act(el, "Calendar");
      expect(opened).toEqual([`${URL_BASE}7/authorize/`]);
      expect(title(el)).toBe("Connect Calendar");
      post({ ...OK, id: "7" });
      await flush();
      expect(title(el)).toBe("Calendar");
      expect(status(el)).toBe("Signed in to Calendar");
      expect(all(el, ".panel-view-footer button").map((one) => one.textContent)).toEqual([
        "Sign out",
      ]);
      byText(el, "Sign out").click();
      await flush();
      expect(writes().map((one) => `${one.method} ${one.url}`)).toEqual([
        `DELETE ${URL_BASE}7/authorize/`,
      ]);
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe("Signed out of Calendar");
      expect(seen.some((one) => /\/test\/$/.test(one.url))).toBe(false);
    });

    it("completes a read-only Connect when the list reads it signed in after the popup closed", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      const el = await mounted();
      act(el, "Calendar");
      (rows[5] as Record<string, unknown>)["authorized"] = true;
      (popups[0] as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);
      await flush();
      vi.useRealTimers();
      expect(title(el)).toBe("Calendar");
      expect(status(el)).toBe("Signed in to Calendar");
    });

    it("lists a read-only row's tools by name, with nothing to edit, remove, test or review", async () => {
      const el = await mounted();
      row(el, "Shared wiki").querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      expect(title(el)).toBe("Shared wiki");
      expect(q(el, ".connector-url").textContent).toBe("mcp.wiki.example");
      expect(all(el, ".connector-tool-name").map((one) => one.textContent)).toEqual([
        "create_issue",
        "search",
      ]);
      expect(all(el, ".connector-tool")[0]?.getAttribute("part")).toBe("connector-tool");
      expect(all(el, "input")).toEqual([]);
      expect(all(el, ".panel-view-footer button").map((one) => one.textContent)).toEqual([
        "Sign out",
      ]);
      const line = q(el, ".connector-detail-status");
      expect(line.getAttribute("part")).toBe("connector-detail-status");
      expect(line.dataset["status"]).toBe("connected");
      expect(badges(line)).toEqual(["On", "Connected"]);
      expect(line.previousElementSibling).toBe(q(el, ".connector-url"));
      expect(all(el, ".connector-notice").map((one) => one.textContent)).toEqual([
        "An editor chooses which of its tools the agent may use, and each call asks you first.",
      ]);
      expect(q(el, ".connector-tools-head").textContent).toBe("Tools");
      expect(root(el).querySelector(".connector-app-tools")).toBeNull();
      expect(q(el, ".connector-tools-head").nextElementSibling).toBe(q(el, ".connector-tools"));
      byText(el, "Sign out").click();
      await flush();
      expect(status(el)).toBe("Signed out of Shared wiki");
    });

    it("lists by name the tools an editor let the connector's view call, apart", async () => {
      rows = [VIEWS.availableReadOnly];
      const el = await mounted();
      row(el, "Linear").querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      expect(
        all(el, ".connector-tools .connector-tool-name").map((one) => one.textContent),
      ).toEqual(["search_issues"]);
      const box = root(el).querySelector<HTMLElement>(".connector-app-tools") as HTMLElement;
      expect(box.getAttribute("part")).toBe("connector-app-tools");
      expect(box.querySelector(".connector-app-tools-title")?.textContent).toBe(
        "Used by this connector's view",
      );
      expect(box.querySelector(".connector-app-tools-note")?.textContent).toBe(
        "Only its view calls these, never the model. The view asks you before every call.",
      );
      expect(
        [...box.querySelectorAll(".connector-tool-name")].map((one) => one.textContent),
      ).toEqual(["close_issue"]);
      expect(all(el, "input")).toEqual([]);
    });

    it("announces a refused sign out in the server's words, and stays put", async () => {
      replies.set(`DELETE ${URL_BASE}4/authorize/`, A.sharedAuthorizeRefused);
      const el = await mounted();
      act(el, "Shared wiki");
      await flush();
      expect(status(el)).toBe(A.sharedAuthorizeRefused.body.error);
      expect(row(el, "Shared wiki").dataset["status"]).toBe("connected");
    });

    it("reads a read-only row leniently, dropping one it cannot name", async () => {
      rows = [
        { editable: false, id: 4, name: "x" },
        { editable: false, id: "4", name: null },
        { editable: false, id: "9", name: "Bare", tools: "all", sharedCredential: "yes" },
      ];
      const el = await mounted();
      const bare = row(el, "Bare");
      expect(all(el, ".skill-row")).toHaveLength(1);
      expect(bare.querySelector(".skill-row-desc")?.textContent).toBe("");
      expect(badges(bare)).toEqual(["On", "Needs authorization"]);
      bare.querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      expect(all(el, ".connector-tool")).toEqual([]);
      expect(root(el).querySelector(".connector-app-tools")).toBeNull();
    });
  });

  describe("a connector that may not be used", () => {
    const S = STATES.answers;
    const REASON = STATES.reason;
    const [MINE, SHARED] = S.unavailable.body.connectors as Record<string, unknown>[];
    const reasons = (el: Element): (string | null)[] =>
      all(el, "[part~='connector-reason']").map((one) => one.textContent);
    const labels = (el: Element, scope: string): (string | null)[] =>
      all(el, `${scope} button:not(.skill-row-open)`)
        .filter((one) => one.closest("[hidden]") === null)
        .map((one) => one.textContent);
    const tested = (): number => seen.filter((one) => one.url.endsWith("/test/")).length;

    it("shows the host's reason in its row, as typed, and offers it nothing", async () => {
      rows = [
        MINE as Record<string, unknown>,
        { ...MINE, id: "3", name: "Off", enabled: false },
        { ...MINE, id: "4", name: "Unsigned", authorized: false },
        SHARED as Record<string, unknown>,
        { ...SHARED, id: "5", name: "Signed in", authorized: true },
        { ...SHARED, id: "6", name: "Team", authorized: true, sharedCredential: true },
      ];
      const el = await mounted();
      expect(reasons(el)).toEqual(rows.map(() => REASON));
      expect(all(el, "[part~='connector-reason'] *")).toEqual([]);
      expect(all(el, ".connector-status").map((one) => one.textContent)).toEqual(
        rows.map(() => "Cannot be used"),
      );
      expect(all(el, ".skill-row").map((one) => one.dataset["status"])).toEqual(
        rows.map(() => "unavailable"),
      );
      expect(labels(el, ".skill-row")).toEqual(["Sign out"]);
      expect(row(el, "Signed in").querySelector("[part~='connector-action']")).not.toBeNull();
      expect(tested()).toBe(0);
    });

    it("says so on the caller's own connector's screen, leaving Remove, Turn off and Sign out", async () => {
      rows = [MINE as Record<string, unknown>];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      expect(reasons(el)).toEqual([REASON]);
      expect(labels(el, ".panel-view-footer")).toEqual(["Remove", "Turn off", "Sign out"]);
      expect(tested()).toBe(0);
      byText(el, "Turn off").click();
      await flush();
      expect(seen.find((one) => one.method === "PATCH")?.body).toEqual({ enabled: false });
      expect(title(el)).toBe("Connectors");
    });

    it("offers no Turn on where it is off, and no Connect where the caller is not signed in", async () => {
      rows = [{ ...MINE, enabled: false, authorized: false }];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      expect(reasons(el)).toEqual([REASON]);
      expect(labels(el, ".panel-view-footer")).toEqual(["Remove"]);
    });

    it("says so on a read-only connector's screen, leaving Sign out and the tools' names", async () => {
      rows = [{ ...SHARED, authorized: true, tools: ["search"] }];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(reasons(el)).toEqual([REASON]);
      expect(q(el, ".connector-detail-status").textContent).toBe("OnCannot be used");
      expect(labels(el, ".panel-view-footer")).toEqual(["Sign out"]);
      expect(all(el, ".connector-tool-name").map((one) => one.textContent)).toEqual(["search"]);
      byText(el, "Sign out").click();
      await flush();
      expect(seen.some((one) => one.method === "DELETE")).toBe(true);
    });

    it("reads an empty reason as one, and a value that is no text as none", async () => {
      rows = [
        { ...MINE, unavailableReason: "" },
        { ...SHARED, unavailableReason: "" },
        { ...MINE, id: "3", name: "Usable", enabled: false, unavailableReason: null },
      ];
      const el = await mounted();
      expect(row(el, "Linear").textContent).toContain("Cannot be used");
      expect(row(el, "Shared wiki").textContent).toContain("Cannot be used");
      expect(row(el, "Usable").dataset["status"]).toBe("off");
      expect(reasons(el)).toEqual([]);
      row(el, "Linear").querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      expect(reasons(el)).toEqual(["Cannot be used"]);
      byText(el, "Remove");
      q<HTMLButtonElement>(el, "[part~='back-button']").click();
      await flush();
      row(el, "Shared wiki").querySelector<HTMLButtonElement>(".skill-row-open")?.click();
      expect(reasons(el)).toEqual([]);
      expect(q(el, ".connector-detail-status").textContent).toBe("OnCannot be used");
    });

    it("shows a test's refusal with the reason, until the list says again that it may be used", async () => {
      const usable = { ...REVIEWED, editable: true };
      rows = [usable];
      tests.set("1", S.unavailableTest);
      const el = await mounted();
      expect(row(el, "Linear").dataset["status"]).toBe("unavailable");
      expect(reasons(el)).toEqual([REASON]);
      expect(labels(el, ".skill-row")).toEqual([]);
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(reasons(el)).toEqual([REASON]);
      expect(labels(el, ".panel-view-footer")).toEqual(["Remove", "Turn off", "Sign out"]);
      expect(tested()).toBe(1);
      tests.set("1", S.renewedTest);
      q<HTMLButtonElement>(el, "[part~='back-button']").click();
      await flush();
      expect(row(el, "Linear").dataset["status"]).toBe("connected");
      tests.set("1", S.unavailableTest);
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Test again").click();
      await flush();
      expect(reasons(el)).toEqual([REASON]);
    });

    it("keeps a reason only a test gave on the screen after Sign out, offering no Connect", async () => {
      rows = [{ ...REVIEWED, editable: true }];
      tests.set("1", S.unavailableTest);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Sign out").click();
      await flush();
      expect(reasons(el)).toEqual([REASON]);
      expect(labels(el, ".panel-view-footer")).toEqual(["Remove", "Turn off"]);
    });

    it("shows the reason a Turn on is refused with, in the list and on the screen", async () => {
      rows = [{ ...REVIEWED, enabled: false }];
      replies.set("PATCH /c/1/", S.unavailableTurnedOn);
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Turn on").click();
      await flush();
      expect(title(el)).toBe("Linear");
      expect(reasons(el)).toEqual([REASON]);
      expect(status(el)).toBe("Cannot be used");
      expect(labels(el, ".panel-view-footer")).toEqual(["Remove", "Sign out"]);
      q<HTMLButtonElement>(el, "[part~='back-button']").click();
      await flush();
      byText(el, "Turn on").click();
      rows = [{ ...MINE, enabled: false }];
      await flush();
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe(REASON);
      expect(reasons(el)).toEqual([REASON]);
      expect(labels(el, ".skill-row")).toEqual([]);
    });

    it("signs in to nothing it just created when the answer carries the reason", async () => {
      replies.set("POST /c/", {
        status: 201,
        body: { ...A.created.body, unavailableReason: "No" },
      });
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      expect(popups[0]?.close).toHaveBeenCalledTimes(1);
      expect(title(el)).toBe("Linear");
      expect(status(el)).toBe("Saved Linear");
      expect(reasons(el)).toEqual(["No"]);
    });

    it("posts no token of a preset for it, and shows the reason where the token is refused with it", async () => {
      const preset = { name: "Wiki", url: "https://wiki.example/mcp", token: true };
      const el = await mounted({
        "data-connectors-url": URL_BASE,
        "data-connector-presets": JSON.stringify([preset]),
      });
      const add = async (): Promise<void> => {
        byText(el, "Add a connector").click();
        setField(el, "preset", "0");
        setField(el, "token", "secret");
        byText(el, "Save and test").click();
        await flush();
      };
      replies.set("POST /c/1/authorize/", S.unavailableAuthorize);
      await add();
      expect(reasons(el)).toEqual([REASON]);
      expect(status(el)).toBe("Cannot be used");
      q<HTMLButtonElement>(el, "[part~='back-button']").click();
      await flush();
      replies.set("POST /c/", {
        status: 201,
        body: { ...A.created.body, unavailableReason: "No" },
      });
      seen = [];
      await add();
      expect(reasons(el)).toEqual(["No"]);
      expect(seen.some((one) => one.url.endsWith("/authorize/"))).toBe(false);
    });

    it("ends a wait whose connector the list now says may not be used", async () => {
      vi.stubGlobal("BroadcastChannel", undefined);
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      const shut = async (): Promise<void> => {
        (popups.at(-1) as { closed: boolean }).closed = true;
        vi.advanceTimersByTime(500);
        await flush();
      };
      for (const [usable, reasoned] of [
        [
          { ...REVIEWED, authorized: false },
          { ...MINE, authorized: false },
        ],
        [{ ...SHARED, unavailableReason: null }, SHARED],
      ] as [Record<string, unknown>, Record<string, unknown>][]) {
        document.body.replaceChildren();
        rows = [usable];
        const el = await mounted();
        byText(el, "Connect").click();
        rows = [reasoned];
        await shut();
        expect(title(el)).toBe(reasoned["name"]);
        expect(reasons(el)).toEqual([REASON]);
        expect(status(el)).toBe("Cannot be used");
      }
      vi.useRealTimers();
    });

    it("takes no Sign in again for done when its test is refused with the reason", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      rows = [VIEWED];
      tests.set("1", VIEWS.needsSignInTest);
      const el = await mounted();
      byText(el, "Connect").click();
      tests.set("1", S.unavailableTest);
      (popups[0] as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);
      await flush();
      vi.useRealTimers();
      expect(status(el)).toBe("Cannot be used");
      expect(reasons(el)).toEqual([REASON]);
    });

    it.each([
      ["another condition", { error: "No.", status: "other" }],
      ["a field", { error: "No.", field: "tools" }],
      ["no words", {}],
    ])("reads a test's 409 with %s as no answer, as before", async (_, body) => {
      rows = [REVIEWED];
      tests.set("1", { status: 409, body });
      const el = await mounted();
      expect(row(el, "Linear").dataset["status"]).toBe("unreachable");
    });

    it("reads no reason in another status with words alone", async () => {
      rows = [{ ...REVIEWED, enabled: false }];
      replies.set("PATCH /c/1/", { status: 404, body: { error: "not found" } });
      const el = await mounted();
      byText(el, "Turn on").click();
      await flush();
      expect(reasons(el)).toEqual([]);
      expect(status(el)).toBe("not found");
      expect(byText(el, "Turn on")).toBeTruthy();
    });
  });

  describe("signing out where the caller edits", () => {
    const FOOTER = ".panel-view-footer button";
    const OUT = "[part~='connector-sign-out']";
    const QUESTION = "[part='connector-sign-out-question']";
    const AGREE = "[part~='connector-sign-out-agree']";
    const PERSONAL = { id: "1", name: "Linear", authorized: true };
    const SHARED = { ...PERSONAL, sharedCredential: true };

    function sent(): readonly string[] {
      return seen.filter((one) => one.method === "DELETE").map((one) => one.url);
    }

    function tested(): number {
      return seen.filter((one) => one.url === "/c/1/test/").length;
    }

    function labels(el: Element): (string | null)[] {
      return all(el, FOOTER).map((one) => one.textContent);
    }

    /** Hold every request `held` matches until the function returned is called. */
    function hold(held: string): () => void {
      const real = globalThis.fetch;
      let release = (): void => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
        const answer = await real(url, init);
        if (`${init.method ?? "GET"} ${url}` === held) {
          await gate;
        }
        return answer;
      });
      return release;
    }

    /** The screen of the one connector listed, once its test has answered. */
    async function screen(overrides: Record<string, unknown>): Promise<AgUiConnectors> {
      rows = [entry(overrides)];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      return el;
    }

    it("keeps the reason of a test that answers while the sign-out is on its way", async () => {
      const release = hold("POST /c/1/test/");
      const answer = hold("DELETE /c/1/authorize/");
      tests.set("1", STATES.answers.unavailableTest);
      rows = [entry(PERSONAL)];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      q<HTMLButtonElement>(el, OUT).click();
      release();
      await flush();
      answer();
      await flush();
      expect(all(el, "[part~='connector-reason']").map((one) => one.textContent)).toEqual([
        STATES.reason,
      ]);
      expect(labels(el)).toEqual(["Remove", "Turn off"]);
    });

    it("signs out of a personal credential with no question, and offers Connect again", async () => {
      const el = await screen(PERSONAL);
      expect(labels(el)).toEqual(["Remove", "Turn off", "Sign out", "Test again", "Save"]);
      const out = q<HTMLButtonElement>(el, OUT);
      expect(out.getAttribute("part")).toBe("editor-button connector-sign-out");
      expect(root(el).querySelector(QUESTION)).toBeNull();
      out.focus();
      out.click();
      await flush();
      expect(sent()).toEqual(["/c/1/authorize/"]);
      expect(title(el)).toBe("Linear");
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
      expect(q(el, ".connector-notice").textContent).toBe("Sign in to Linear to choose its tools.");
      expect(status(el)).toBe("Signed out of Linear");
      expect(root(el).activeElement).toBe(q(el, ".header-btn--back"));
      byText(el, "Connect").click();
      expect(opened.at(-1)).toBe("/c/1/authorize/");
    });

    it("drops the cached test, so a list that reads it signed in again tests it again", async () => {
      const el = await screen(PERSONAL);
      expect(tested()).toBe(1);
      byText(el, "Sign out").click();
      await flush();
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      expect(tested()).toBe(2);
    });

    it("keeps no test that was still running when it signed out", async () => {
      rows = [entry(PERSONAL)];
      const answerTest = hold("POST /c/1/test/");
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Sign out").click();
      await flush();
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
      const before = tested();
      answerTest();
      await flush();
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      expect(tested()).toBe(before + 1);
    });

    it("signs out of one that is off, and of one that must sign in again", async () => {
      const off = await screen({ ...PERSONAL, enabled: false });
      expect(labels(off)).toEqual(["Remove", "Turn on", "Sign out"]);
      off.remove();
      tests.set("1", VIEWS.needsSignInTest);
      const gone = await screen(PERSONAL);
      expect(labels(gone)).toEqual(["Remove", "Turn off", "Sign out", "Test again", "Connect"]);
    });

    it("offers no Sign out while not connected, shared or not", async () => {
      const el = await screen({ ...PERSONAL, authorized: false });
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
      el.remove();
      const shared = await screen({ ...SHARED, authorized: false });
      expect(labels(shared)).toEqual(["Remove", "Turn off", "Connect"]);
      expect(root(shared).querySelector(QUESTION)).toBeNull();
    });

    it("asks before it signs everyone out, and refusing sends nothing", async () => {
      const el = await screen(SHARED);
      const out = q<HTMLButtonElement>(el, OUT);
      const question = q(el, QUESTION);
      expect(question.hidden).toBe(true);
      expect(out.getAttribute("aria-expanded")).toBe("false");
      out.click();
      expect(question.hidden).toBe(false);
      expect(out.getAttribute("aria-expanded")).toBe("true");
      expect(question.getAttribute("role")).toBe("group");
      const named = (attribute: string): string | null =>
        q(el, `#${question.getAttribute(attribute)}`).textContent;
      expect(named("aria-labelledby")).toBe("Sign everyone out of Linear?");
      expect(named("aria-describedby")).toBe(
        "Everyone loses the connection until an editor connects it again.",
      );
      expect(root(el).activeElement).toBe(question);
      // Pressed again, it asks the same question.
      out.click();
      expect(root(el).activeElement).toBe(question);

      byText(el, "Cancel").click();
      expect(question.hidden).toBe(true);
      expect(out.getAttribute("aria-expanded")).toBe("false");
      expect(root(el).activeElement).toBe(out);

      out.click();
      const other = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
      question.dispatchEvent(other);
      expect(question.hidden).toBe(false);
      const escaped = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      });
      question.dispatchEvent(escaped);
      expect(escaped.defaultPrevented).toBe(true);
      expect(question.hidden).toBe(true);
      await flush();
      expect(title(el)).toBe("Linear");
      expect(sent()).toEqual([]);
    });

    it("signs everyone out once the question is agreed to", async () => {
      const el = await screen(SHARED);
      q<HTMLButtonElement>(el, OUT).click();
      const agree = q<HTMLButtonElement>(el, AGREE);
      expect(agree.textContent).toBe("Sign out");
      agree.focus();
      agree.click();
      await flush();
      expect(sent()).toEqual(["/c/1/authorize/"]);
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
      expect(status(el)).toBe("Signed out of Linear");
      expect(root(el).activeElement).toBe(q(el, ".header-btn--back"));
    });

    it("keeps the screen, and what was chosen on it, when the server refuses", async () => {
      const el = await screen({ ...PERSONAL, allowedTools: [] });
      const tool = q<HTMLInputElement>(el, "[part~='connector-tool-input']");
      tool.click();
      expect(tool.checked).toBe(true);
      replies.set("DELETE /c/1/authorize/", A.notFound);
      const out = q<HTMLButtonElement>(el, OUT);
      out.focus();
      out.click();
      expect(out.getAttribute("aria-disabled")).toBe("true");
      await flush();
      expect(status(el)).toBe("not found");
      expect(title(el)).toBe("Linear");
      expect(q(el, OUT)).toBe(out);
      expect(out.getAttribute("aria-disabled")).toBe("false");
      expect(root(el).activeElement).toBe(out);
      expect(q(el, "[part~='connector-tool-input']")).toBe(tool);
      expect(tool.checked).toBe(true);
      // The refusal kept the test too.
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      expect(tested()).toBe(1);
    });

    it("closes the question when the server refuses, and says so in its own words when it gave none", async () => {
      const el = await screen(SHARED);
      replies.set("DELETE /c/1/authorize/", { status: 500, body: null });
      const out = q<HTMLButtonElement>(el, OUT);
      out.click();
      const agree = q<HTMLButtonElement>(el, AGREE);
      agree.click();
      await flush();
      expect(status(el)).toBe("Could not save. Try again.");
      expect(q(el, QUESTION).hidden).toBe(true);
      expect(root(el).activeElement).toBe(out);
      expect(agree.getAttribute("aria-disabled")).toBe("false");
    });

    it("sends one request however often it is pressed, and cannot be called off once sent", async () => {
      const el = await screen(SHARED);
      const answer = hold("DELETE /c/1/authorize/");
      q<HTMLButtonElement>(el, OUT).click();
      const agree = q<HTMLButtonElement>(el, AGREE);
      agree.click();
      agree.click();
      byText(el, "Cancel").click();
      expect(q(el, QUESTION).hidden).toBe(false);
      for (const one of [agree, byText(el, "Cancel"), q(el, OUT)]) {
        expect(one.getAttribute("aria-disabled")).toBe("true");
      }
      expect(sent()).toHaveLength(1);
      answer();
      await flush();
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);

      el.remove();
      const personal = await screen(PERSONAL);
      const answerNext = hold("DELETE /c/1/authorize/");
      byText(personal, "Sign out").click();
      byText(personal, "Sign out").click();
      expect(sent()).toHaveLength(2);
      answerNext();
      await flush();
      expect(status(personal)).toBe("Signed out of Linear");
    });

    it("keeps one request through a visit to the list, and lands on the connector's screen", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(q(el, OUT).getAttribute("aria-disabled")).toBe("true");
      byText(el, "Sign out").click();
      expect(sent()).toHaveLength(1);
      answer();
      await flush();
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
    });

    it("moves no other screen when its answer lands there", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      byText(el, "Add a connector").click();
      answer();
      await flush();
      expect(title(el)).toBe("Add a connector");
      expect(status(el)).toBe("");
    });

    it("drops an answer from before a reset, and lets the next caller sign out", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      el.reload();
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      const shown = labels(el);
      expect(shown).toContain("Sign out");
      expect(q(el, OUT).getAttribute("aria-disabled")).toBe("false");
      const before = tested();
      answer();
      await flush();
      expect(labels(el)).toEqual(shown);
      expect(status(el)).toBe("");
      // Nor does it drop the next caller's test.
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      expect(tested()).toBe(before);
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      byText(el, "Sign out").click();
      await flush();
      expect(sent()).toHaveLength(2);
      expect(status(el)).toBe("Signed out of Linear");
    });

    it("keeps no test from before a reset", async () => {
      rows = [entry(PERSONAL)];
      const answerTest = hold("POST /c/1/test/");
      const el = await mounted();
      rows = [entry({ ...PERSONAL, enabled: false })];
      el.reload();
      await flush();
      answerTest();
      await flush();
      rows = [entry(PERSONAL)];
      q<HTMLButtonElement>(el, ".skill-row > .skill-editor-btn").click();
      await flush();
      expect(tested()).toBe(2);
    });

    it("holds a test that answers under the question until it closes", async () => {
      rows = [entry(SHARED)];
      const answerTest = hold("POST /c/1/test/");
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      q<HTMLButtonElement>(el, OUT).click();
      const question = q(el, QUESTION);
      answerTest();
      await flush();
      expect(root(el).activeElement).toBe(question);
      expect(labels(el)).not.toContain("Save");
      byText(el, "Cancel").click();
      expect(labels(el)).toContain("Save");
      expect(q(el, QUESTION).hidden).toBe(true);
      expect(root(el).activeElement).toBe(q(el, OUT));
    });

    /** Every request that is not a read, as `METHOD url`. */
    function writes(): readonly string[] {
      return seen.filter((one) => one.method !== "GET").map((one) => `${one.method} ${one.url}`);
    }

    function waits(el: Element, text: string): string | null {
      return byText(el, text).getAttribute("aria-disabled");
    }

    async function back(el: Element): Promise<void> {
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
    }

    async function reopen(el: Element): Promise<void> {
      await back(el);
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
    }

    const OTHERS = [
      ["Turn off", "PATCH /c/1/"],
      ["Remove", "DELETE /c/1/"],
      ["Save", "PUT /c/1/"],
      ["Test again", "POST /c/1/test/"],
    ] as const;

    it("never offers Turn off on a connector that is off, after Sign out, Turn off and a reopen", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      byText(el, "Turn off").click();
      await flush();
      const enabled = !writes().includes("PATCH /c/1/");
      rows = [entry({ ...PERSONAL, enabled })];
      if (title(el) === "Linear") {
        await back(el);
      }
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      answer();
      await flush();
      expect(labels(el)).toContain(enabled ? "Turn off" : "Turn on");
    });

    it("keeps a Turn off's answer when Sign out is pressed before it", async () => {
      const el = await screen(PERSONAL);
      const answerToggle = hold("PATCH /c/1/");
      byText(el, "Turn off").click();
      byText(el, "Sign out").click();
      await flush();
      rows = [entry({ ...PERSONAL, enabled: false })];
      answerToggle();
      await flush();
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe("Linear is off; its sign-in and tools are kept");
    });

    it("holds the screen's other writes while Sign out is unanswered, after a reopen too", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      const sentSoFar = writes();
      for (const visit of [async () => {}, () => reopen(el)]) {
        await visit();
        for (const [text] of OTHERS) {
          expect(waits(el, text)).toBe("true");
          byText(el, text).click();
        }
        await flush();
        expect(writes()).toEqual(sentSoFar);
      }
      answer();
      await flush();
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
      expect(waits(el, "Remove")).toBe("false");
      byText(el, "Turn off").click();
      await flush();
      expect(writes()).toContain("PATCH /c/1/");
    });

    /** Send one of those writes, agreeing to what Remove asks. */
    function send(el: Element, text: string): void {
      if (text === "Remove") {
        removeIt(el);
      } else {
        byText(el, text).click();
      }
    }

    it.each([OTHERS[0], OTHERS[2]])(
      "holds Sign out and Remove while %s is unanswered, after a reopen too",
      async (text, key) => {
        const el = await screen(PERSONAL);
        const answer = hold(key);
        byText(el, text).click();
        await flush();
        for (const visit of [async () => {}, () => reopen(el)]) {
          await visit();
          expect(waits(el, "Sign out")).toBe("true");
          expect(waits(el, "Remove")).toBe("true");
          byText(el, "Sign out").click();
          byText(el, "Remove").click();
          expect(q(el, "[part='connector-remove-question']").hidden).toBe(true);
          await flush();
          expect(writes().filter((one) => one.startsWith("DELETE"))).toEqual([]);
        }
        answer();
        await flush();
        expect(waits(el, "Sign out")).toBe("false");
        expect(waits(el, "Remove")).toBe("false");
        byText(el, "Sign out").click();
        await flush();
        expect(writes()).toContain("DELETE /c/1/authorize/");
      },
    );

    it.each(OTHERS.slice(0, 3))("lets Sign out go again once %s is refused", async (text, key) => {
      const el = await screen(PERSONAL);
      replies.set(key, A.notFound);
      send(el, text);
      await flush();
      expect(status(el)).toBe("not found");
      expect(waits(el, "Sign out")).toBe("false");
      byText(el, "Sign out").click();
      await flush();
      expect(writes()).toContain("DELETE /c/1/authorize/");
    });

    it("signs out while Test again is unanswered, and drops the test", async () => {
      const el = await screen(PERSONAL);
      const answerTest = hold("POST /c/1/test/");
      byText(el, "Test again").click();
      await flush();
      expect(waits(el, "Sign out")).toBe("false");
      byText(el, "Sign out").click();
      await flush();
      answerTest();
      await flush();
      expect(labels(el)).toEqual(["Remove", "Turn off", "Connect"]);
      expect(status(el)).toBe("Signed out of Linear");
    });

    it.each([
      ["Turn off", "PATCH /c/1/", ["Remove", "Sign out", "Test again", "Save"]],
      ["Save", "PUT /c/1/", ["Remove", "Turn off", "Sign out", "Test again"]],
      ["Sign out", "DELETE /c/1/authorize/", ["Remove", "Turn off", "Test again", "Save"]],
    ])("shows %s as busy until the answer, and sends nothing else", async (text, key, others) => {
      const el = await screen(PERSONAL);
      replies.set(key, A.notFound);
      const answer = hold(key);
      const busy = () =>
        [text, ...others].filter((one) => byText(el, one).getAttribute("aria-busy") === "true");
      byText(el, text).click();
      expect(busy()).toEqual([text]);
      expect(byText(el, text).querySelector("[part='spinner']")).not.toBeNull();
      for (const one of [text, ...others]) {
        expect(waits(el, one), one).toBe("true");
        byText(el, one).click();
      }
      await flush();
      expect(writes().filter((one) => !one.endsWith("/test/"))).toEqual([key]);
      expect(tested()).toBe(1);
      answer();
      await flush();
      expect(busy()).toEqual([]);
      for (const one of [text, ...others]) {
        expect(waits(el, one), one).toBe("false");
      }
    });

    it("shows the Sign out that a question asks for as busy", async () => {
      const el = await screen(SHARED);
      const answer = hold("DELETE /c/1/authorize/");
      q<HTMLButtonElement>(el, OUT).click();
      q<HTMLButtonElement>(el, AGREE).click();
      expect(q(el, AGREE).getAttribute("aria-busy")).toBe("true");
      expect(q(el, OUT).getAttribute("aria-busy")).toBe("false");
      answer();
      await flush();
    });

    it("holds an open question's Sign out, and not its Cancel, while a write is unanswered", async () => {
      const el = await screen(SHARED);
      q<HTMLButtonElement>(el, OUT).click();
      const answer = hold("PATCH /c/1/");
      byText(el, "Turn off").click();
      const agree = q<HTMLButtonElement>(el, AGREE);
      expect(agree.getAttribute("aria-disabled")).toBe("true");
      agree.click();
      expect(writes()).not.toContain("DELETE /c/1/authorize/");
      expect(waits(el, "Cancel")).toBe("false");
      byText(el, "Cancel").click();
      expect(q(el, QUESTION).hidden).toBe(true);
      // Nor does it ask again.
      q<HTMLButtonElement>(el, OUT).click();
      expect(q(el, QUESTION).hidden).toBe(true);
      answer();
      await flush();
    });

    it("holds the list's Turn on while Sign out is unanswered, and Sign out while it is", async () => {
      const el = await screen({ ...PERSONAL, enabled: false });
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      await back(el);
      expect(waits(el, "Turn on")).toBe("true");
      byText(el, "Turn on").click();
      await flush();
      expect(writes()).not.toContain("PATCH /c/1/");
      answer();
      await flush();
      expect(waits(el, "Turn on")).toBe("false");

      const answerToggle = hold("PATCH /c/1/");
      byText(el, "Turn on").click();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(waits(el, "Sign out")).toBe("true");
      answerToggle();
      await flush();
    });

    it("holds Connect while Sign out is unanswered, on the screen and in the list", async () => {
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      tests.set("1", VIEWS.needsSignInTest);
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      for (const visit of [async () => {}, () => back(el)]) {
        await visit();
        expect(waits(el, "Connect")).toBe("true");
        byText(el, "Connect").click();
      }
      expect(open).not.toHaveBeenCalled();
      rows = [entry({ ...PERSONAL, authorized: false })];
      answer();
      await flush();
      byText(el, "Connect").click();
      expect(open).toHaveBeenCalledTimes(1);
      open.mockRestore();
    });

    it("leaves a row's Review free while Sign out is unanswered", async () => {
      rows = [VIEWED];
      tests.set("1", VIEWS.viewTest);
      const el = await mounted();
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Review").click();
      byText(el, "Sign out").click();
      await back(el);
      expect(byText(el, "Review").hasAttribute("aria-disabled")).toBe(false);
      answer();
      await flush();
    });

    it("frees the list's Turn on when the server refuses the sign-out", async () => {
      const el = await screen({ ...PERSONAL, enabled: false });
      replies.set("DELETE /c/1/authorize/", A.notFound);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      await back(el);
      expect(waits(el, "Turn on")).toBe("true");
      answer();
      await flush();
      expect(status(el)).toBe("Linear: not found");
      expect(waits(el, "Turn on")).toBe("false");
    });

    it("forgets a write from before a reset, so the next caller can sign out", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("PATCH /c/1/");
      byText(el, "Turn off").click();
      el.reload();
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(waits(el, "Sign out")).toBe("false");
      answer();
      await flush();
    });

    it("reads the list again when the answer lands on it, and says so", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      await back(el);
      expect(q(el, ".connector-status").textContent).toContain("Connected");
      rows = [entry({ ...PERSONAL, authorized: false })];
      answer();
      await flush();
      expect(status(el)).toBe("Signed out of Linear");
      expect(q(el, ".connector-status").textContent).toBe("Needs authorization");
    });

    it("says a refusal on the list, one still loading included", async () => {
      const el = await screen(SHARED);
      replies.set("DELETE /c/1/authorize/", A.notFound);
      const answer = hold("DELETE /c/1/authorize/");
      q<HTMLButtonElement>(el, OUT).click();
      q<HTMLButtonElement>(el, AGREE).click();
      await back(el);
      answer();
      await flush();
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe("Linear: not found");

      q<HTMLButtonElement>(el, ".skill-row-open").click();
      const answerNext = hold("DELETE /c/1/authorize/");
      const answerList = hold("GET /c/available/");
      q<HTMLButtonElement>(el, OUT).click();
      q<HTMLButtonElement>(el, AGREE).click();
      await back(el);
      answerNext();
      await flush();
      answerList();
      await flush();
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe("Linear: not found");
    });

    it("leaves another connector's screen as it is, its writes free", async () => {
      rows = [entry(PERSONAL), entry({ ...PERSONAL, id: "2", name: "Wiki" })];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      const answer = hold("DELETE /c/1/authorize/");
      byText(el, "Sign out").click();
      await back(el);
      all(el, ".skill-row-open")[1]?.click();
      await flush();
      expect(waits(el, "Remove")).toBe("false");
      expect(waits(el, "Sign out")).toBe("false");
      const shown = labels(el);
      answer();
      await flush();
      expect(title(el)).toBe("Wiki");
      expect(labels(el)).toEqual(shown);
      expect(status(el)).toBe("");
    });

    it("never draws a test held under one connector's question over another's screen", async () => {
      rows = [entry(SHARED), entry({ ...SHARED, id: "2", name: "Wiki" })];
      const answerTest = hold("POST /c/1/test/");
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      q<HTMLButtonElement>(el, OUT).click();
      answerTest();
      await flush();
      await back(el);
      all(el, ".skill-row-open")[1]?.click();
      await flush();
      q<HTMLButtonElement>(el, OUT).click();
      byText(el, "Cancel").click();
      expect(title(el)).toBe("Wiki");
    });
  });

  describe("removing a connector", () => {
    const REMOVE = "[part~='connector-remove']";
    const QUESTION = "[part='connector-remove-question']";
    const AGREE = "[part~='connector-remove-agree']";
    const OUT = "[part~='connector-sign-out']";
    const OUT_QUESTION = "[part='connector-sign-out-question']";
    const PERSONAL = { id: "1", name: "Linear", authorized: true };
    const SHARED = { ...PERSONAL, sharedCredential: true };

    function sent(): readonly string[] {
      return seen.filter((one) => one.method === "DELETE").map((one) => one.url);
    }

    /** Hold every request `held` matches until the function returned is called. */
    function hold(held: string): () => void {
      const real = globalThis.fetch;
      let release = (): void => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
        const answer = await real(url, init);
        if (`${init.method ?? "GET"} ${url}` === held) {
          await gate;
        }
        return answer;
      });
      return release;
    }

    async function screen(overrides: Record<string, unknown>): Promise<AgUiConnectors> {
      rows = [entry(overrides)];
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      await flush();
      return el;
    }

    function named(el: Element, attribute: string): string | null {
      return q(el, `#${q(el, QUESTION).getAttribute(attribute)}`).textContent;
    }

    it("sends nothing until the person agrees", async () => {
      const el = await screen(PERSONAL);
      const remove = q<HTMLButtonElement>(el, REMOVE);
      remove.click();
      await flush();
      expect(sent()).toEqual([]);
      expect(title(el)).toBe("Linear");
      const question = q(el, QUESTION);
      expect(question.hidden).toBe(false);
      expect(question.getAttribute("role")).toBe("group");
      expect(remove.getAttribute("aria-expanded")).toBe("true");
      expect(root(el).activeElement).toBe(question);
      expect(named(el, "aria-labelledby")).toBe("Remove Linear?");
      expect(named(el, "aria-describedby")).toBe(
        "Its sign-in and tool choices are deleted with it.",
      );

      const agree = q<HTMLButtonElement>(el, AGREE);
      expect(agree.textContent).toBe("Remove");
      rows = [];
      agree.click();
      await flush();
      expect(sent()).toEqual(["/c/1/"]);
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe("Removed Linear and signed out of it");
    });

    it.each([
      ["Cancel", (el: Element) => byText(el, "Cancel").click()],
      [
        "Escape",
        (el: Element) =>
          q(el, QUESTION).dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
          ),
      ],
    ] as const)("sends nothing on %s, and gives the focus back to Remove", async (_, leave) => {
      const el = await screen(PERSONAL);
      const remove = q<HTMLButtonElement>(el, REMOVE);
      remove.click();
      await flush();
      expect(sent()).toEqual([]);
      leave(el);
      await flush();
      expect(sent()).toEqual([]);
      expect(title(el)).toBe("Linear");
      expect(q(el, QUESTION).hidden).toBe(true);
      expect(remove.getAttribute("aria-expanded")).toBe("false");
      expect(root(el).activeElement).toBe(remove);
    });

    it.each([true, false])(
      "says that everyone loses a shared connector, signed in to or not (%s)",
      async (authorized) => {
        const el = await screen({ ...SHARED, authorized });
        q<HTMLButtonElement>(el, REMOVE).click();
        await flush();
        expect(sent()).toEqual([]);
        expect(named(el, "aria-labelledby")).toBe("Remove Linear for everyone?");
        expect(named(el, "aria-describedby")).toBe(
          "Everyone loses the connector, and its sign-in and tool choices are deleted with it.",
        );
      },
    );

    it("draws the next connector's tools after the person left the question open", async () => {
      rows = [entry(PERSONAL), entry({ ...PERSONAL, id: "2", name: "Other" })];
      // Its test is still unanswered when its screen opens, so the screen waits for it.
      const answered = hold("POST /c/2/test/");
      const el = await mounted();
      all(el, ".skill-row-open")[0]?.click();
      await flush();
      q<HTMLButtonElement>(el, REMOVE).click();
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      all(el, ".skill-row-open")[1]?.click();
      await flush();
      expect(title(el)).toBe("Other");
      expect(all(el, ".connector-tool")).toHaveLength(0);
      answered();
      await flush();
      expect(all(el, ".connector-tools > .connector-tool")).not.toHaveLength(0);
    });

    it("keeps the screen, and what was chosen on it, when the server refuses", async () => {
      const el = await screen({ ...PERSONAL, allowedTools: [] });
      const tool = q<HTMLInputElement>(el, "[part~='connector-tool-input']");
      tool.click();
      replies.set("DELETE /c/1/", A.notFound);
      const remove = q<HTMLButtonElement>(el, REMOVE);
      removeIt(el);
      await flush();
      expect(status(el)).toBe("not found");
      expect(title(el)).toBe("Linear");
      expect(q(el, QUESTION).hidden).toBe(true);
      expect(q(el, REMOVE)).toBe(remove);
      expect(remove.getAttribute("aria-disabled")).toBe("false");
      expect(root(el).activeElement).toBe(remove);
      expect(q(el, "[part~='connector-tool-input']")).toBe(tool);
      expect(tool.checked).toBe(true);
    });

    it("has one of the two questions open at a time", async () => {
      const el = await screen(SHARED);
      const [remove, out] = [q<HTMLButtonElement>(el, REMOVE), q<HTMLButtonElement>(el, OUT)];
      const [removing, signingOut] = [q(el, QUESTION), q(el, OUT_QUESTION)];
      const open = (): readonly unknown[] => [
        !removing.hidden,
        remove.getAttribute("aria-expanded"),
        !signingOut.hidden,
        out.getAttribute("aria-expanded"),
      ];
      expect(open()).toEqual([false, "false", false, "false"]);
      out.click();
      expect(open()).toEqual([false, "false", true, "true"]);
      remove.click();
      expect(open()).toEqual([true, "true", false, "false"]);
      expect(root(el).activeElement).toBe(removing);
      out.click();
      expect(open()).toEqual([false, "false", true, "true"]);
      expect(root(el).activeElement).toBe(signingOut);
      byText(el, "Cancel").click();
      expect(open()).toEqual([false, "false", false, "false"]);
      expect(root(el).activeElement).toBe(out);
      expect(sent()).toEqual([]);
    });

    it("sends one request however often it is pressed, and cannot be called off once sent", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/");
      removeIt(el);
      const agree = q<HTMLButtonElement>(el, AGREE);
      agree.click();
      byText(el, "Cancel").click();
      expect(q(el, QUESTION).hidden).toBe(false);
      for (const text of ["Remove", "Cancel", "Turn off", "Sign out", "Test again", "Save"]) {
        expect(byText(el, text).getAttribute("aria-disabled"), text).toBe("true");
        byText(el, text).click();
      }
      expect(q(el, REMOVE).getAttribute("aria-disabled")).toBe("true");
      expect(q(el, QUESTION).hidden).toBe(false);
      await flush();
      expect(seen.filter((one) => !["GET", "POST"].includes(one.method))).toHaveLength(1);
      answer();
      await flush();
      expect(title(el)).toBe("Connectors");
    });

    it("lands on the list when the answer comes after a visit there and back", async () => {
      const el = await screen(PERSONAL);
      const answer = hold("DELETE /c/1/");
      removeIt(el);
      q<HTMLButtonElement>(el, ".header-btn--back").click();
      await flush();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      expect(byText(el, "Remove").getAttribute("aria-disabled")).toBe("true");
      rows = [];
      answer();
      await flush();
      expect(title(el)).toBe("Connectors");
      expect(status(el)).toBe("Removed Linear and signed out of it");
      expect(all(el, ".skill-row")).toHaveLength(0);
    });

    it("leaves the focus alone when a personal Sign out is refused with no question open", async () => {
      const el = await screen(PERSONAL);
      replies.set("DELETE /c/1/authorize/", A.notFound);
      const toggle = byText(el, "Turn off");
      toggle.focus();
      q<HTMLButtonElement>(el, OUT).click();
      expect(root(el).activeElement).toBe(toggle);
      await flush();
      expect(status(el)).toBe("not found");
      expect(root(el).activeElement).toBe(toggle);
    });

    it("closes for a personal Sign out, drawing the test it held back", async () => {
      rows = [entry(PERSONAL)];
      const answerTest = hold("POST /c/1/test/");
      const el = await mounted();
      q<HTMLButtonElement>(el, ".skill-row-open").click();
      q<HTMLButtonElement>(el, REMOVE).click();
      answerTest();
      await flush();
      expect(root(el).activeElement).toBe(q(el, QUESTION));
      expect(all(el, ".connector-tool")).toHaveLength(0);
      replies.set("DELETE /c/1/authorize/", A.notFound);
      q<HTMLButtonElement>(el, OUT).click();
      expect(q(el, QUESTION).hidden).toBe(true);
      expect(root(el).activeElement).toBe(q(el, OUT));
      expect(all(el, ".connector-tool").length).toBeGreaterThan(0);
      await flush();
      expect(sent()).toEqual(["/c/1/authorize/"]);
      expect(status(el)).toBe("not found");
      expect(q(el, OUT).getAttribute("aria-disabled")).toBe("false");
    });
  });

  describe("one credential for everyone", () => {
    it("sends sharedCredential only when the box is ticked", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      expect(seen.find((one) => one.method === "POST")?.body).toEqual({
        name: "Linear",
        url: "https://mcp.linear.app/mcp",
      });
      q<HTMLButtonElement>(el, ".connector-wait .skill-editor-btn--ghost").click();
      await flush();
      byText(el, "Add a connector").click();
      const box = q<HTMLInputElement>(el, "#connector-field-shared");
      const label = q(el, ".connector-shared");
      expect(label.getAttribute("part")).toBe("editor-switch connector-shared");
      expect(label.querySelector("b")?.textContent).toBe("One credential for everyone");
      expect(box.checked).toBe(false);
      box.checked = true;
      setField(el, "name", "Team drive");
      setField(el, "url", "https://mcp.drive.example/mcp");
      replies.set(`POST ${URL_BASE}`, A.sharedCreated);
      byText(el, "Save and connect").click();
      await flush();
      expect(seen.filter((one) => one.method === "POST").at(-1)?.body).toEqual({
        name: "Team drive",
        url: "https://mcp.drive.example/mcp",
        sharedCredential: true,
      });
      expect(title(el)).toBe("Connect Team drive");
    });

    it("shows a host's refusal of a shared credential as any refused create", async () => {
      const el = await mounted();
      byText(el, "Add a connector").click();
      q<HTMLInputElement>(el, "#connector-field-shared").checked = true;
      setField(el, "name", "Vault");
      setField(el, "url", "https://mcp.vault.example/mcp");
      replies.set(`POST ${URL_BASE}`, A.sharedRefused);
      byText(el, "Save and connect").click();
      await flush();
      expect(q(el, ".skill-form-error").textContent).toBe("You may not add this connector.");
      expect(q(el, ".skill-form-error").hidden).toBe(false);
      expect(popups[0]?.close).toHaveBeenCalled();
    });
  });

  describe("binding", () => {
    function chat(attrs: Record<string, string>): AgUiChat {
      const el = document.createElement(ELEMENT_TAG) as AgUiChat;
      el.id = "chat";
      el.setAttribute("endpoint", "/a/");
      for (const [name, value] of Object.entries(attrs)) {
        el.setAttribute(name, value);
      }
      return el;
    }

    it("bound to a chat, takes its URL, presets and request, and reloads on a run's change", async () => {
      const host = chat({
        "data-connectors-url": URL_BASE,
        "data-connector-presets": '[{"name": "Linear", "url": "https://mcp.linear.app/mcp"}]',
      });
      host.headers = { "X-Tenant": "t1" };
      const el = connectors({ for: "chat" });
      document.body.append(host, el);
      await flush();
      expect(el.url).toBe(URL_BASE);
      expect(seen.find((one) => one.url === `${URL_BASE}available/`)?.headers.get("X-Tenant")).toBe(
        "t1",
      );
      const lists = (): number => seen.filter((one) => one.url === `${URL_BASE}available/`).length;
      const before = lists();
      host.dispatchEvent(
        new CustomEvent(CUSTOM_AGENT_EVENT, { detail: { name: "other", value: null } }),
      );
      host.dispatchEvent(
        new CustomEvent(CUSTOM_AGENT_EVENT, {
          detail: { name: CONNECTORS_CHANGED_CUSTOM_NAME, value: recorded.connectorsChanged.value },
        }),
      );
      await flush();
      expect(lists()).toBe(before + 1);
      byText(el, "Add a connector").click();
      expect(root(el).querySelector("#connector-field-preset")).not.toBeNull();
      host.dispatchEvent(
        new CustomEvent(CUSTOM_AGENT_EVENT, {
          detail: { name: CONNECTORS_CHANGED_CUSTOM_NAME, value: null },
        }),
      );
      await flush();
      expect(title(el)).toBe("Add a connector");
    });

    it("answers the chat's ask for the connectors editor", async () => {
      const host = chat({ "data-connectors-url": URL_BASE });
      const el = connectors({ for: "chat" });
      document.body.append(host, el);
      await flush();
      const ask = new CustomEvent(OPEN_EDITOR_EVENT, {
        detail: { editor: "connectors", fromConversation: false },
        cancelable: true,
      });
      host.dispatchEvent(ask);
      expect(ask.defaultPrevented).toBe(true);
    });

    it("opens the connector a transcript row's Connect named, or stays on the list", async () => {
      rows = A.available.body.connectors as typeof rows;
      const host = chat({ "data-connectors-url": URL_BASE });
      const el = connectors({ for: "chat" });
      document.body.append(host, el);
      await flush();
      const ask = (connectorId?: string): void => {
        host.dispatchEvent(
          new CustomEvent(OPEN_EDITOR_EVENT, {
            detail: { editor: "connectors", fromConversation: false, connectorId },
            cancelable: true,
          }),
        );
      };
      ask("7");
      await flush();
      expect(q(el, ".panel-view-title").textContent).toBe("Calendar");
      const lists = seen.filter((one) => one.url === `${URL_BASE}available/`).length;
      ask();
      await flush();
      expect(q(el, ".panel-view-title").textContent).toBe("Calendar");
      expect(seen.filter((one) => one.url === `${URL_BASE}available/`)).toHaveLength(lists);
      ask("99");
      await flush();
      expect(q(el, ".panel-view-title").textContent).toBe("Connectors");
    });

    it("asks nothing for a transcript row's Connect without a connectors URL", async () => {
      const host = chat({});
      const el = connectors({ for: "chat" });
      document.body.append(host, el);
      await flush();
      host.dispatchEvent(
        new CustomEvent(OPEN_EDITOR_EVENT, {
          detail: { editor: "connectors", fromConversation: false, connectorId: "7" },
          cancelable: true,
        }),
      );
      await flush();
      expect(el.url).toBeNull();
      expect(seen).toEqual([]);
    });

    it("under <ag-ui-agents>, reads its own URL through the provider, and nothing without one", async () => {
      const provider = document.createElement(AGENTS_TAG) as AgUiAgents;
      provider.setAttribute("data-agents-url", "/agents/");
      provider.headers = { "X-Tenant": "t2" };
      const own = connectors();
      const bare = connectors({});
      const empty = connectors({ "data-connectors-url": "" });
      provider.append(own, bare, empty);
      document.body.append(provider);
      await flush();
      expect(own.provider).toBe(provider);
      expect(bare.url).toBeNull();
      expect(empty.url).toBeNull();
      expect(seen.find((one) => one.url === `${URL_BASE}available/`)?.headers.get("X-Tenant")).toBe(
        "t2",
      );
      expect(seen.filter((one) => one.url === `${URL_BASE}available/`)).toHaveLength(1);
      expect(q(own, ".panel-view-title").textContent).toBe("Connectors");
    });

    it("forgets the wait when removed from the page", async () => {
      const el = await mounted();
      await addConnector(el, "Linear", "https://mcp.linear.app/mcp");
      el.remove();
      post(OK);
      await flush();
      expect(seen.some((one) => one.url.endsWith("/test/"))).toBe(false);
    });
  });

  it("carries the same English in the chat's strings", () => {
    for (const [key, value] of Object.entries(DEFAULT_CONNECTORS_STRINGS)) {
      expect([key, DEFAULT_UI_STRINGS[key as keyof typeof DEFAULT_UI_STRINGS]]).toEqual([
        key,
        value,
      ]);
    }
    expect(CONNECTOR_AUTHORIZED_MESSAGE).toBe(OK.type);
    expect(CONNECTORS_CHANGED_CUSTOM_NAME).toBe(recorded.connectorsChanged.name);
  });
});
