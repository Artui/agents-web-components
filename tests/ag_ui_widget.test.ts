import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { A2uiHostCatalog } from "../src/a2ui/a2ui_host_catalog.js";
import { validateBody } from "../src/conformance/validate.js";
import { WIDGET_TAG } from "../src/constants.js";
import { type ClientTool, ClientToolRegistry } from "../src/tools/client_tool_registry.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import { applyOutcomes } from "../src/widget/apply_outcomes.js";
import { consentCard } from "../src/widget/consent_card.js";
import { defineWidget } from "../src/widget/define_widget.js";
import { RefreshClock } from "../src/widget/refresh_clock.js";
import { runClientCalls } from "../src/widget/run_client_calls.js";
import { WidgetClient } from "../src/widget/widget_client.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";
import recorded from "./fixtures/widgets.json";

interface Recorded {
  readonly status: number;
  readonly retryAfter: string | null;
  readonly body: unknown;
}

type Body = Record<string, unknown>;

const URL_BASE = "/agent/widgets/";
const CATALOG = {
  catalogId: recorded.detail.body.catalogId,
  components: {},
  renderers: {},
};

/** A fresh `Response` carrying what the server sent. */
function reply({ status, retryAfter, body }: Recorded): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...(retryAfter === null ? {} : { "Retry-After": retryAfter }),
    },
  });
}

/**
 * The recorded live widget, changed: what a test needs to see that the recorded
 * surface does not draw (a `/budget` or `/rate` line, a field to type in).
 */
function live(change: Body = {}, drawn: Body[] = [], data: Body = {}): Recorded {
  const body = structuredClone(recorded.detail.body);
  const surface = body.operations[0]?.createSurface as unknown as {
    components: Body[];
    dataModel: Body;
  };
  const [root] = surface.components as [{ children: unknown[] }];
  root.children.push(...drawn.map(({ id }) => id));
  surface.components.push(...drawn);
  Object.assign(surface.dataModel, data);
  return { ...recorded.detail, body: { ...body, ...change } };
}

const text = (id: string, path: string): Body => ({
  id,
  component: "Text",
  text: { "@path": path },
});
const BUDGET = text("budget", "/budget");
const RATE = text("rate", "/rate");

/** A refresh's answer in the recorded one's shape, with the paths and calls a test needs. */
function read(paths: Body[], clientCalls?: Body[]): Recorded {
  return { ...recorded.refresh, body: { paths, ...(clientCalls ? { clientCalls } : {}) } };
}

const failure = (status: number, retryAfter: string | null = null): Recorded => ({
  status,
  retryAfter,
  body: { error: "no" },
});

const ALL_READ = read([
  { path: "/budget", status: "ok", value: 901 },
  { path: "/invoices", status: "ok", value: [{ number: 8, total: 5 }] },
  { path: "/rate", status: "ok", value: 1.5 },
]);

let sent: { route: string; body: unknown }[];

/** Answer each `METHOD path` from its queue, the last entry again once it is the only one left. */
function serve(routes: Record<string, Recorded[]>): void {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url.slice(URL_BASE.length)}`;
    sent.push({ route, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const queue = routes[route];
    const next = queue && queue.length > 1 ? queue.shift() : queue?.[0];
    if (next === undefined) {
      throw new TypeError(`no answer for ${route}`);
    }
    const gate = holding.get(route);
    if (gate !== undefined) {
      holding.delete(route);
      await gate;
    }
    return reply(next);
  });
}

/** Hold the next answer to `route` back until the function returned is called. */
let holding: Map<string, Promise<void>>;
function hold(route: string): () => void {
  let release = (): void => {};
  holding.set(
    route,
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  return release;
}

function mount(id: string, attributes: Record<string, string> = {}): AgUiWidget {
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", URL_BASE);
  element.setAttribute("widget-id", id);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  element.catalog = CATALOG;
  document.body.append(element);
  return element;
}

function find(element: AgUiWidget, part: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${part}"]`) as HTMLElement;
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const routes = () => sent.map(({ route }) => route);
const count = (route: string) => routes().filter((each) => each === route).length;
const refreshes = () => count("POST 1/refresh/");
const surface = (element: AgUiWidget) => find(element, "surface").textContent ?? "";
const said = (element: AgUiWidget) => find(element, "status").textContent;
const component = (element: AgUiWidget, id: string) =>
  find(element, "surface").querySelector(`[data-a2ui-id="${id}"]`)?.textContent;

/** The details of every `type` the element fires from now on. */
function heard(element: AgUiWidget, type: string): unknown[] {
  const details: unknown[] = [];
  element.addEventListener(type, (event) => details.push((event as CustomEvent).detail));
  return details;
}

function tool(name: string, change: Partial<ClientTool> = {}): ClientTool {
  return {
    name,
    description: "",
    parameters: { type: "object" },
    refreshable: true,
    handler: () => 1.09,
    ...change,
  };
}

/** Hide or show the document, as a tab switch does. */
function setHidden(hidden: boolean): void {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  holding = new Map();
  defineWidget();
});

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "hidden");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("<ag-ui-widget>", () => {
  it("draws a live widget and reads its paths in two legs", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [recorded.refresh, recorded.secondLeg],
    });
    const element = mount("1");
    const handler = vi.fn(() => 1.09);
    element.registerTool({
      name: "read_selection",
      description: "",
      parameters: { type: "object" },
      refreshable: true,
      handler,
    });
    const refreshed = vi.fn();
    element.addEventListener("ag-ui-widget-refreshed", (event) =>
      refreshed((event as CustomEvent).detail),
    );
    await settle();

    expect(find(element, "title").textContent).toBe("Open invoices");
    expect(find(element, "surface").textContent).toContain("7");
    expect(find(element, "surface").textContent).toContain("EUR");
    expect(handler).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([
      { route: "GET 1/", body: undefined },
      { route: "POST 1/refresh/", body: {} },
      { route: "POST 1/refresh/", body: { clientResults: { c3: 1.09 } } },
    ]);
    expect(find(element, "withheld").hidden).toBe(false);
    expect(find(element, "unread").hidden).toBe(true);
    expect(refreshed).toHaveBeenCalledWith({ id: "1", ok: 2, refused: 1, unread: 0 });
  });

  it("never runs a tool that does not say it is refreshable, and still ends the refresh", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [recorded.refresh, recorded.secondLeg],
    });
    const element = mount("1");
    const handler = vi.fn(() => 1.09);
    element.registerTool({
      name: "read_selection",
      description: "",
      parameters: { type: "object" },
      handler,
    });
    await settle();

    expect(handler).not.toHaveBeenCalled();
    expect(sent[2]?.body).toEqual({ clientResults: {} });
  });

  it("draws a snapshot with its time and saver, and never refreshes it", async () => {
    // Even one whose server says a path is bound, which the contract does not let it.
    const body = { ...recorded.detailSnapshot.body, paths: recorded.detail.body.paths };
    serve({ "GET 3/": [{ ...recorded.detailSnapshot, body }] });
    const element = mount("3", { "refresh-seconds": "1" });
    await settle();

    expect(find(element, "saved").textContent).toContain("Ana Sousa");
    expect(find(element, "saved").getAttribute("datetime")).toBe(
      recorded.detailSnapshot.body.savedAt,
    );
    expect(find(element, "refresh").hidden).toBe(true);
    await element.refresh();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(routes()).toEqual(["GET 3/"]);
  });

  it("waits as long as a 429 says, and says no failure", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [recorded.refreshTooSoon],
    });
    const element = mount("1");
    const failed = vi.fn();
    element.addEventListener("ag-ui-widget-error", failed);
    await settle();
    expect(routes()).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(90_999);
    expect(routes()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(routes()).toHaveLength(3);
    expect(failed).not.toHaveBeenCalled();
  });

  it("says a widget that is gone is gone, and fetches again on Try again", async () => {
    serve({
      "GET 1/": [{ status: 404, retryAfter: null, body: { error: "not found" } }, recorded.detail],
      "POST 1/refresh/": [recorded.refresh, recorded.secondLeg],
    });
    const element = mount("1");
    await settle();
    expect(find(element, "status").textContent).toBe(element.strings.notFound);
    expect(find(element, "surface").childElementCount).toBe(0);

    find(element, "retry").click();
    await settle();
    expect(find(element, "title").textContent).toBe("Open invoices");
    expect(find(element, "retry").hidden).toBe(true);
  });

  it("stops everything once it leaves the page", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [recorded.refresh, recorded.secondLeg],
    });
    const element = mount("1", { "refresh-seconds": "1" });
    await settle();
    const before = routes().length;
    element.remove();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(routes()).toHaveLength(before);
  });

  it("asks before an action that writes, and posts its token only once the viewer agrees", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [recorded.refresh, recorded.secondLeg],
      "POST 1/actions/": [recorded.consent, recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    const [pay, hide] = find(element, "surface").querySelectorAll("button");
    expect(pay?.disabled).toBe(false);
    expect(hide?.disabled).toBe(true);

    pay?.click();
    await settle();
    expect(pay?.disabled).toBe(true);
    expect(find(element, "consent-tool").textContent).toContain("set_invoice_status");
    expect(find(element, "consent-arguments").textContent).toContain("paid");
    const posts = () => sent.filter(({ route }) => route === "POST 1/actions/");
    expect(posts()).toHaveLength(1);

    const before = sent.length;
    find(element, "consent-agree").click();
    await settle();
    expect(posts()).toHaveLength(2);
    expect(posts()[1]?.body).toEqual({
      ...(posts()[0]?.body as object),
      consent: recorded.consent.body.consent.token,
    });
    expect(find(element, "consent")).toBeNull();
    expect(pay?.disabled).toBe(false);
    expect(hide?.disabled).toBe(true);
    for (const { route, body } of sent.filter((each) => each.body !== undefined)) {
      const def = route.endsWith("actions/") ? "actionRequest" : "refreshRequest";
      expect(validateBody("widgets.schema.json", def, body).errors, route).toEqual([]);
    }
    // The refresh the action lets through, inside the floor.
    expect(routes().slice(before + 1)).toContain("POST 1/refresh/");
  });
});

describe("loading a widget", () => {
  it("asks for nothing without a URL or an id", async () => {
    serve({});
    const element = mount("");
    await settle();
    element.removeAttribute("widget-id");
    await settle();
    element.setAttribute("widget-id", "1");
    element.removeAttribute("data-widgets-url");
    await settle();
    expect(sent).toEqual([]);
    expect(find(element, "header").hidden).toBe(true);
    expect(said(element)).toBe("");
  });

  it.each([
    [failure(401), "forbidden", 401],
    [failure(403), "forbidden", 403],
    [failure(500), "failed", 500],
    [{ ...recorded.detail, body: [] }, "failed", 200],
    [live({ operations: "none" }), "failed", 200],
    [live({ operations: [] }), "failed", 200],
    [undefined, "failed", null],
  ] as const)("says why a widget is not drawn %#", async (answer, key, status) => {
    serve(answer === undefined ? {} : { "GET 1/": [answer] });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS[key]);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(errors).toEqual([{ id: "1", during: "load", status }]);
  });

  it("fetches a widget that failed again when refreshed", async () => {
    serve({ "GET 1/": [failure(500), recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    await settle();
    await element.refresh();
    expect(count("GET 1/")).toBe(2);
    expect(find(element, "title").textContent).toBe("Open invoices");
  });

  it("draws nothing of a widget another id took the place of, fetched or refreshed", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "GET 3/": [recorded.detailSnapshot],
      "POST 1/refresh/": [failure(500)],
    });
    const fetched = hold("GET 1/");
    const element = mount("1");
    const loaded = heard(element, "ag-ui-widget-loaded");
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    element.setAttribute("widget-id", "3");
    await settle();
    fetched();
    await settle();
    expect(find(element, "title").textContent).toBe("Invoices at the end of March");
    expect(loaded).toEqual([{ id: "3", mode: "snapshot", pinned: false }]);

    const refreshed = hold("POST 1/refresh/");
    element.setAttribute("widget-id", "1");
    await settle();
    expect(refreshes()).toBe(1);
    element.setAttribute("widget-id", "3");
    await settle();
    refreshed();
    await settle();
    expect(said(element)).toBe("");
    expect(errors).toEqual([]);
  });

  it("holds the next widget to its own floor, not the last one's", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "GET 2/": [recorded.detailSharedUnread],
      "POST 1/refresh/": [ALL_READ],
      "POST 2/refresh/": [ALL_READ],
    });
    const element = mount("1");
    await settle();
    element.setAttribute("widget-id", "2");
    await settle();
    expect(count("POST 2/refresh/")).toBe(1);
  });

  it("keeps the floor of a refresh it never saw the end of, once it is back on the page", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    hold("POST 1/refresh/");
    const element = mount("1");
    await settle();
    element.remove();
    document.body.append(element);
    await settle();
    expect(count("GET 1/")).toBe(2);
    expect(refreshes()).toBe(1);
  });

  it("goes nowhere when a listener takes the element off the page as it loads", async () => {
    serve({ "GET 1/": [recorded.detail] });
    const element = mount("1");
    element.addEventListener("ag-ui-widget-loaded", () => element.remove());
    await settle();
    expect(routes()).toEqual(["GET 1/"]);
  });

  it("fetches once for what is set in one task, and not at all once removed in it", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    element.catalog = CATALOG;
    expect(element.catalog).toBe(CATALOG);
    await settle();
    element.setAttribute("widget-id", "1");
    await settle();
    expect(count("GET 1/")).toBe(1);
    element.catalog = null;
    element.remove();
    await settle();
    expect(count("GET 1/")).toBe(1);
  });

  it("says a catalog it cannot draw with a notice, and asks for no data", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    serve({ "GET 1/": [recorded.detail] });
    const element = mount("1");
    element.catalog = null;
    await settle();
    expect(surface(element)).toContain("cannot be drawn here");
    expect(find(element, "refresh").hidden).toBe(true);
    await element.refresh();
    expect(routes()).toEqual(["GET 1/"]);
  });

  it("names itself, not registerA2ui, when it refuses a catalog", () => {
    const element = document.createElement(WIDGET_TAG) as AgUiWidget;
    expect(() => {
      element.catalog = { ...CATALOG, catalogId: "" };
    }).toThrow("ag-ui-widget catalog: the host catalog needs a catalogId");
    expect(element.catalog).toBeNull();
  });

  it("is not loaded when a host's component cannot be drawn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    serve({ "GET 1/": [live({}, [{ id: "bad", component: "Bad" }])] });
    const element = mount("1");
    element.catalog = {
      ...CATALOG,
      components: { Bad: { properties: {} } },
      renderers: {
        Bad: () => {
          throw new Error("broken");
        },
      },
    };
    await settle();
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.failed);
    expect(find(element, "surface").childElementCount).toBe(0);
    expect(warn).toHaveBeenCalledWith(
      "ag-ui-widget: a component could not be drawn",
      expect.any(Error),
    );
  });

  it("sends the host's headers, its CSRF token and its cookie policy", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1", { "data-csrf-token": "csrf-1" });
    element.headers = { "X-Static": "a", "x-live": "old" };
    element.getHeaders = async () => ({ "X-Live": "new" });
    element.credentials = "include";
    const fetched = vi.mocked(fetch);
    const spy = vi.fn(fetched);
    vi.stubGlobal("fetch", spy);
    await settle();
    const [, init] = spy.mock.calls[1] as unknown as [string, RequestInit];
    const headers = init.headers as Headers;
    expect(init.credentials).toBe("include");
    expect(headers.get("X-Static")).toBe("a");
    expect(headers.get("X-Live")).toBe("new");
    expect(headers.get("X-CSRFToken")).toBe("csrf-1");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("names its frozen paths, in a line or behind a summary, and follows its strings", async () => {
    const frozen = (...paths: string[]) => paths.map((path) => ({ path, binding: "frozen" }));
    serve({
      "GET 1/": [live({ paths: frozen("/a~1b/c", "") })],
      "GET 4/": [live({ paths: frozen("/a", "/b", "/c", "/d") })],
    });
    const element = mount("1");
    await settle();
    expect(find(element, "frozen").textContent).toBe(
      "Kept as saved, not refreshed: a/b / c, all of the data",
    );
    element.strings = { frozen: "Fixed: {names}", pin: "Keep" };
    expect(find(element, "frozen").textContent).toBe("Fixed: a/b / c, all of the data");
    expect(find(element, "pin").textContent).toBe("Keep");
    element.setAttribute("widget-id", "4");
    await settle();
    expect(find(element, "frozen").querySelector("summary")?.textContent).toContain("4 parts");
    expect(find(element, "frozen").querySelectorAll("li")).toHaveLength(4);
    expect(routes()).toEqual(["GET 1/", "GET 4/"]);
  });

  it.each([
    [{ savedBy: null }, /^Saved (?!.*by)/],
    [{ savedAt: "last week" }, /^Saved last week by Ana Sousa$/],
    [{ savedAt: null }, /^$/],
  ])("says when a snapshot was saved as far as it knows %#", async (change, line) => {
    const body = { ...recorded.detailSnapshot.body, ...change };
    serve({ "GET 3/": [{ ...recorded.detailSnapshot, body }] });
    const element = mount("3");
    await settle();
    expect(find(element, "saved").textContent).toMatch(line);
    expect(find(element, "saved").hidden).toBe(line.source === "^$");
    expect(find(element, "frozen").hidden).toBe(true);
  });
});

describe("refreshing", () => {
  it("draws the new data in place, and empties what the viewer may not read", async () => {
    serve({
      "GET 1/": [live({}, [BUDGET, RATE])],
      "POST 1/refresh/": [
        read([
          { path: "/budget", status: "refused" },
          { path: "/invoices", status: "ok", value: [{ number: 8, total: 5 }] },
          { path: "/rate", status: "unavailable" },
        ]),
      ],
    });
    const held = hold("POST 1/refresh/");
    const element = mount("1");
    const ended = heard(element, "ag-ui-widget-refreshed");
    await settle();
    expect(component(element, "budget")).toBe("900");
    held();
    await settle();
    expect(component(element, "budget")).toBe("");
    expect(component(element, "rate")).toBe("");
    expect(component(element, "rows")).toBe("8");
    expect(component(element, "note")).toBe("EUR");
    expect(find(element, "withheld").hidden).toBe(false);
    expect(find(element, "unread").hidden).toBe(false);
    expect(ended).toEqual([{ id: "1", ok: 1, refused: 1, unread: 1 }]);
  });

  it("empties a bound path the answer leaves out, as one that failed", async () => {
    serve({
      "GET 1/": [live({}, [BUDGET])],
      "POST 1/refresh/": [read([{ path: "/invoices", status: "ok", value: [] }])],
    });
    const element = mount("1");
    const ended = heard(element, "ag-ui-widget-refreshed");
    await settle();
    expect(component(element, "budget")).toBe("");
    expect(ended).toEqual([{ id: "1", ok: 1, refused: 0, unread: 2 }]);
  });

  it("leaves the data that is kept as saved alone, whatever paths an answer names", async () => {
    serve({
      "GET 1/": [live({}, [BUDGET])],
      "POST 1/refresh/": [
        read([
          { path: "", status: "unavailable" },
          { path: "/currency", status: "ok", value: "USD" },
        ]),
      ],
    });
    const element = mount("1");
    const ended = heard(element, "ag-ui-widget-refreshed");
    await settle();
    expect(component(element, "note")).toBe("EUR");
    expect(component(element, "budget")).toBe("");
    expect(component(element, "rows")).toBe("");
    expect(ended).toEqual([{ id: "1", ok: 0, refused: 0, unread: 3 }]);
  });

  it("keeps the floor on its button: it says so, waits, and says when it is done", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    await settle();
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    find(element, "refresh").click();
    expect(said(element)).toBe("Refreshed moments ago. It refreshes again in 90 seconds.");
    await vi.advanceTimersByTimeAsync(89_999);
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe("Refreshed.");
    await vi.advanceTimersByTimeAsync(91_000);
    await element.refresh();
    expect(refreshes()).toBe(3);
    expect(said(element)).toBe("");
  });

  it("counts the floor from an answer that was slow to come", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const answer = hold("POST 1/refresh/");
    mount("1", { "refresh-seconds": "1" });
    await settle();
    await vi.advanceTimersByTimeAsync(30_000);
    answer();
    await vi.advanceTimersByTimeAsync(90_999);
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(2);
  });

  it("says it is refreshing past the floor, and joins a refresh in flight", async () => {
    serve({ "GET 1/": [live({ minRefreshSeconds: 0 })], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    await settle();
    const release = hold("POST 1/refresh/");
    find(element, "refresh").click();
    expect(said(element)).toBe("Refreshing...");
    const joined = element.refresh();
    element.setAttribute("refresh-seconds", "1");
    await vi.advanceTimersByTimeAsync(5_000);
    find(element, "refresh").click();
    release();
    await joined;
    expect(said(element)).toBe("Refreshed.");
    expect(refreshes()).toBe(2);
  });

  it.each([
    ["120", 120_000],
    ["1", 91_000],
  ])("refreshes every %s seconds, never inside the floor", async (seconds, every) => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    mount("1", { "refresh-seconds": seconds });
    await settle();
    await vi.advanceTimersByTimeAsync(every - 1);
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(2);
    await vi.advanceTimersByTimeAsync(every);
    expect(refreshes()).toBe(3);
  });

  it("follows refresh-seconds as it changes, and takes no number for none", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    await settle();
    for (const none of ["soon", "0", "-5", "Infinity"]) {
      element.setAttribute("refresh-seconds", none);
      await vi.advanceTimersByTimeAsync(600_000);
    }
    expect(refreshes()).toBe(1);
    element.setAttribute("refresh-seconds", "100");
    await vi.advanceTimersByTimeAsync(100_000);
    expect(refreshes()).toBe(2);
  });

  it("asks nothing while the document is hidden, and once when it is shown again", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    mount("1", { "refresh-seconds": "100" });
    await settle();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(1_000_000);
    expect(refreshes()).toBe(1);
    setHidden(false);
    await settle();
    expect(refreshes()).toBe(2);
  });

  it("asks again when a 429 says, though its own floor is longer", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [failure(429, "5"), ALL_READ] });
    mount("1");
    await settle();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(2);
  });

  it.each([null, "Wed, 21 Oct 2026 07:28:00 GMT"])(
    "waits the floor out after a 429 whose wait it cannot read (%s)",
    async (retryAfter) => {
      serve({
        "GET 1/": [live({ minRefreshSeconds: 7 })],
        "POST 1/refresh/": [ALL_READ, failure(429, retryAfter), ALL_READ],
      });
      const element = mount("1");
      await settle();
      await vi.advanceTimersByTimeAsync(7_000);
      find(element, "refresh").click();
      await settle();
      expect(said(element)).toBe("Refreshed moments ago. It refreshes again in 7 seconds.");
      await vi.advanceTimersByTimeAsync(6_999);
      expect(refreshes()).toBe(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(refreshes()).toBe(3);
      expect(said(element)).toBe("Refreshed.");
    },
  );

  it("keeps what it drew when a refresh fails, says so, and goes on with its interval", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 }, [BUDGET])],
      "POST 1/refresh/": [failure(500), ALL_READ],
    });
    const element = mount("1", { "refresh-seconds": "10" });
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    expect(component(element, "budget")).toBe("900");
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.refreshFailed);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(errors).toEqual([{ id: "1", during: "refresh", status: 500 }]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(component(element, "budget")).toBe("901");
    expect(said(element)).toBe("Refreshed.");
  });

  it("gives up on an answer that does not come, and takes none that comes late", async () => {
    serve({
      "GET 1/": [live({}, [BUDGET])],
      "POST 1/refresh/": [ALL_READ],
    });
    const late = hold("POST 1/refresh/");
    const element = mount("1");
    await settle();
    await vi.advanceTimersByTimeAsync(59_999);
    expect(said(element)).toBe("");
    await vi.advanceTimersByTimeAsync(1);
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.refreshFailed);
    late();
    await settle();
    expect(component(element, "budget")).toBe("900");
  });

  it.each([
    ["a client path and no call", [{ path: "/rate", status: "client" }], undefined, {}],
    [
      "a call and no client path",
      [{ path: "/rate", status: "ok", value: 2 }],
      [{ id: "c1", tool: "read_selection", args: {} }],
      { c1: 1.09 },
    ],
  ])("sends the second leg for %s", async (_, paths, calls, clientResults) => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [read(paths, calls), ALL_READ] });
    const element = mount("1");
    element.registerTool(tool("read_selection"));
    await settle();
    expect(refreshes()).toBe(2);
    expect(sent.at(-1)?.body).toEqual({ clientResults });
  });

  it("empties a client path whose second leg failed, and leaves the ones that were read", async () => {
    serve({
      "GET 1/": [live({}, [RATE, BUDGET])],
      "POST 1/refresh/": [recorded.refresh, failure(500)],
    });
    const release = hold("POST 1/refresh/");
    const element = mount("1");
    await settle();
    expect(component(element, "rate")).toBe("1.08");
    release();
    await settle();
    expect(refreshes()).toBe(2);
    expect(component(element, "rate")).toBe("");
    expect(component(element, "rows")).toBe("7");
    expect(find(element, "unread").hidden).toBe(false);
    expect(find(element, "withheld").hidden).toBe(false);
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.refreshFailed);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(refreshes()).toBe(2);
  });

  it("does not start over after a first leg the server refuses with a 409", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [recorded.snapshotRefresh] });
    const element = mount("1");
    await settle();
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.refreshFailed);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(refreshes()).toBe(1);
  });

  it("counts a path the second leg still leaves to the browser as not read", async () => {
    serve({ "GET 1/": [live({}, [RATE])], "POST 1/refresh/": [recorded.refresh] });
    const element = mount("1");
    const ended = heard(element, "ag-ui-widget-refreshed");
    await settle();
    expect(refreshes()).toBe(2);
    expect(component(element, "rate")).toBe("");
    expect(ended).toEqual([{ id: "1", ok: 1, refused: 1, unread: 1 }]);
  });

  it("starts over once when the server kept nothing for the second leg", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [
        recorded.refresh,
        recorded.secondLegAgain,
        recorded.refresh,
        recorded.secondLegAgain,
        recorded.refresh,
      ],
    });
    mount("1");
    await settle();
    expect(refreshes()).toBe(2);
    await vi.advanceTimersByTimeAsync(90_999);
    expect(refreshes()).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(4);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(refreshes()).toBe(4);
  });

  it("keeps a notice up through both legs, and takes it down once all is read", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [
        read([{ path: "/budget", status: "refused" }]),
        read([{ path: "/rate", status: "client" }]),
        ALL_READ,
      ],
    });
    const element = mount("1");
    await settle();
    expect(find(element, "withheld").hidden).toBe(false);
    element.registerTool(tool("slow"));
    const second = element.refresh();
    await settle();
    await second;
    expect(refreshes()).toBe(3);
    expect(find(element, "withheld").hidden).toBe(true);
    expect(find(element, "unread").hidden).toBe(true);
  });

  it("never takes a notice down while a second leg is awaited", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [
        read([{ path: "/budget", status: "refused" }]),
        read(
          [
            { path: "/budget", status: "ok", value: 1 },
            { path: "/invoices", status: "ok", value: [] },
            { path: "/rate", status: "client" },
          ],
          [{ id: "c1", tool: "slow", args: {} }],
        ),
        ALL_READ,
      ],
    });
    const element = mount("1");
    let answer = (_: unknown): void => {};
    element.registerTool(
      tool("slow", {
        handler: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      }),
    );
    await settle();
    void element.refresh();
    await settle();
    expect(find(element, "withheld").hidden).toBe(false);
    answer(1);
    await settle();
    expect(find(element, "withheld").hidden).toBe(true);
  });

  it("drops a refresh whose widget went while the browser's tools or the second leg ran", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "GET 3/": [recorded.detailSnapshot],
      "POST 1/refresh/": [recorded.refresh],
    });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    const ended = heard(element, "ag-ui-widget-refreshed");
    let answer = (_: unknown): void => {};
    element.registerTool(
      tool("read_selection", {
        handler: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      }),
    );
    await settle();
    element.setAttribute("widget-id", "3");
    await settle();
    answer(1);
    await settle();
    expect(refreshes()).toBe(1);

    element.setAttribute("widget-id", "1");
    await settle();
    const second = hold("POST 1/refresh/");
    answer(1);
    await settle();
    expect(refreshes()).toBe(3);
    element.setAttribute("widget-id", "3");
    second();
    await settle();
    expect([errors, ended]).toEqual([[], []]);
    expect(said(element)).toBe("");
  });

  it("draws the surface again, or not at all, when a host's component throws at new data", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let broken = (_: unknown): boolean => false;
    const catalog: A2uiHostCatalog = {
      ...CATALOG,
      components: { Picky: { properties: {} } },
      renderers: {
        Picky: (component, scope) => {
          const node = document.createElement("div");
          let drawn = false;
          scope.watch(component["value"], (value) => {
            if (broken(drawn)) {
              throw new Error("picky");
            }
            drawn = true;
            node.textContent = String(value);
          });
          return node;
        },
      },
    };
    const picky = { id: "picky", component: "Picky", value: { "@path": "/budget" } };
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 }, [picky])],
      "POST 1/refresh/": [ALL_READ, recorded.secondLeg],
    });
    const element = mount("1");
    element.catalog = catalog;
    broken = (drawn) => drawn === true;
    await settle();
    expect(component(element, "picky")).toBe("901");
    broken = () => true;
    await element.refresh();
    expect(find(element, "surface").childElementCount).toBe(0);
    expect(warn).toHaveBeenCalled();
  });
});

describe("acting", () => {
  /** A host's control that sends its action whatever the gate says. */
  const RAW: A2uiHostCatalog = {
    ...CATALOG,
    components: { Raw: { properties: {} } },
    renderers: {
      Raw: (component, scope) => {
        const node = document.createElement("button");
        node.addEventListener("click", () => scope.act(component["action"], component));
        return node;
      },
    },
  };
  const raw = (id: string, name: string): Body => ({
    id,
    component: "Raw",
    action: { event: { name } },
  });
  const posts = () => count("POST 1/actions/");
  const pay = (element: AgUiWidget) =>
    find(element, "surface").querySelector("button") as HTMLButtonElement;
  const press = (element: AgUiWidget, id: string) =>
    (find(element, "surface").querySelector(`[data-a2ui-id="${id}"]`) as HTMLElement).click();

  it("sends no action the widget binds to nothing, and one at a time, whatever draws it", async () => {
    serve({
      "GET 1/": [live({}, [raw("go", "mark_paid"), raw("none", "archive")])],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.actionOk],
    });
    const element = mount("1");
    element.catalog = RAW;
    await settle();
    press(element, "none");
    find(element, "surface").click();
    await settle();
    expect(posts()).toBe(0);
    const release = hold("POST 1/actions/");
    press(element, "go");
    press(element, "go");
    await settle();
    expect(posts()).toBe(1);
    expect(said(element)).toBe("Working...");
    release();
    await settle();
    press(element, "go");
    await settle();
    expect(posts()).toBe(2);
  });

  it("holds back named events alone, not a control that sends none", async () => {
    const other = { component: "Button", child: "t" };
    const local = { ...other, id: "local", action: { functionCall: { "@call": "openUrl" } } };
    serve({
      "GET 1/": [live({}, [{ ...other, id: "idle" }, local])],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    hold("POST 1/actions/");
    pay(element).click();
    await settle();
    const disabled = (id: string) =>
      find(element, "surface").querySelector<HTMLButtonElement>(`[data-a2ui-id="${id}"] button`)
        ?.disabled;
    expect(["pay", "idle", "local"].map(disabled)).toEqual([true, false, false]);
  });

  it("says an action is done until the interval reads the widget again", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [ALL_READ, ALL_READ, failure(429, "5"), ALL_READ],
      "POST 1/actions/": [recorded.actionOk],
    });
    const element = mount("1", { "refresh-seconds": "10" });
    await settle();
    pay(element).click();
    await settle();
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe("Done.");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(refreshes()).toBe(3);
    expect(said(element)).toBe("Done.");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(refreshes()).toBe(4);
    expect(said(element)).toBe("");
  });

  it("says why an action failed until the viewer acts again or asks for a refresh", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [
        failure(500),
        { ...recorded.actionUnavailable, body: { status: "refused" } },
      ],
    });
    const element = mount("1", { "refresh-seconds": "10" });
    await settle();
    pay(element).click();
    await settle();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(refreshes()).toBe(3);
    expect(said(element)).toBe("That did not work.");
    const answer = hold("POST 1/actions/");
    pay(element).click();
    expect(said(element)).toBe("Working...");
    answer();
    await settle();
    expect(said(element)).toBe("You may not do this.");
    find(element, "refresh").click();
    await settle();
    expect(said(element)).toBe("Refreshed.");
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(false);
  });

  it("posts nothing when the viewer declines, and lets the control work again", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.consent],
    });
    const element = mount("1");
    const acted = heard(element, "ag-ui-widget-acted");
    await settle();
    pay(element).click();
    await settle();
    expect(find(element, "consent-prompt").textContent).toBe("Run this action?");
    find(element, "consent-decline").click();
    await settle();
    expect(posts()).toBe(1);
    expect(find(element, "consent")).toBeNull();
    expect(pay(element).disabled).toBe(false);
    expect(acted).toEqual([]);
    expect(said(element)).toBe("");
  });

  it("asks again when the call changed since the viewer agreed, with the new token alone", async () => {
    const changed = structuredClone(recorded.consent);
    Object.assign(changed.body.consent, { token: "consent-token-2", prompt: "Really?" });
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.consent, changed, recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    pay(element).click();
    await settle();
    find(element, "consent-agree").click();
    await settle();
    expect(find(element, "consent-prompt").textContent).toBe("Really?");
    expect(posts()).toBe(2);
    find(element, "consent-agree").click();
    await settle();
    expect(
      sent.filter(({ route }) => route === "POST 1/actions/").map(({ body }) => body),
    ).toMatchObject([
      { name: "mark_paid" },
      { consent: "consent-token-1" },
      { consent: "consent-token-2" },
    ]);
    expect(sent.find(({ route }) => route === "POST 1/actions/")?.body).not.toHaveProperty(
      "consent",
    );
  });

  it.each([
    ["refused", "You may not do this."],
    ["unavailable", "This can no longer be done here."],
    ["failed", "That did not work."],
  ])("says an action that was %s, and refreshes nothing", async (status, line) => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [{ ...recorded.actionUnavailable, body: { status } }],
    });
    const element = mount("1");
    const acted = heard(element, "ag-ui-widget-acted");
    await settle();
    pay(element).click();
    await settle();
    expect(said(element)).toBe(line);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(acted).toEqual([{ id: "1", name: "mark_paid", status }]);
    expect(refreshes()).toBe(1);
  });

  it("says an action whose request failed, or whose answer names no call in full", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [
        failure(500),
        { ...recorded.consent, body: { status: "consent", consent: { token: "t" } } },
      ],
    });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    for (const status of [500, 200]) {
      await settle();
      pay(element).click();
      await settle();
      expect(said(element)).toBe("That did not work.");
      expect(errors.at(-1)).toEqual({ id: "1", during: "action", status });
      expect(pay(element).disabled).toBe(false);
    }
  });

  it("puts a refresh read before the action aside for one read after it", async () => {
    serve({
      "GET 1/": [live({}, [BUDGET])],
      "POST 1/refresh/": [ALL_READ, read([{ path: "/budget", status: "ok", value: 902 }])],
      "POST 1/actions/": [recorded.actionOk],
    });
    const before = hold("POST 1/refresh/");
    const element = mount("1");
    await settle();
    pay(element).click();
    await settle();
    expect(refreshes()).toBe(2);
    expect(component(element, "budget")).toBe("902");
    before();
    await settle();
    expect(component(element, "budget")).toBe("902");
  });

  it("applies the messages an answer carries, drawing again only what changed shape", async () => {
    const ok = (operation: Body): Recorded => ({
      ...recorded.actionOk,
      body: { status: "ok", operations: [{ version: "1.0", ...operation }] },
    });
    serve({
      "GET 1/": [live({ paths: [] }, [BUDGET])],
      "POST 1/actions/": [
        ok({ updateDataModel: { surfaceId: "invoices", path: "/budget", value: 3 } }),
        ok({
          updateComponents: {
            surfaceId: "invoices",
            components: [{ id: "note", component: "Text", text: "New" }],
          },
        }),
      ],
    });
    const element = mount("1");
    await settle();
    const control = pay(element);
    control.click();
    await settle();
    expect(component(element, "budget")).toBe("3");
    expect(pay(element)).toBe(control);
    control.click();
    await settle();
    expect(component(element, "note")).toBe("New");
    expect(refreshes()).toBe(0);
  });

  it("takes no action of a surface that is no longer shown, and no answer to one", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "GET 3/": [recorded.detailSnapshot],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.consent],
    });
    const element = mount("1");
    await settle();
    const control = pay(element);
    const release = hold("POST 1/actions/");
    control.click();
    await settle();
    element.setAttribute("widget-id", "3");
    await settle();
    release();
    await settle();
    expect(find(element, "consent")).toBeNull();

    element.setAttribute("widget-id", "1");
    await settle();
    const old = pay(element);
    element.setAttribute("widget-id", "3");
    await settle();
    old.click();
    await settle();
    expect(posts()).toBe(1);
  });
});

describe("pinning", () => {
  it("pins and unpins for the viewer, one request at a time", async () => {
    const done = { status: 200, retryAfter: null, body: {} };
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "PUT 1/pin/": [done],
      "DELETE 1/pin/": [done],
    });
    const element = mount("1");
    const pinned = heard(element, "ag-ui-widget-pinned");
    await settle();
    const pin = find(element, "pin");
    expect(pin.getAttribute("aria-pressed")).toBe("true");
    pin.click();
    pin.click();
    expect(pin.getAttribute("aria-pressed")).toBe("false");
    await settle();
    pin.click();
    await settle();
    expect(routes().slice(2)).toEqual(["DELETE 1/pin/", "PUT 1/pin/"]);
    expect(pinned).toEqual([
      { id: "1", pinned: false },
      { id: "1", pinned: true },
    ]);
  });

  it("puts the pin back when the server did not keep it, and clears the line on the next try", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "GET 3/": [recorded.detailSnapshot],
      "POST 1/refresh/": [ALL_READ],
      "DELETE 1/pin/": [failure(500)],
    });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    const pin = find(element, "pin");
    pin.click();
    await settle();
    expect(pin.getAttribute("aria-pressed")).toBe("true");
    expect(said(element)).toBe("Could not change the pin.");
    expect(errors).toEqual([{ id: "1", during: "pin", status: 500 }]);

    const release = hold("DELETE 1/pin/");
    pin.click();
    expect(said(element)).toBe("");
    await settle();
    element.setAttribute("widget-id", "3");
    await settle();
    release();
    await settle();
    expect(errors).toHaveLength(1);
    expect(pin.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("a pin of the same widget elsewhere on the page", () => {
  const pressed = (element: AgUiWidget) => find(element, "pin").getAttribute("aria-pressed");
  const done = { status: 200, retryAfter: null, body: {} };
  const routesOfTwo = () => ({
    "GET 1/": [recorded.detail],
    "GET 3/": [recorded.detailSnapshot],
    "POST 1/refresh/": [ALL_READ],
    "DELETE 1/pin/": [done],
  });

  it("shows on every drawing of it, however its URL is spelled, and on no other widget", async () => {
    serve(routesOfTwo());
    const [one, same, other] = [mount("1"), mount("1"), mount("3")];
    same.setAttribute("data-widgets-url", new URL(URL_BASE, document.baseURI).href.slice(0, -1));
    await settle();
    const asked = sent.length;
    find(one, "pin").click();
    await settle();
    expect([one, same].map(pressed)).toEqual(["false", "false"]);
    expect(sent).toHaveLength(asked + 1);

    const detail = { id: "1", pinned: true };
    for (const url of ["/another/", null]) {
      const elsewhere = document.createElement("div");
      if (url !== null) {
        elsewhere.setAttribute("data-widgets-url", url);
      }
      document.body.append(elsewhere);
      elsewhere.dispatchEvent(new CustomEvent("ag-ui-widget-pinned", { detail, bubbles: true }));
    }
    expect([one, same].map(pressed)).toEqual(["false", "false"]);
    same.dispatchEvent(new CustomEvent("ag-ui-widget-pinned", { detail, bubbles: true }));
    expect([one, same, other].map(pressed)).toEqual(["true", "true", "false"]);
  });

  it("is not heard by a widget that has an id and no URL yet", async () => {
    serve(routesOfTwo());
    const [one, bare] = [mount("1"), mount("1")];
    bare.removeAttribute("data-widgets-url");
    await settle();
    one.dispatchEvent(
      new CustomEvent("ag-ui-widget-pinned", { detail: { id: "1", pinned: true }, bubbles: true }),
    );
    expect(pressed(bare)).toBe("false");
  });

  it("waits for what a press of its own comes to, and hears nothing once off the page", async () => {
    serve(routesOfTwo());
    const [one, other] = [mount("1"), mount("1")];
    await settle();
    const tell = (pinned: boolean) =>
      other.dispatchEvent(
        new CustomEvent("ag-ui-widget-pinned", { detail: { id: "1", pinned }, bubbles: true }),
      );
    const release = hold("DELETE 1/pin/");
    find(one, "pin").click();
    tell(true);
    expect(pressed(one)).toBe("false");
    release();
    await settle();
    tell(true);
    expect(pressed(one)).toBe("true");
    one.remove();
    tell(false);
    expect(pressed(one)).toBe("true");
  });
});

describe("applyOutcomes", () => {
  const data = { a: [1, 2, { b: 3 }], c: { d: 4, e: 5 }, f: 6 };
  const gone = (...paths: string[]) => paths.map((path) => ({ path, status: "refused" as const }));

  it.each([
    ["an object's key", ["/c/d"], { ...data, c: { e: 5 } }],
    ["an array's item, the others in their places", ["/a/0"], { ...data, a: [null, 2, { b: 3 }] }],
    ["inside an array's item", ["/a/2/b"], { ...data, a: [1, 2, {}] }],
    ["the root", [""], {}],
    ["the root as a slash", ["/"], {}],
    ["nothing where there is nothing", ["/x", "/x/y", "/a/9", "/a/x", "/f/g"], data],
  ])("empties %s", (_, paths, left) => {
    expect(applyOutcomes(data, gone(...paths))).toEqual(left);
    expect(data.a[0]).toBe(1);
  });

  it("fills the shallowest first, then empties, whatever order they come in", () => {
    const outcomes = [
      { path: "/c/d", status: "failed" as const },
      { path: "/c/e", status: "ok" as const, value: 8 },
      { path: "/c", status: "ok" as const, value: { d: 1, e: 2, g: null } },
      { path: "/f", status: "client" as const },
    ];
    expect(applyOutcomes(data, outcomes)).toEqual({ ...data, c: { e: 8, g: null } });
  });

  it("makes a missing object, never a missing item, and never a prototype", () => {
    const ok = (path: string) => [{ path, status: "ok" as const, value: 1 }];
    expect(applyOutcomes({}, ok("/x/y"))).toEqual({ x: { y: 1 } });
    expect(applyOutcomes({ a: [0] }, ok("/a/0"))).toEqual({ a: [1] });
    expect(applyOutcomes({ a: [0] }, ok("/a/1"))).toEqual({ a: [0] });
    expect(applyOutcomes({}, ok(""))).toBe(1);
    const shown = applyOutcomes({}, ok("/__proto__/polluted"));
    expect(Object.hasOwn(shown as object, "__proto__")).toBe(true);
    expect(({} as Body)["polluted"]).toBeUndefined();
  });
});

describe("runClientCalls", () => {
  const call = { id: "c1", tool: "read", args: { scope: "page" } };
  const run = (change: Partial<ClientTool>) => {
    const tools = new ClientToolRegistry();
    tools.register(tool("read", change));
    return runClientCalls([call], tools);
  };

  it("runs a tool that says it is refreshable, with the call's arguments", async () => {
    const handler = vi.fn(() => ({ selection: "invoice 7" }));
    expect(await run({ handler })).toEqual({ c1: { selection: "invoice 7" } });
    expect(handler).toHaveBeenCalledWith({ scope: "page" }, "c1");
  });

  it("never runs a destructive tool, whatever it says of itself", async () => {
    const handler = vi.fn(() => 1);
    const parameters = { type: "object", "x-destructive": true };
    expect(await run({ handler, parameters })).toEqual({});
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    ["throws", () => Promise.reject(new Error("no"))],
    ["returns nothing", () => undefined],
    ["returns what JSON cannot carry", () => 1n],
  ])("leaves out a call whose tool %s", async (_, handler) => {
    expect(await run({ handler })).toEqual({});
  });

  it("leaves out a call for a tool the page does not hold", async () => {
    expect(await runClientCalls([call], new ClientToolRegistry())).toEqual({});
  });

  it("waits ten seconds for a tool that hangs, and answers without it", async () => {
    const ended = vi.fn();
    void run({ handler: () => new Promise(() => {}) }).then(ended);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toHaveBeenCalledWith({});
  });
});

describe("RefreshClock", () => {
  it("times a wait longer than a timer can in turns", async () => {
    const due = vi.fn();
    const clock = new RefreshClock(due);
    clock.plan(2_200_000);
    await vi.advanceTimersByTimeAsync(2_199_999_999);
    expect(due).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(due).toHaveBeenCalledTimes(1);
    expect(clock.wait).toBe(0);
  });
});

describe("WidgetClient", () => {
  const signal = new AbortController().signal;
  const answering = (body: BodyInit | null, status = 200) => {
    const request = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(body, { status }),
    );
    return { request, client: new WidgetClient("/w", "a/b", request) };
  };

  it("asks the widget's own routes, its id encoded, under a URL with or without its slash", async () => {
    const { client, request } = answering(null, 204);
    await client.pin(signal);
    await client.unpin(signal);
    expect(request.mock.calls.map(([url, init]) => `${init.method} ${url}`)).toEqual([
      "PUT /w/a%2Fb/pin/",
      "DELETE /w/a%2Fb/pin/",
    ]);
  });

  it("never throws: a request or a body that fails is an answer with no body", async () => {
    const none = { body: null, status: null, retryAfter: null };
    const thrown = new WidgetClient("/w/", "1", () => {
      throw new Error("getHeaders");
    });
    expect(await thrown.fetch(signal)).toEqual(none);
    const down = new WidgetClient("/w/", "1", () => Promise.reject(new TypeError("down")));
    expect(await down.refresh(signal)).toEqual(none);
    expect(await answering("<html>").client.fetch(signal)).toEqual({ ...none, status: 200 });
  });

  it("reads a widget as far as it says, and holds it to a floor where it says none", async () => {
    const body = {
      operations: [],
      minRefreshSeconds: -1,
      paths: [null, { binding: "bound" }, { path: "/a", binding: "bound" }],
      actions: "none",
    };
    const { client } = answering(JSON.stringify(body));
    expect((await client.fetch(signal)).body).toEqual({
      title: "",
      live: false,
      savedAt: null,
      savedBy: null,
      pinned: false,
      operations: [],
      bound: ["/a"],
      frozen: [],
      unbound: [],
      minRefreshSeconds: 60,
    });
  });

  it("reads an outcome it does not know, or an ok with no value, as failed", async () => {
    const paths = [
      { path: "/a", status: "ok" },
      { path: "/b", status: "soon" },
      { path: "/c", status: "ok", value: null },
      { status: "ok", value: 1 },
      null,
    ];
    const clientCalls = [{ id: "c1", tool: "t" }, null, { id: "c2", tool: "t", args: {} }];
    const { client } = answering(JSON.stringify({ paths, clientCalls }));
    expect((await client.refresh(signal)).body).toEqual({
      outcomes: [
        { path: "/a", status: "failed" },
        { path: "/b", status: "failed" },
        { path: "/c", status: "ok", value: null },
      ],
      calls: [{ id: "c2", tool: "t", args: {} }],
    });
  });

  it.each([
    ["refresh", []],
    ["refresh", {}],
    ["act", []],
    ["act", { status: "done" }],
    ["act", { status: "consent" }],
    ["act", { status: "consent", consent: { token: "t", tool: 1, arguments: {} } }],
    ["act", { status: "consent", consent: { token: "t", tool: "x", arguments: [] } }],
  ] as const)("takes no %s answer of another shape %#", async (what, body) => {
    const { client } = answering(JSON.stringify(body));
    const action = {
      name: "a",
      surfaceId: "s",
      sourceComponentId: "c",
      timestamp: "",
      context: {},
    };
    const answer = what === "act" ? client.act(action, null, signal) : client.refresh(signal);
    expect((await answer).body).toBeNull();
  });
});

describe("consentCard", () => {
  it("spells out what cannot be seen in the tool and the arguments", () => {
    const consent = {
      token: "t",
      tool: "pay\u200b",
      arguments: { to: "a\u202eb\u2028", tag: "\u{e0041}" },
      prompt: null,
    };
    const card = consentCard(consent, DEFAULT_WIDGET_STRINGS, () => {});
    expect(card.querySelector("#consent-tool")?.textContent).toBe("It runs pay\\u200b with:");
    const shown = card.querySelector("#consent-arguments")?.textContent ?? "";
    expect(shown).toContain(String.raw`"a\u202eb\u2028"`);
    expect(JSON.parse(shown)).toEqual(consent.arguments);
  });
});

describe("defineWidget", () => {
  it("throws naming the tag when another class holds it", () => {
    vi.spyOn(customElements, "get").mockReturnValue(class extends HTMLElement {});
    expect(() => defineWidget()).toThrow("<ag-ui-widget> is already defined by another class");
  });
});
