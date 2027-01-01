import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { A2uiHostCatalog } from "../src/a2ui/a2ui_host_catalog.js";
import { validateBody } from "../src/conformance/validate.js";
import { WIDGET_TAG } from "../src/constants.js";
import { type ClientTool, ClientToolRegistry } from "../src/tools/client_tool_registry.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import { applyOutcomes } from "../src/widget/apply_outcomes.js";
import { consentCard } from "../src/widget/consent_card.js";
import { defineWidget } from "../src/widget/define_widget.js";
import { RefreshClock } from "../src/widget/refresh_clock.js";
import { runClientCalls } from "../src/widget/run_client_calls.js";
import type { WidgetRefreshedDetail } from "../src/widget/types.js";
import { WidgetClient } from "../src/widget/widget_client.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";
import recorded from "./fixtures/widgets.json";
import { ASKED_VALUES } from "./helpers/asked_values.js";

interface Recorded {
  readonly status: number;
  readonly retryAfter: string | null;
  readonly body: unknown;
  /** The body's source, for a number that JSON.stringify could not write. */
  readonly raw?: string;
}

type Body = Record<string, unknown>;

const URL_BASE = "/agent/widgets/";
const CATALOG = {
  catalogId: recorded.detail.body.catalogId,
  components: {},
  renderers: {},
};

/** A fresh `Response` carrying what the server sent. */
function reply({ status, retryAfter, body, raw }: Recorded): Response {
  return new Response(status === 204 ? null : (raw ?? JSON.stringify(body)), {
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

/** Answer each `METHOD path` from its queue, the last entry again once it is the only one left; status 0 is no answer. */
function serve(routes: Record<string, Recorded[]>): void {
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const route = `${init.method} ${path.slice(URL_BASE.length)}`;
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
    if (next.status === 0) {
      throw new TypeError("down");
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
  return element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const routes = () => sent.map(({ route }) => route);
const count = (route: string) => routes().filter((each) => each === route).length;
const refreshes = () => count("POST 1/refresh/");
const surface = (element: AgUiWidget) => find(element, "surface").textContent ?? "";
const said = (element: AgUiWidget) => find(element, "status").textContent;
const component = (element: AgUiWidget, id: string) =>
  find(element, "surface").querySelector(`[data-a2ui-id="${id}"]`)?.textContent;

/** When a widget of the page last read its data; null before, and where none of it was read. */
let readAt: number | null;
const noteRead = (event: Event): void => {
  readAt = (event as CustomEvent<WidgetRefreshedDetail>).detail.ok > 0 ? Date.now() : null;
};

/** What a refresh that failed says of the data it leaves, read at `time`. */
function old(
  key: "refreshFailed" | "refreshRetrying" | "refreshSignInExpired",
  time: number | null = readAt,
): string {
  const words = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  return DEFAULT_WIDGET_STRINGS[key].replace(
    "{time}",
    time === null ? "before" : words.format(time),
  );
}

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
  readAt = null;
  document.addEventListener("ag-ui-widget-refreshed", noteRead);
  sent = [];
  holding = new Map();
  defineWidget();
});

afterEach(() => {
  document.removeEventListener("ag-ui-widget-refreshed", noteRead);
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

  it("tells the console once for each element of a tool it could not run, however often it refreshes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { refresh, secondLeg } = recorded;
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [refresh, secondLeg, refresh, secondLeg, refresh, secondLeg],
    });
    const element = mount("1");
    await settle();
    const told = [[expect.stringContaining('"read_selection" gave no data: it is not registered')]];
    expect(warn.mock.calls).toEqual(told);
    await vi.advanceTimersByTimeAsync(recorded.detail.body.minRefreshSeconds * 1000);
    await element.refresh();
    expect(refreshes()).toBe(4);
    expect(warn.mock.calls).toEqual(told);
    mount("1");
    await settle();
    expect(refreshes()).toBe(6);
    expect(warn.mock.calls).toEqual([...told, ...told]);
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
    [failure(401), "signInExpired", 401],
    [failure(403), "forbidden", 403],
    [failure(500), "failed", 500],
    [{ ...recorded.detail, body: [] }, "failed", 200],
    [live({ operations: "none" }), "failed", 200],
    [live({ operations: [] }), "failed", 200],
    [undefined, "retrying", null],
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
    expect(said(element)).toBe("It refreshes again in 90 seconds.");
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
      expect(said(element)).toBe("It refreshes again in 7 seconds.");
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
    expect(said(element)).toBe(old("refreshFailed"));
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
    expect(said(element)).toBe(old("refreshRetrying"));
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
    expect(said(element)).toBe(old("refreshFailed"));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(refreshes()).toBe(2);
  });

  it("does not start over after a first leg the server refuses with a 409", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [recorded.snapshotRefresh] });
    const element = mount("1");
    await settle();
    expect(said(element)).toBe(old("refreshFailed"));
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
    for (const [status, line] of [
      [500, "That did not work."],
      [200, DEFAULT_WIDGET_STRINGS.actionUnanswered],
    ] as const) {
      await settle();
      pay(element).click();
      await settle();
      expect(said(element)).toBe(line);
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
    const done = { status: 204, retryAfter: null, body: null };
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

  it.each([
    ["unpin", "DELETE 1/pin/", true],
    ["pin", "PUT 1/pin/", false],
  ])("does not take a 200 page for a saved %s, and puts the button back", async (_, route, was) => {
    const login = { status: 200, retryAfter: null, body: null, raw: "<html>Sign in</html>" };
    serve({
      "GET 1/": [live({ pinned: was })],
      "POST 1/refresh/": [ALL_READ],
      [route]: [login],
    });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    const pinned = heard(element, "ag-ui-widget-pinned");
    await settle();
    const pin = find(element, "pin");
    pin.click();
    await settle();
    expect(pin.getAttribute("aria-pressed")).toBe(String(was));
    expect(said(element)).toBe("Could not change the pin.");
    expect(errors).toEqual([{ id: "1", during: "pin", status: 200 }]);
    expect(pinned).toEqual([]);
  });
});

describe("a widget that was updated since it was drawn", () => {
  const FLOOR = recorded.detail.body.minRefreshSeconds;
  /** The same answer, for one version of the widget. */
  const of = (version: unknown, answer: Recorded): Recorded => ({
    ...answer,
    body: { ...(answer.body as Body), version },
  });
  const drawn = (version: unknown, title: string, change: Body = {}): Recorded =>
    of(version, live({ title, ...change }, [BUDGET], { budget: 100 }));
  const fetches = () => count("GET 1/");
  const title = (element: AgUiWidget) => find(element, "title").textContent;
  const pay = (element: AgUiWidget) =>
    find(element, "surface").querySelector("button") as HTMLButtonElement;
  const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

  it("fetches it again, and writes none of the new data into the old drawing", async () => {
    serve({
      "GET 1/": [drawn(1, "Old"), drawn(2, "New")],
      "POST 1/refresh/": [of(2, ALL_READ)],
    });
    const load = hold("GET 1/");
    const element = mount("1");
    const loaded = heard(element, "ag-ui-widget-loaded");
    const refreshed = heard(element, "ag-ui-widget-refreshed");
    await settle();
    const fetchedAgain = hold("GET 1/");
    load();
    await settle();
    expect(surface(element)).toBe("");
    expect(refreshed).toEqual([]);

    fetchedAgain();
    await settle();
    expect([title(element), component(element, "budget")]).toEqual(["New", "100"]);
    expect(loaded).toHaveLength(2);
    // The refresh of the new drawing waits for the server's floor by itself.
    expect([fetches(), refreshes()]).toEqual([2, 1]);
    await pass(FLOOR);
    expect(component(element, "budget")).toBe("901");
    expect([fetches(), refreshes()]).toEqual([2, 2]);
    expect(refreshed).toHaveLength(1);
  });

  it("does the same where only the second leg is of another version", async () => {
    const calls = [{ id: "c1", tool: "read_rate", args: {} }];
    const first = read(
      [
        { path: "/budget", status: "ok", value: 200 },
        { path: "/rate", status: "client" },
      ],
      calls,
    );
    serve({
      "GET 1/": [drawn(1, "Old"), drawn(2, "New")],
      "POST 1/refresh/": [of(1, first), of(2, ALL_READ)],
    });
    const load = hold("GET 1/");
    const element = mount("1");
    element.registerTool(tool("read_rate"));
    await settle();
    const fetchedAgain = hold("GET 1/");
    load();
    await settle();
    expect(refreshes()).toBe(2);
    expect(surface(element)).toBe("");
    fetchedAgain();
    await settle();
    expect([title(element), component(element, "budget")]).toEqual(["New", "100"]);
  });

  it("runs no tool for a first leg of another version until that one is drawn", async () => {
    const handler = vi.fn(() => 1);
    const calls = [{ id: "c1", tool: "read_rate", args: {} }];
    serve({
      "GET 1/": [drawn(1, "Old"), drawn(2, "New")],
      "POST 1/refresh/": [
        of(2, read([{ path: "/rate", status: "client" }], calls)),
        of(2, ALL_READ),
      ],
    });
    const load = hold("GET 1/");
    const element = mount("1");
    element.registerTool(tool("read_rate", { handler }));
    await settle();
    const fetchedAgain = hold("GET 1/");
    load();
    await settle();
    expect([fetches(), refreshes()]).toEqual([2, 1]);
    expect(handler).not.toHaveBeenCalled();
    fetchedAgain();
    await settle();
    // Its second leg is no refresh of its own to the server.
    expect(sent.at(-1)).toEqual({
      route: "POST 1/refresh/",
      body: { clientResults: { c1: 1 } },
    });
    expect([fetches(), refreshes(), handler.mock.calls.length]).toEqual([2, 2, 1]);
    expect(component(element, "budget")).toBe("901");
  });

  it("runs none either where the fetch is of a third version", async () => {
    const handler = vi.fn(() => 1);
    const calls = [{ id: "c1", tool: "read_rate", args: {} }];
    serve({
      "GET 1/": [drawn(1, "Old"), drawn(3, "New")],
      "POST 1/refresh/": [of(2, read([{ path: "/rate", status: "client" }], calls))],
    });
    const element = mount("1");
    element.registerTool(tool("read_rate", { handler }));
    await settle();
    expect(handler).not.toHaveBeenCalled();
    expect([fetches(), refreshes()]).toEqual([2, 1]);
  });

  it.each([
    ["neither answer", undefined, undefined],
    ["the fetch", undefined, 2],
    ["the refresh", 1, undefined],
    ["a fetch that is no integer", "1", 2],
    ["a refresh that is no integer", 1, 1.5],
  ])("refreshes as ever where the version is missing from %s", async (_, fetched, answered) => {
    serve({
      "GET 1/": [drawn(fetched, "Old")],
      "POST 1/refresh/": [of(answered, ALL_READ)],
    });
    const element = mount("1");
    await settle();
    expect(component(element, "budget")).toBe("901");
    expect([fetches(), refreshes()]).toEqual([1, 1]);
  });

  /**
   * A widget whose refreshes answer versions that no fetch did. The last one agrees, past
   * what a test asks for, so that a loop ends in a failed count and not in a hung run.
   */
  const neverAgrees = (): void =>
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: 0 })],
      "POST 1/refresh/": [2, 3, 4, 5, 6, 7, 8, 9, 1].map((version) => of(version, ALL_READ)),
    });

  it("fetches again exactly once without refresh-seconds, from a server that never agrees", async () => {
    neverAgrees();
    const element = mount("1");
    const failed = heard(element, "ag-ui-widget-error");
    await settle();
    expect([fetches(), refreshes()]).toEqual([2, 2]);
    expect(failed).toEqual([{ id: "1", during: "refresh", status: 200 }]);
    expect(said(element)).toBe(old("refreshFailed"));
    expect(component(element, "budget")).toBe("100");

    await pass(24 * 60 * 60);
    expect([fetches(), refreshes()]).toEqual([2, 2]);
  });

  it("fetches once per two refreshes at the pace of refresh-seconds, from a server that never agrees", async () => {
    neverAgrees();
    const element = mount("1", { "refresh-seconds": "10" });
    await settle();
    expect([fetches(), refreshes()]).toEqual([2, 2]);
    // Nothing is fetched until a planned refresh, which waits for the interval after a failure.
    await pass(9.999);
    expect([fetches(), refreshes()]).toEqual([2, 2]);
    await pass(0.001);
    expect([fetches(), refreshes()]).toEqual([3, 4]);
    await pass(9.999);
    expect([fetches(), refreshes()]).toEqual([3, 4]);
    await pass(0.001);
    expect([fetches(), refreshes()]).toEqual([4, 6]);

    // Nor until a pressed one.
    find(element, "refresh").click();
    await settle();
    expect([fetches(), refreshes()]).toEqual([5, 8]);
  });

  it("recovers by itself from two saves before the next allowed refresh", async () => {
    serve({
      "GET 1/": [drawn(1, "One"), drawn(2, "Two"), drawn(3, "Three")],
      "POST 1/refresh/": [2, 3, 3, 3].map((version) => of(version, ALL_READ)),
    });
    const element = mount("1", { "refresh-seconds": String(FLOOR) });
    await settle();
    // Saved again before the refresh of the second version's drawing was let through.
    await pass(FLOOR);
    expect([title(element), said(element)]).toEqual(["Two", old("refreshFailed")]);
    await pass(FLOOR);
    expect(title(element)).toBe("Three");
    await pass(FLOOR);
    expect([component(element, "budget"), said(element)]).toEqual(["901", ""]);
    expect(fetches()).toBe(3);
  });

  it("fetches again for Refresh where the new drawing's first refresh failed", async () => {
    serve({
      "GET 1/": [
        drawn(1, "One", { minRefreshSeconds: 0 }),
        drawn(2, "Two", { minRefreshSeconds: 0 }),
        drawn(3, "Three", { minRefreshSeconds: 0 }),
      ],
      "POST 1/refresh/": [of(2, ALL_READ), failure(500), of(3, ALL_READ)],
    });
    const element = mount("1");
    await settle();
    expect(said(element)).toBe(old("refreshFailed"));
    find(element, "refresh").click();
    await settle();
    expect([title(element), fetches()]).toEqual(["Three", 3]);
  });

  it("does not loop either where only the second legs disagree", async () => {
    const first = of(
      1,
      read([{ path: "/rate", status: "client" }], [{ id: "c", tool: "t", args: {} }]),
    );
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: 0 })],
      // The last one agrees, so that a loop ends in a failed count and not in a hung run.
      "POST 1/refresh/": [first, of(2, ALL_READ), first, of(2, ALL_READ), first, of(1, ALL_READ)],
    });
    const element = mount("1");
    element.registerTool(tool("t"));
    await settle();
    expect([fetches(), refreshes()]).toEqual([2, 4]);
    expect(said(element)).toBe(old("refreshFailed"));
  });

  it("fetches again for the next update, once a refresh agreed", async () => {
    serve({
      "GET 1/": [drawn(1, "One"), drawn(2, "Two"), drawn(3, "Three")],
      "POST 1/refresh/": [of(2, ALL_READ), of(2, ALL_READ), of(3, ALL_READ)],
    });
    const element = mount("1", { "refresh-seconds": String(FLOOR) });
    await settle();
    await pass(FLOOR);
    expect(title(element)).toBe("Two");
    await pass(FLOOR);
    expect(title(element)).toBe("Three");
    expect(fetches()).toBe(3);
  });

  it("ends the promise of refresh() once the new drawing is there", async () => {
    serve({
      "GET 1/": [drawn(1, "Old"), drawn(2, "New")],
      "POST 1/refresh/": [of(1, ALL_READ), of(2, ALL_READ)],
    });
    const element = mount("1");
    await settle();
    await pass(FLOOR);
    const done = vi.fn();
    void element.refresh().then(done);
    await settle();
    expect(title(element)).toBe("New");
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("lets an action on its way be answered first, and keeps what it came to", async () => {
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: 0 }), drawn(2, "New")],
      "POST 1/refresh/": [of(1, ALL_READ), of(2, ALL_READ)],
      "POST 1/actions/": [failure(500)],
    });
    const element = mount("1");
    await settle();
    const answered = hold("POST 1/actions/");
    pay(element).click();
    await settle();
    void element.refresh();
    await pass(30);
    // Put off, and not asked again and again meanwhile.
    expect([fetches(), refreshes()]).toEqual([1, 2]);
    expect([title(element), component(element, "budget")]).toEqual(["Old", "901"]);
    expect(said(element)).toBe(element.strings.acting);

    answered();
    await settle();
    expect(said(element)).toBe(element.strings.actionFailed);
    await pass(1);
    expect(title(element)).toBe("New");
    expect(said(element)).toBe(element.strings.actionFailed);
  });

  it.each([
    // The new drawing's own refresh is let through at once.
    [0, 4],
    [FLOOR, 3],
  ])("asks once after an action that ended ok, with a floor of %i", async (floor, asked) => {
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: floor }), drawn(2, "New")],
      "POST 1/refresh/": [of(1, ALL_READ), of(2, ALL_READ)],
      "POST 1/actions/": [recorded.actionOk],
    });
    const element = mount("1");
    const acted = heard(element, "ag-ui-widget-acted");
    await settle();
    await pass(FLOOR);
    const answered = hold("POST 1/actions/");
    pay(element).click();
    await settle();
    void element.refresh();
    await settle();
    answered();
    await settle();
    expect(acted).toHaveLength(1);
    expect(title(element)).toBe("New");
    expect([fetches(), refreshes()]).toEqual([2, asked]);
    await pass(5);
    expect([fetches(), refreshes()]).toEqual([2, asked]);
  });

  it("keeps an action's outcome through the new drawing's first refresh, floor 0", async () => {
    serve({
      "GET 1/": [
        drawn(1, "Old", { minRefreshSeconds: 0 }),
        drawn(2, "New", { minRefreshSeconds: 0 }),
      ],
      "POST 1/refresh/": [of(1, ALL_READ), of(2, ALL_READ)],
      "POST 1/actions/": [recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    pay(element).click();
    await settle();
    expect([title(element), fetches(), refreshes()]).toEqual(["New", 2, 3]);
    expect(said(element)).toBe(element.strings.actionOk);
    // The one after takes it down, as after an action that found no update.
    await element.refresh();
    expect(said(element)).toBe("");
  });

  it("keeps an open consent card, and fetches once it is answered", async () => {
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: 0 }), drawn(2, "New")],
      "POST 1/refresh/": [of(1, ALL_READ), of(2, ALL_READ)],
      "POST 1/actions/": [recorded.consent, failure(500)],
    });
    const element = mount("1");
    await settle();
    pay(element).click();
    await settle();
    void element.refresh();
    await pass(30);
    expect([fetches(), refreshes()]).toEqual([1, 2]);
    expect(find(element, "consent")).not.toBeNull();

    find(element, "consent-decline").click();
    await pass(1);
    expect(title(element)).toBe("New");

    // What was put off is done, so the next action that ends asks for nothing more.
    const before = refreshes();
    pay(element).click();
    await settle();
    await pass(FLOOR);
    expect(refreshes()).toBe(before);
  });

  it("says nothing of the refresh that found it, nor of the one before", async () => {
    serve({
      "GET 1/": [drawn(1, "Old"), drawn(2, "New"), drawn(3, "Newer")],
      "POST 1/refresh/": [1, 2, 2, 3].map((version) => of(version, ALL_READ)),
    });
    const element = mount("1");
    await settle();
    await pass(FLOOR);
    find(element, "refresh").click();
    await settle();
    expect([title(element), said(element)]).toEqual(["New", ""]);

    find(element, "refresh").click();
    await pass(FLOOR);
    expect(said(element)).toBe(element.strings.refreshed);
    await pass(FLOOR);
    await element.refresh();
    expect([title(element), said(element)]).toEqual(["Newer", ""]);
  });

  it("starts over with another widget", async () => {
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: 0 }), drawn(2, "New")],
      "POST 1/refresh/": [of(1, ALL_READ), of(3, ALL_READ)],
      "POST 1/actions/": [failure(500)],
      "GET 2/": [drawn(1, "Other"), drawn(2, "Other, updated")],
      "POST 2/refresh/": [of(2, ALL_READ)],
    });
    const element = mount("1");
    await settle();
    pay(element).click();
    await settle();
    await element.refresh();
    expect([title(element), fetches()]).toEqual(["New", 2]);
    const load = hold("GET 2/");
    element.setAttribute("widget-id", "2");
    await settle();
    // Neither the fetch that was made for the other nor its action's line is this one's.
    const again = hold("POST 2/refresh/");
    load();
    await settle();
    expect([title(element), said(element)]).toEqual(["Other", ""]);
    again();
    await settle();
    expect(title(element)).toBe("Other, updated");
  });

  it("lets a pin on its way be answered first", async () => {
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: 0, pinned: false }), drawn(2, "New")],
      "POST 1/refresh/": [of(1, ALL_READ), of(2, ALL_READ)],
      "PUT 1/pin/": [{ status: 204, retryAfter: null, body: null }],
    });
    const element = mount("1");
    const pinned = heard(element, "ag-ui-widget-pinned");
    await settle();
    const answered = hold("PUT 1/pin/");
    find(element, "pin").click();
    void element.refresh();
    await pass(30);
    expect([title(element), refreshes()]).toEqual(["Old", 2]);
    answered();
    await pass(1);
    expect(pinned).toEqual([{ id: "1", pinned: true }]);
    expect(title(element)).toBe("New");
  });

  it("forgets a refresh a pin put off once it was asked for", async () => {
    serve({
      "GET 1/": [drawn(1, "Old", { minRefreshSeconds: 0, pinned: false })],
      // A server that lags: the refresh asked for after the pin agrees again.
      "POST 1/refresh/": [of(1, ALL_READ), of(2, ALL_READ), of(1, ALL_READ)],
      "PUT 1/pin/": [{ status: 204, retryAfter: null, body: null }],
      "DELETE 1/pin/": [{ status: 204, retryAfter: null, body: null }],
    });
    const element = mount("1");
    await settle();
    const answered = hold("PUT 1/pin/");
    find(element, "pin").click();
    void element.refresh();
    await settle();
    answered();
    await pass(1);
    expect([fetches(), refreshes()]).toEqual([1, 3]);

    find(element, "pin").click();
    await pass(1);
    expect(count("DELETE 1/pin/")).toBe(1);
    expect(refreshes()).toBe(3);
  });
});

describe("a pin of the same widget elsewhere on the page", () => {
  const pressed = (element: AgUiWidget) => find(element, "pin").getAttribute("aria-pressed");
  const done = { status: 204, retryAfter: null, body: null };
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

describe("a request that is never answered", () => {
  const MINUTE = 60_000;
  const served = () =>
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.actionOk],
      "DELETE 1/pin/": [{ status: 204, retryAfter: null, body: null }],
    });
  const payIn = (element: AgUiWidget) =>
    find(element, "surface").querySelector("button") as HTMLButtonElement;

  it("gives an action's controls back after a minute, and says it may have been done", async () => {
    served();
    const element = mount("1");
    await settle();
    hold("POST 1/actions/");
    payIn(element).click();
    await vi.advanceTimersByTimeAsync(MINUTE - 1);
    expect(payIn(element).disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(payIn(element).disabled).toBe(false);
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.actionUnanswered);
  });

  it("keeps saying an action is on its way while a refresh ends or fails beside it", async () => {
    served();
    const element = mount("1");
    await settle();
    hold("POST 1/actions/");
    payIn(element).click();
    find(element, "refresh").click();
    expect(said(element)).toBe("Working...");
    await settle();
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe("Working...");
    serve({ "POST 1/refresh/": [failure(500)] });
    find(element, "refresh").click();
    await settle();
    expect(refreshes()).toBe(3);
    expect(said(element)).toBe("Working...");
  });

  it("puts the pin back after a minute, and takes the next press", async () => {
    served();
    const element = mount("1");
    await settle();
    hold("DELETE 1/pin/");
    const pin = find(element, "pin");
    pin.click();
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(pin.getAttribute("aria-pressed")).toBe("true");
    expect(said(element)).toBe("Could not change the pin.");
    pin.click();
    await settle();
    expect(pin.getAttribute("aria-pressed")).toBe("false");
  });

  it("offers to fetch the widget again after a minute", async () => {
    served();
    hold("GET 1/");
    const element = mount("1");
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.retrying);
    expect(find(element, "retry").hidden).toBe(false);
  });
});

describe("an action on the same widget elsewhere on the page", () => {
  const acted = (from: Element, id = "1", status = "ok") =>
    from.dispatchEvent(
      new CustomEvent("ag-ui-widget-acted", {
        detail: { id, name: "mark_paid", status },
        bubbles: true,
      }),
    );
  const NEXT = read([{ path: "/budget", status: "ok", value: 902 }]);

  it("is followed by a refresh of this one, once the server's floor lets it", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 5 }, [BUDGET])],
      "POST 1/refresh/": [ALL_READ, ALL_READ, NEXT],
    });
    const [one, same] = [mount("1"), mount("1")];
    await settle();
    expect(refreshes()).toBe(2);
    acted(one);
    await vi.advanceTimersByTimeAsync(5_999);
    expect(refreshes()).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(3);
    expect([one, same].map((each) => component(each, "budget"))).toEqual(["901", "902"]);
  });

  it("puts aside a refresh of this one that was read before it", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 5 }, [BUDGET])],
      "POST 1/refresh/": [ALL_READ, NEXT],
    });
    const before = hold("POST 1/refresh/");
    const element = mount("1");
    const other = document.createElement("div");
    other.setAttribute("data-widgets-url", URL_BASE);
    document.body.append(other);
    await settle();
    const refreshed = vi.fn();
    void element.refresh().then(refreshed);
    acted(other);
    before();
    await settle();
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(component(element, "budget")).not.toBe("901");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(component(element, "budget")).toBe("902");
  });

  it("is passed over when it changed nothing here, or this one is gone or a snapshot", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 5 })],
      "GET 3/": [recorded.detailSnapshot],
      "POST 1/refresh/": [ALL_READ],
    });
    const [one, snapshot, bare] = [mount("1"), mount("3"), mount("1")];
    bare.removeAttribute("data-widgets-url");
    const other = document.createElement("div");
    other.setAttribute("data-widgets-url", URL_BASE);
    const elsewhere = document.createElement("div");
    elsewhere.setAttribute("data-widgets-url", "/another/");
    document.body.append(other, elsewhere);
    await settle();
    acted(one);
    acted(other, "2");
    acted(other, "1", "failed");
    acted(other, "3");
    acted(elsewhere);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(refreshes()).toBe(1);
    one.remove();
    acted(other);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(routes()).toEqual(["GET 1/", "GET 3/", "POST 1/refresh/"]);
    expect(said(snapshot)).toBe("");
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
    return runClientCalls([call], tools, new Set());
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
    expect(await runClientCalls([call], new ClientToolRegistry(), new Set())).toEqual({});
  });

  it("waits ten seconds for a tool that hangs, and answers without it", async () => {
    const ended = vi.fn();
    void run({ handler: () => new Promise(() => {}) }).then(ended);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(ended).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ended).toHaveBeenCalledWith({});
  });

  describe("tells the console why a tool gave nothing", () => {
    const warned = new Set<string>();
    const secret = { id: "c1", tool: "read", args: { scope: "the-argument" } };
    const error = new Error("offline");
    const circular: Body = { "the-result": 1 };
    circular["itself"] = circular;
    let warn: ReturnType<typeof vi.spyOn>;

    /** Run the call twice, as two refreshes of one element do, and what the console was told. */
    async function told(change: Partial<ClientTool> | null): Promise<unknown[][]> {
      const tools = new ClientToolRegistry();
      if (change !== null) {
        tools.register(tool("read", change));
      }
      for (let refresh = 0; refresh < 2; refresh += 1) {
        const run = runClientCalls([secret, { ...secret, id: "c2" }], tools, warned);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(await run).toEqual({});
      }
      return warn.mock.calls;
    }

    beforeEach(() => {
      warned.clear();
      warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    it.each<[string, Partial<ClientTool> | null, RegExp, unknown[]]>([
      ["is not registered", null, /it is not registered/, []],
      ["is not refreshable", { refreshable: false }, /does not say refreshable: true/, []],
      [
        "is destructive",
        { refreshable: false, parameters: { "x-destructive": true } },
        /x-destructive/,
        [],
      ],
      ["throws", { handler: () => Promise.reject(error) }, /its handler threw/, [error]],
      [
        "throws at once",
        {
          handler: () => {
            throw error;
          },
        },
        /its handler threw/,
        [error],
      ],
      ["hangs", { handler: () => new Promise(() => {}) }, /took over 10 seconds/, []],
      ["returns nothing", { handler: () => undefined }, /cannot be sent as JSON/, []],
      ["returns a circular object", { handler: () => circular }, /cannot be sent as JSON/, []],
    ])("once, where it %s", async (_, change, reason, rest) => {
      const calls = await told(change);
      expect(calls).toEqual([[expect.stringMatching(reason), ...rest]]);
      expect(calls[0]?.[0]).toContain('"read"');
      expect(String(calls)).not.toMatch(/the-argument|the-result/);
    });

    it("again for another reason or another tool, and not for one that worked", async () => {
      await told(null);
      await told({ handler: () => undefined });
      const tools = new ClientToolRegistry();
      tools.register(tool("works", { handler: () => 1 }));
      const calls = ["works", "other"].map((name) => ({ ...secret, id: name, tool: name }));
      expect(await runClientCalls(calls, tools, warned)).toEqual({ works: 1 });
      expect(warn.mock.calls.map(([line]: unknown[]) => /"(\w+)"/.exec(String(line))?.[1])).toEqual(
        ["read", "read", "other"],
      );
    });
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

  it("holds a plan to the floor and a retry not, and knows which one waits", async () => {
    const due = vi.fn();
    const clock = new RefreshClock(due);
    clock.hold(60);
    clock.retry(2);
    expect(clock.retrying).toBe(true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(due).toHaveBeenCalledTimes(1);
    expect(clock.retrying).toBe(false);
    clock.retry(2);
    clock.plan(2);
    expect(clock.retrying).toBe(false);
    await vi.advanceTimersByTimeAsync(57_999);
    expect(due).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(due).toHaveBeenCalledTimes(2);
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

  it.each([".", ".."])("sends nothing for the id %s: it is answered as not found", async (id) => {
    const request = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
    const client = new WidgetClient("/w", id, request);
    const gone = { body: null, status: 404, retryAfter: null };
    expect(await client.fetch(signal)).toEqual(gone);
    expect(await client.refresh(signal)).toEqual(gone);
    expect(await client.finishRefresh({}, signal)).toEqual(gone);
    expect(await client.act({ name: "go" } as never, null, signal)).toEqual(gone);
    expect(await client.pin(signal)).toEqual(gone);
    expect(await client.unpin(signal)).toEqual(gone);
    expect(await client.remove(signal)).toEqual(gone);
    expect(request).not.toHaveBeenCalled();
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
      shared: false,
      live: false,
      savedAt: null,
      savedBy: null,
      pinned: false,
      operations: [],
      bound: ["/a"],
      frozen: [],
      unbound: [],
      minRefreshSeconds: 60,
      version: null,
      managed: null,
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
      version: null,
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

  it("takes no consent that names no tool for one that rounds an integer", async () => {
    const source =
      '{"status":"consent","consent":{"token":"t","arguments":{"invoice":9007199254740993}}}';
    const { client } = answering(source);
    const action = {
      name: "a",
      surfaceId: "s",
      sourceComponentId: "c",
      timestamp: "",
      context: {},
    };
    expect((await client.act(action, null, signal)).body).toBeNull();
  });
});

describe("consentCard", () => {
  function ask(args: Record<string, unknown>): HTMLElement {
    const consent = { token: "t", tool: "pay", arguments: args, prompt: null };
    return consentCard(consent, DEFAULT_WIDGET_STRINGS, () => {});
  }

  it("lists the arguments, nested ones opened, with the exact call under View raw", () => {
    const args = { due_date: "today", to: { name: "<b>Ana</b>" }, ids: [1, 2], rate: 1.239 };
    const card = ask(args);
    expect([...card.querySelectorAll("dt")].map((label) => label.textContent)).toEqual([
      "Due date",
      "To",
      "Name",
      "Ids",
      "Rate",
    ]);
    expect(card.querySelector(".tool-call-field-group dd")?.textContent).toBe("<b>Ana</b>");
    expect(card.querySelectorAll("ul > li")).toHaveLength(2);
    const toggle = card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle");
    expect(toggle?.textContent).toBe("View raw");
    toggle?.click();
    expect(card.querySelector("#consent-arguments")?.textContent).toBe(
      JSON.stringify(args, null, 2),
    );
    expect(card.querySelector("b")).toBeNull();
  });

  it("keeps apart two keys that differ in what cannot be seen", () => {
    const card = ask({ to: 1, "to\u200b": 2, "to\\u200b": 3, "\u2028to": 4 });
    expect([...card.querySelectorAll("dt")].map((label) => label.textContent)).toEqual([
      "To",
      String.raw`"to\u200b"`,
      String.raw`"to\\u200b"`,
      String.raw`\u2028to`,
    ]);
    expect(card.querySelectorAll("dd")).toHaveLength(4);
  });

  it("shows a call with no arguments as one", () => {
    const card = ask({});
    expect(card.querySelector("#consent-arguments")?.textContent).toBe("{}");
    expect(card.querySelector(".tool-call-raw-toggle")).toBeNull();
  });

  it("writes every digit and tells the empties apart", () => {
    expect(ASKED_VALUES.drawn(ask(ASKED_VALUES.args))).toEqual(ASKED_VALUES.english);
  });

  it("words the list as the chat does", () => {
    expect(DEFAULT_UI_STRINGS).toMatchObject(
      Object.fromEntries(
        Object.entries(DEFAULT_WIDGET_STRINGS).filter(([key]) => key.startsWith("toolPayload")),
      ),
    );
  });

  it("spells out what cannot be seen in the tool and the arguments", () => {
    const consent = {
      token: "t",
      tool: "pay\u200b",
      arguments: { to: "a\u202eb\u2028", tag: "\u{e0041}" },
      prompt: null,
    };
    const card = consentCard(consent, DEFAULT_WIDGET_STRINGS, () => {});
    expect(card.querySelector("#consent-tool")?.textContent).toBe("It runs pay\\u200b with:");
    const region = card.querySelector("#consent-arguments");
    expect([...card.querySelectorAll("dd")].map((value) => value.textContent)).toEqual([
      String.raw`a\u202eb\u2028`,
      String.raw`\udb40\udc41`,
    ]);
    card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    const shown = region?.textContent ?? "";
    expect(shown).toContain(String.raw`"a\u202eb\u2028"`);
    expect(JSON.parse(shown)).toEqual(consent.arguments);
  });

  it("spells out a control character in a key and a value, in the list and under View raw", () => {
    const card = ask({ "to\u0008": "ab\u0008cd\u009b" });
    const region = card.querySelector("#consent-arguments");
    expect(card.querySelector("dt")?.textContent).toBe(String.raw`To\u0008`);
    expect(card.querySelector("dd")?.textContent).toBe(String.raw`ab\u0008cd\u009b`);
    expect(region?.textContent).not.toMatch(/\p{Cc}/u);
    card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    expect(region?.textContent).toContain(String.raw`"to\b": "ab\bcd\u009b"`);
    expect(region?.textContent).not.toMatch(/[^\P{Cc}\n]/u);
  });

  it("spells out a control character in the tool and the prompt, line breaks aside", () => {
    const prompt = "Pay\u0008\r\n\t1\rEUR?\u007f\n";
    const consent = { token: "t", tool: "pay\u0085", arguments: {}, prompt };
    const card = consentCard(consent, DEFAULT_WIDGET_STRINGS, () => {});
    expect(card.querySelector("#consent-prompt")?.textContent).toBe(
      "Pay\\u0008\r\n\t1\\u000dEUR?\\u007f\n",
    );
    expect(card.querySelector("#consent-tool")?.textContent).toBe("It runs pay\\u0085 with:");
  });

  it("spells out what cannot be seen in the server's prompt, and shows the default as it is", () => {
    const consent = { token: "t", tool: "pay", arguments: {}, prompt: "Pay\u202e 1 EUR?" };
    const card = consentCard(consent, DEFAULT_WIDGET_STRINGS, () => {});
    expect(card.querySelector("#consent-prompt")?.textContent).toBe("Pay\\u202e 1 EUR?");
    const plain = consentCard({ ...consent, prompt: null }, DEFAULT_WIDGET_STRINGS, () => {});
    expect(plain.querySelector("#consent-prompt")?.textContent).toBe("Run this action?");
  });
});

describe("a refresh the server refuses whole", () => {
  async function refuse(first: Recorded[], attributes: Record<string, string> = {}) {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 }, [BUDGET])],
      "POST 1/refresh/": [ALL_READ, ...first],
    });
    const element = mount("1", attributes);
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    expect(component(element, "budget")).toBe("901");
    find(element, "refresh").click();
    await settle();
    return { element, errors };
  }

  it.each([
    [403, "You may not see this widget."],
    [404, "This widget could not be found."],
  ])("empties the card on a %i: access, or the widget, is gone", async (status, line) => {
    const { element, errors } = await refuse([failure(status)], { "refresh-seconds": "10" });
    expect(find(element, "surface").childElementCount).toBe(0);
    expect(find(element, "header").hidden).toBe(true);
    expect(find(element, "title").textContent).toBe("");
    expect(said(element)).toBe(line);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(find(element, "retry").hidden).toBe(false);
    expect(errors).toEqual([{ id: "1", during: "refresh", status }]);
    // Nothing asks by itself after that, as after a load that was refused.
    const before = sent.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(before);
  });

  it.each([403, 404])(
    "says an action in flight may have been done when a %i empties the card",
    async (status) => {
      serve({
        "GET 1/": [live({ minRefreshSeconds: 0 }, [BUDGET])],
        "POST 1/refresh/": [ALL_READ, failure(status)],
        "POST 1/actions/": [recorded.actionOk],
      });
      const element = mount("1");
      const errors = heard(element, "ag-ui-widget-error");
      await settle();
      hold("POST 1/actions/");
      (find(element, "surface").querySelector("button") as HTMLButtonElement).click();
      await settle();
      expect(said(element)).toBe("Working...");
      find(element, "refresh").click();
      await settle();
      expect(find(element, "surface").childElementCount).toBe(0);
      expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.actionUnanswered);
      expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
      expect(find(element, "retry").hidden).toBe(false);
      expect(errors).toEqual([{ id: "1", during: "refresh", status }]);
    },
  );

  it("keeps the data on a 401, which is often only a sign-in that expired", async () => {
    const { element, errors } = await refuse([failure(401)]);
    expect(component(element, "budget")).toBe("901");
    expect(find(element, "header").hidden).toBe(false);
    expect(said(element)).toBe(old("refreshSignInExpired"));
    expect(errors).toEqual([{ id: "1", during: "refresh", status: 401 }]);
    // The one that reads the data after the viewer signed in takes the line down, asked for or not.
    serve({ "POST 1/refresh/": [ALL_READ] });
    await element.refresh();
    expect(said(element)).toBe("Refreshed.");
  });

  it("empties it as well when the second leg is refused", async () => {
    const first = read(
      [{ path: "/rate", status: "client" }],
      [{ id: "c1", tool: "read_rate", args: {} }],
    );
    const { element, errors } = await refuse([first, failure(403)]);
    expect(refreshes()).toBe(3);
    expect(find(element, "surface").childElementCount).toBe(0);
    expect(find(element, "unread").hidden).toBe(true);
    expect(errors).toEqual([{ id: "1", during: "refresh", status: 403 }]);
  });

  it("takes a question that was open away with the data it shows", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 }, [BUDGET])],
      "POST 1/refresh/": [ALL_READ, failure(404)],
      "POST 1/actions/": [recorded.consent],
    });
    const element = mount("1");
    await settle();
    (find(element, "surface").querySelector("button") as HTMLButtonElement).click();
    await settle();
    expect(find(element, "consent")).not.toBeNull();
    find(element, "refresh").click();
    await settle();
    expect(find(element, "consent")).toBeNull();
  });

  it("fetches the widget again on Try again, and keeps the focus that was on its button", async () => {
    const { element } = await refuse([failure(403), ALL_READ]);
    find(element, "retry").click();
    await settle();
    expect(component(element, "budget")).toBe("901");
    find(element, "refresh").focus();
    serve({ "POST 1/refresh/": [failure(403)] });
    find(element, "refresh").click();
    await settle();
    expect(element.shadowRoot?.activeElement).toBe(find(element, "widget"));
  });

  it("takes no focus that is elsewhere on the page", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    const { element } = await refuse([failure(403)]);
    expect(find(element, "retry").hidden).toBe(false);
    expect(document.activeElement).toBe(field);
  });
});

describe("a consent holding an integer that JavaScript rounds", () => {
  /** The recorded consent, its invoice written as `json`. */
  const asking = (json: string): Recorded => ({
    ...recorded.consent,
    raw: JSON.stringify(recorded.consent.body).replace('"invoice":7', `"invoice":${json}`),
  });
  const pay = (element: AgUiWidget) =>
    find(element, "surface").querySelector("button") as HTMLButtonElement;

  async function ask(json: string) {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [asking(json)],
    });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    const acted = heard(element, "ag-ui-widget-acted");
    await settle();
    pay(element).click();
    await settle();
    return { element, errors, acted };
  }

  it.each([
    ["9007199254740993", "9007199254740992"],
    ["-9007199254740993", "9007199254740992"],
    ["9007199254740993.0", "9007199254740992"],
    ["9.007199254740993e15", "9007199254740992"],
    ["9007199254740993E+0", "9007199254740992"],
    // A double holds this one exactly, and writes another.
    ["9223372036854775808", "9223372036854776000"],
    ["1e400", "null"],
    ['{"rows":[[1],[2,9007199254740993]]}', "9007199254740992"],
    ['["\\"",9007199254740993,"\\""]', "9007199254740992"],
  ])("asks nothing about %s, shows no %s, and says why", async (json, shown) => {
    const { element, errors, acted } = await ask(json);
    expect(find(element, "consent-agree")).toBeNull();
    expect(element.shadowRoot?.querySelector(".widget")?.textContent).not.toContain(shown);
    expect(said(element)).toBe(
      "Not done: it holds a number too large to be shown exactly, so there is no way to check it here.",
    );
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(pay(element).disabled).toBe(false);
    expect(count("POST 1/actions/")).toBe(1);
    expect(errors).toEqual([{ id: "1", during: "action", status: 200 }]);
    expect(acted).toEqual([]);
  });

  it.each([
    ["9007199254740991", "9007199254740991"],
    ["9007199254740994", "9007199254740994"],
    ["1e16", "10000000000000000"],
    ["1200.00", "1200"],
    ["-0", "0"],
    ["0e5", "0"],
    ["0.10000000000000001", "0.1"],
    ['"9007199254740993"', "9007199254740993"],
    ['"\\" 9007199254740993"', "9007199254740993"],
    ['{"9007199254740993":1}', "9007199254740993"],
  ])("asks about %s, shown as %s", async (json, shown) => {
    const { element } = await ask(json);
    expect(find(element, "consent-arguments").textContent).toContain(shown);
    expect(find(element, "consent-agree")).not.toBeNull();
  });
});

describe("an action whose answer is lost", () => {
  const gone: Recorded = { status: 0, retryAfter: null, body: null };
  const unreadable = (status: number): Recorded => ({
    status,
    retryAfter: null,
    body: { status: "maybe" },
  });
  const pay = (element: AgUiWidget) =>
    find(element, "surface").querySelector("button") as HTMLButtonElement;

  async function lose(answer: Recorded, consent: boolean) {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": consent ? [recorded.consent, answer] : [answer],
    });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    pay(element).click();
    await settle();
    if (consent) {
      find(element, "consent-agree").click();
      await settle();
    }
    const posts = sent.filter(({ route }) => route === "POST 1/actions/");
    expect(posts).toHaveLength(consent ? 2 : 1);
    expect(pay(element).disabled).toBe(false);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(refreshes()).toBe(1);
    return { element, errors };
  }

  it.each([
    ["no answer", gone],
    ["a 502", failure(502)],
    ["a 504", failure(504)],
    ["a 200 that says no outcome", unreadable(200)],
    ["a 202 that says no outcome", unreadable(202)],
    ["a 299 that says no outcome", unreadable(299)],
  ])("says it may have been done after %s, with or without a consent token", async (_, answer) => {
    for (const consent of [false, true]) {
      const { element, errors } = await lose(answer, consent);
      expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.actionUnanswered);
      expect(errors.at(-1)).toEqual({
        id: "1",
        during: "action",
        status: answer.status === 0 ? null : answer.status,
      });
      document.body.replaceChildren();
      sent = [];
    }
  });

  it.each([300, 400, 401, 403, 404, 409, 429, 500, 503])(
    "says it did not work after a %i, with or without a consent token",
    async (status) => {
      for (const consent of [false, true]) {
        const { element, errors } = await lose(failure(status), consent);
        expect(said(element)).toBe("That did not work.");
        expect(errors.at(-1)).toEqual({ id: "1", during: "action", status });
        document.body.replaceChildren();
        sent = [];
      }
    },
  );

  it("words it so that it does not claim nothing was done", () => {
    expect(DEFAULT_WIDGET_STRINGS.actionUnanswered).toBe(
      "No answer came back, so it may have been done. Check before you try again.",
    );
  });
});

describe("what a widget says when a refresh did not happen", () => {
  it("does not claim a refresh happened when the button is pressed after one that failed", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [failure(500), ALL_READ] });
    const element = mount("1");
    await settle();
    expect(said(element)).toBe(old("refreshFailed"));
    find(element, "refresh").click();
    expect(said(element)).toBe("It refreshes again in 91 seconds.");
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(91_000);
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe("Refreshed.");
  });

  const afterRefresh = (): Recorded => ({ ...recorded.detailAfterRefresh });
  const BLANK = text("budget", "/budget");

  it("says when it will refresh where a reload inside the floor shows withheld data blank", async () => {
    const detail = afterRefresh();
    const body = structuredClone(detail.body as typeof recorded.detail.body);
    const surface = body.operations[0]?.createSurface as unknown as { components: Body[] };
    const [root] = surface.components as [{ children: unknown[] }];
    root.children.push("budget");
    surface.components.push(BLANK);
    serve({
      "GET 1/": [{ ...detail, body }],
      "POST 1/refresh/": [recorded.refreshTooSoon, ALL_READ],
    });
    const element = mount("1");
    const failed = heard(element, "ag-ui-widget-error");
    await settle();
    expect(component(element, "budget")).toBe("");
    expect(said(element)).toBe("It refreshes again in 91 seconds.");
    expect(failed).toEqual([]);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(false);
    await vi.advanceTimersByTimeAsync(91_000);
    expect(refreshes()).toBe(2);
    expect(component(element, "budget")).toBe("901");
    expect(said(element)).toBe("Refreshed.");
    await vi.advanceTimersByTimeAsync(91_000);
    await element.refresh();
    expect(said(element)).toBe("");
  });

  it("says it as well where what was withheld is one item of a list", async () => {
    serve({
      "GET 1/": [
        live({ paths: [{ path: "/invoices/0", binding: "bound" }] }, [], { invoices: [null] }),
      ],
      "POST 1/refresh/": [recorded.refreshTooSoon],
    });
    const element = mount("1");
    await settle();
    expect(said(element)).toBe("It refreshes again in 91 seconds.");
  });

  it("says nothing of the floor when every bound path has a value", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [recorded.refreshTooSoon, ALL_READ],
    });
    const element = mount("1");
    await settle();
    expect(refreshes()).toBe(1);
    expect(said(element)).toBe("");
  });

  it("leaves an action's outcome up, though the data is blank and the refresh after it is refused", async () => {
    serve({
      "GET 1/": [recorded.detailAfterRefresh],
      "POST 1/refresh/": [recorded.refreshTooSoon],
      "POST 1/actions/": [recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    expect(said(element)).toBe("It refreshes again in 91 seconds.");
    (find(element, "surface").querySelector("button") as HTMLButtonElement).click();
    await settle();
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe("Done.");
  });
});

describe("a delete of the same widget from a list on the page", () => {
  const tell = () => {
    const list = document.createElement("div");
    list.setAttribute("data-widgets-url", URL_BASE);
    document.body.append(list);
    list.dispatchEvent(
      new CustomEvent("ag-ui-widget-deleted", { detail: { id: "1" }, bubbles: true }),
    );
  };

  it("empties the card, says the widget is not there, and asks again only when told to", async () => {
    const gone = failure(404);
    serve({ "GET 1/": [recorded.detail, gone], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1", { "refresh-seconds": "60" });
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    find(element, "pin").focus();
    const before = sent.length;
    tell();
    expect(said(element)).toBe("This widget could not be found.");
    expect(find(element, "surface").childNodes).toHaveLength(0);
    expect(element.shadowRoot?.activeElement).toBe(find(element, "widget"));
    await vi.advanceTimersByTimeAsync(600_000);
    expect([sent.length, errors]).toEqual([before, []]);
    find(element, "retry").click();
    await settle();
    expect(errors).toEqual([{ id: "1", during: "load", status: 404 }]);
  });

  it("says an action on its way may have been done", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    hold("POST 1/actions/");
    (find(element, "surface").querySelector("button") as HTMLButtonElement).click();
    await settle();
    tell();
    expect(said(element)).toBe(
      "No answer came back, so it may have been done. Check before you try again.",
    );
    expect(find(element, "retry").hidden).toBe(false);
  });
});

describe("a pin heard while this drawing is busy with its own", () => {
  const tellOf = (pinned: boolean, id = "1") => {
    const other = document.createElement("div");
    other.setAttribute("data-widgets-url", URL_BASE);
    document.body.append(other);
    other.dispatchEvent(
      new CustomEvent("ag-ui-widget-pinned", { detail: { id, pinned }, bubbles: true }),
    );
  };
  const pressed = (element: AgUiWidget) => find(element, "pin").getAttribute("aria-pressed");
  const done = { status: 204, retryAfter: null, body: null };

  it("is shown once the fetch it was heard during is drawn, and loaded says the same", async () => {
    serve({ "GET 1/": [recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const release = hold("GET 1/");
    const element = mount("1");
    const loaded = heard(element, "ag-ui-widget-loaded");
    await settle();
    tellOf(false);
    release();
    await settle();
    expect(pressed(element)).toBe("false");
    expect(loaded).toEqual([{ id: "1", mode: "live", pinned: false }]);
  });

  it("is what a press of its own goes back to when the server did not keep it", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "DELETE 1/pin/": [failure(500)],
    });
    const element = mount("1");
    await settle();
    const release = hold("DELETE 1/pin/");
    find(element, "pin").click();
    expect(pressed(element)).toBe("false");
    tellOf(false);
    release();
    await settle();
    expect(said(element)).toBe("Could not change the pin.");
    expect(pressed(element)).toBe("false");
  });

  it("is dropped when the press of its own was kept, and never undoes a later press", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "DELETE 1/pin/": [done],
      "PUT 1/pin/": [failure(500)],
    });
    const element = mount("1");
    await settle();
    const release = hold("DELETE 1/pin/");
    find(element, "pin").click();
    tellOf(true);
    release();
    await settle();
    expect(pressed(element)).toBe("false");
    find(element, "pin").click();
    await settle();
    expect(pressed(element)).toBe("false");
  });

  it("is dropped once a fetch used it, so a press that fails goes back to what the page said since", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "POST 1/refresh/": [ALL_READ],
      "DELETE 1/pin/": [failure(500)],
    });
    const release = hold("GET 1/");
    const element = mount("1");
    await settle();
    tellOf(false);
    release();
    await settle();
    tellOf(true);
    expect(pressed(element)).toBe("true");
    find(element, "pin").click();
    await settle();
    expect(pressed(element)).toBe("true");
  });

  it("is dropped when the widget is fetched again, and shows what that fetch read", async () => {
    serve({
      "GET 1/": [failure(500), recorded.detail],
      "POST 1/refresh/": [ALL_READ],
    });
    const element = mount("1");
    await settle();
    tellOf(false);
    find(element, "retry").click();
    await settle();
    expect(pressed(element)).toBe("true");
  });

  it("is dropped when another widget takes the place, though its fetch was still on its way", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "GET 2/": [recorded.detailSharedUnread],
      "POST 1/refresh/": [ALL_READ],
    });
    const element = mount("1");
    await settle();
    const release = hold("GET 2/");
    element.setAttribute("widget-id", "2");
    await settle();
    tellOf(true, "2");
    element.setAttribute("widget-id", "1");
    await settle();
    release();
    await settle();
    expect(pressed(element)).toBe("true");
  });
});

describe("guards of the widget that each stand alone", () => {
  it("keeps what is typed in a field, from the action it was sent with, until the viewer agrees", async () => {
    const button: Body = {
      id: "go",
      component: "Button",
      child: "t",
      action: { event: { name: "mark_paid", context: { form: { "@path": "/form" } } } },
    };
    const field: Body = {
      id: "field",
      component: "TextField",
      label: "Note",
      value: { "@path": "/form/note" },
    };
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 }, [field, button], { form: { note: "first" } })],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.consent, recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    (find(element, "surface").querySelector('[data-a2ui-id="go"] button') as HTMLElement).click();
    await settle();
    const input = find(element, "surface").querySelector(
      '[data-a2ui-id="field"] input',
    ) as HTMLInputElement;
    input.value = "second";
    input.dispatchEvent(new Event("input"));
    find(element, "consent-agree").click();
    await settle();
    const posts = sent.filter(({ route }) => route === "POST 1/actions/");
    expect(posts).toHaveLength(2);
    expect(posts[0]?.body).toMatchObject({ context: { form: { note: "first" } } });
    expect(posts[1]?.body).toEqual({
      ...(posts[0]?.body as object),
      consent: recorded.consent.body.consent.token,
    });
  });

  it("takes the consent card away with the widget it asked about", async () => {
    serve({
      "GET 1/": [recorded.detail],
      "GET 3/": [recorded.detailSnapshot],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [recorded.consent],
    });
    const element = mount("1");
    await settle();
    (find(element, "surface").querySelector("button") as HTMLButtonElement).click();
    await settle();
    expect(find(element, "consent")).not.toBeNull();
    element.setAttribute("widget-id", "3");
    await settle();
    expect(find(element, "consent")).toBeNull();
  });

  it("keeps both notices down while a second leg is awaited and nothing was refused or unread", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [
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
    expect(refreshes()).toBe(1);
    expect(find(element, "withheld").hidden).toBe(true);
    expect(find(element, "unread").hidden).toBe(true);
    answer(1);
    await settle();
  });

  it("waits at least a second after a 429 that names none, though the floor is none", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [
        failure(429, "0"),
        failure(429, "0"),
        failure(429, "0"),
        failure(429, "0"),
        ALL_READ,
      ],
    });
    mount("1");
    await settle();
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(2);
  });
});

describe("an id that leaves the widgets URL", () => {
  it.each([".", ".."])("sends nothing for the id %s, and says it is not found", async (id) => {
    const spy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", spy);
    const element = mount(id);
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    expect(spy).not.toHaveBeenCalled();
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.notFound);
    expect(errors).toEqual([{ id, during: "load", status: 404 }]);
    find(element, "retry").click();
    await settle();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("an action that deletes the surface", () => {
  it("takes the Refresh button away, and leaves no line saying it is refreshing", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [
        {
          ...recorded.actionOk,
          body: {
            status: "ok",
            operations: [{ version: "1.0", deleteSurface: { surfaceId: "invoices" } }],
          },
        },
      ],
    });
    const element = mount("1");
    await settle();
    expect(find(element, "refresh").hidden).toBe(false);
    const release = hold("POST 1/refresh/");
    find(element, "refresh").click();
    expect(said(element)).toBe("Refreshing...");
    (find(element, "surface").querySelector("button") as HTMLButtonElement).click();
    await settle();
    expect(find(element, "refresh").hidden).toBe(true);
    release();
    await settle();
    expect(said(element)).toBe("");
    expect(find(element, "refresh").hidden).toBe(true);
    await element.refresh();
    expect(refreshes()).toBe(2);
  });
});

describe("refresh() while the widget is still loading", () => {
  it("resolves once the widget is drawn and its first refresh is done", async () => {
    serve({
      "GET 1/": [live({}, [BUDGET])],
      "POST 1/refresh/": [ALL_READ],
    });
    const getting = hold("GET 1/");
    const element = mount("1");
    await settle();
    let resolved = false;
    const joined = element.refresh().then(() => {
      resolved = true;
    });
    await settle();
    expect(resolved).toBe(false);
    const refreshing = hold("POST 1/refresh/");
    getting();
    await settle();
    expect(resolved).toBe(false);
    expect(component(element, "budget")).toBe("900");
    refreshing();
    await joined;
    expect(component(element, "budget")).toBe("901");
    expect(refreshes()).toBe(1);
  });

  it("waits for the widget when asked in the task that put it on the page", async () => {
    serve({ "GET 1/": [live({}, [BUDGET])], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    const asked = element.refresh();
    element.setAttribute("refresh-seconds", "300");
    await asked;
    expect(component(element, "budget")).toBe("901");
    expect(count("GET 1/")).toBe(1);
    expect(refreshes()).toBe(1);
  });

  it("does not wait for a fetch the widget was taken off the page during", async () => {
    serve({ "GET 1/": [recorded.detail] });
    hold("GET 1/");
    const element = mount("1");
    await settle();
    element.remove();
    let resolved = false;
    void element.refresh().then(() => {
      resolved = true;
    });
    await settle();
    expect(resolved).toBe(true);
  });

  it("resolves when the widget is taken off the page before it was fetched", async () => {
    serve({});
    const element = mount("1");
    const asked = element.refresh();
    element.remove();
    await asked;
    expect(sent).toEqual([]);
  });

  it("resolves once a snapshot is drawn", async () => {
    serve({ "GET 3/": [recorded.detailSnapshot] });
    const getting = hold("GET 3/");
    const element = mount("3");
    await settle();
    let resolved = false;
    const joined = element.refresh().then(() => {
      resolved = true;
    });
    await settle();
    expect(resolved).toBe(false);
    getting();
    await joined;
    expect(find(element, "title").textContent).toBe("Invoices at the end of March");
    expect(refreshes()).toBe(0);
  });
});

describe("a read that got no answer", () => {
  const SECOND = 1000;
  /** When each of the four tries is sent after the one before it, with nothing added at random. */
  const WAITS = [2, 4, 8, 16];
  const PASSING = [
    ["no answer", failure(0), null],
    ["a 502", failure(502), 502],
    ["a 503", failure(503), 503],
    ["a 504", failure(504), 504],
  ] as const;
  const DOWN = failure(503);
  const loads = () => count("GET 1/");
  const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * SECOND);
  const action = (element: AgUiWidget) =>
    find(element, "surface").querySelector("button") as HTMLButtonElement;

  beforeEach(() => {
    vi.spyOn(Math, "random").mockReturnValue(0);
  });

  /** A drawn widget whose floor has passed, its next refresh answered from `next`. */
  async function drawn(next: Recorded[], attributes: Record<string, string> = {}) {
    serve({ "GET 1/": [live({}, [BUDGET])], "POST 1/refresh/": [ALL_READ, ...next] });
    const element = mount("1", attributes);
    await settle();
    await pass(91);
    sent = [];
    return element;
  }

  /** What the line under the card is changed to from now on, each write of it. */
  function lines(element: AgUiWidget): () => string[] {
    const written: string[] = [];
    const node = find(element, "status");
    const take = (records: MutationRecord[]) => {
      written.push(...records.map(() => node.textContent ?? ""));
    };
    const observer = new MutationObserver(take);
    observer.observe(node, { childList: true, characterData: true, subtree: true });
    return () => {
      take(observer.takeRecords());
      return [...new Set(written)];
    };
  }

  it.each(PASSING)("loads again by itself after %s", async (_, answer, status) => {
    serve({ "GET 1/": [answer, live({}, [BUDGET])], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    const loaded = heard(element, "ag-ui-widget-loaded");
    await settle();
    expect(said(element)).toBe("Could not load the widget. Trying again...");
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(find(element, "retry").hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(loads()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(component(element, "budget")).toBe("901");
    expect(said(element)).toBe("");
    expect(find(element, "retry").hidden).toBe(true);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(false);
    expect(errors).toEqual([{ id: "1", during: "load", status }]);
    expect(loaded).toHaveLength(1);
    await pass(600);
    expect(loads()).toBe(2);
  });

  it("loads a snapshot again, and never refreshes it", async () => {
    serve({ "GET 3/": [DOWN, recorded.detailSnapshot] });
    const element = mount("3");
    await pass(600);
    expect(find(element, "title").textContent).toBe("Invoices at the end of March");
    expect(routes()).toEqual(["GET 3/", "GET 3/"]);
  });

  it.each([401, 403, 404, 409, 429, 500, 501, 505])(
    "never loads again by itself after a %i",
    async (status) => {
      serve({ "GET 1/": [failure(status)] });
      const element = mount("1");
      await pass(600);
      expect(loads()).toBe(1);
      expect(find(element, "retry").hidden).toBe(false);
    },
  );

  it.each([401, 500])("never refreshes again by itself after a %i", async (status) => {
    const element = await drawn([failure(status)]);
    void element.refresh();
    await pass(600);
    expect(refreshes()).toBe(1);
  });

  it("stops after four tries, each wait longer, with one line for them all and one at the end", async () => {
    serve({ "GET 1/": [DOWN] });
    const element = mount("1");
    const errors = heard(element, "ag-ui-widget-error");
    await settle();
    const written = lines(element);
    for (const [index, wait] of WAITS.entries()) {
      expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.retrying);
      expect(written()).toEqual([]);
      await vi.advanceTimersByTimeAsync(wait * SECOND - 1);
      expect(loads()).toBe(index + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(loads()).toBe(index + 2);
    }
    expect(written()).toEqual(["Could not load the widget."]);
    expect(find(element, "retry").hidden).toBe(false);
    await pass(3600);
    expect(loads()).toBe(5);
    expect(errors).toHaveLength(5);
  });

  it("adds up to half of a wait at random", async () => {
    vi.mocked(Math.random).mockReturnValue(0.5);
    serve({ "GET 1/": [DOWN] });
    mount("1");
    await settle();
    await vi.advanceTimersByTimeAsync(2_499);
    expect(loads()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(loads()).toBe(2);
  });

  it.each(PASSING)("refreshes again well before the floor after %s", async (_, answer, status) => {
    const element = await drawn([answer, ALL_READ]);
    const errors = heard(element, "ag-ui-widget-error");
    find(element, "refresh").click();
    await settle();
    expect(said(element)).toBe(old("refreshRetrying"));
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
    expect(component(element, "budget")).toBe("901");
    await vi.advanceTimersByTimeAsync(1_999);
    expect(refreshes()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe("Refreshed.");
    expect(errors).toEqual([{ id: "1", during: "refresh", status }]);
    // It was answered, so the floor holds again, and nothing more is planned.
    find(element, "refresh").click();
    expect(said(element)).toBe("It refreshes again in 91 seconds.");
    await pass(90);
    expect(refreshes()).toBe(2);
  });

  it("waits as a 429 to its try says, since the server counted the one that got no answer", async () => {
    const element = await drawn([failure(502), failure(429, "50"), ALL_READ]);
    const errors = heard(element, "ag-ui-widget-error");
    find(element, "refresh").click();
    await pass(2);
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe("It refreshes again in 50 seconds.");
    await vi.advanceTimersByTimeAsync(49_999);
    expect(refreshes()).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(3);
    expect(said(element)).toBe("Refreshed.");
    expect(errors).toHaveLength(1);
  });

  it("tries the whole refresh again when the second leg got no answer", async () => {
    const element = await drawn([recorded.refresh, DOWN, recorded.refresh, recorded.secondLeg]);
    element.registerTool(tool("read_selection"));
    void element.refresh();
    await settle();
    expect(find(element, "unread").hidden).toBe(false);
    await pass(2);
    expect(sent.map(({ body }) => Object.keys(body as Body))).toEqual([
      [],
      ["clientResults"],
      [],
      ["clientResults"],
    ]);
    expect(find(element, "unread").hidden).toBe(true);
  });

  it("stops after four tries of a refresh, then lets the viewer ask at once, for four more", async () => {
    const element = await drawn([DOWN]);
    void element.refresh();
    await pass(600);
    expect(refreshes()).toBe(5);
    expect(said(element)).toBe(old("refreshFailed"));
    find(element, "refresh").click();
    expect(said(element)).toBe("Refreshing...");
    await pass(600);
    expect(refreshes()).toBe(10);
  });

  it("goes on with its interval after the last try, no sooner than the floor, once each time", async () => {
    await drawn([DOWN], { "refresh-seconds": "1" });
    sent = [];
    // The interval's own refresh came in `drawn`; its four tries are what is left of it.
    await pass(30);
    expect(refreshes()).toBe(4);
    await pass(90);
    expect(refreshes()).toBe(4);
    await pass(1);
    expect(refreshes()).toBe(5);
    await pass(90);
    expect(refreshes()).toBe(5);
    await pass(1);
    expect(refreshes()).toBe(6);
  });

  it("has its tries again once a refresh was answered", async () => {
    const element = await drawn([DOWN, DOWN, ALL_READ, DOWN], { "refresh-seconds": "100" });
    void element.refresh();
    await pass(6);
    expect(refreshes()).toBe(3);
    await pass(100);
    expect(refreshes()).toBe(4);
    await pass(30);
    expect(refreshes()).toBe(8);
  });

  it("has all its tries for the first refresh, whatever the load took", async () => {
    serve({ "GET 1/": [DOWN, DOWN, DOWN, recorded.detail], "POST 1/refresh/": [DOWN] });
    mount("1");
    await pass(600);
    expect([loads(), refreshes()]).toEqual([4, 5]);
  });

  it("makes no try while the document is hidden, and one when it is shown", async () => {
    serve({ "GET 1/": [DOWN] });
    mount("1");
    await settle();
    setHidden(true);
    await pass(3600);
    expect(loads()).toBe(1);
    setHidden(false);
    await settle();
    expect(loads()).toBe(2);

    document.body.replaceChildren();
    const element = await drawn([DOWN]);
    void element.refresh();
    await settle();
    setHidden(true);
    await pass(3600);
    expect(refreshes()).toBe(1);
    setHidden(false);
    await settle();
    expect(refreshes()).toBe(2);
  });

  it("makes no try once it left the page or shows another widget, and one that comes back starts over", async () => {
    serve({ "GET 1/": [DOWN], "GET 3/": [recorded.detailSnapshot] });
    const element = mount("1");
    await pass(2);
    expect(loads()).toBe(2);
    element.remove();
    await pass(600);
    expect(loads()).toBe(2);

    document.body.append(element);
    await settle();
    expect(loads()).toBe(3);
    await pass(2);
    expect(loads()).toBe(4);
    element.setAttribute("widget-id", "3");
    await pass(600);
    expect(loads()).toBe(4);
    expect(count("GET 3/")).toBe(1);
    expect(find(element, "title").textContent).toBe("Invoices at the end of March");
  });

  it("fetches once, at once, for Try again while a try waits, and counts from there", async () => {
    serve({ "GET 1/": [DOWN] });
    const element = mount("1");
    await pass(6);
    expect(loads()).toBe(3);
    await pass(1);
    find(element, "retry").click();
    expect(said(element)).toBe("");
    await settle();
    expect(loads()).toBe(4);
    await pass(600);
    expect(loads()).toBe(8);
  });

  it("joins Try again to a try on its way, and counts from there", async () => {
    serve({ "GET 1/": [DOWN] });
    const element = mount("1");
    await settle();
    const answer = hold("GET 1/");
    await pass(2);
    expect(loads()).toBe(2);
    find(element, "retry").click();
    expect(said(element)).toBe("");
    await vi.advanceTimersByTimeAsync(300);
    expect(said(element)).toBe("Loading the widget...");
    expect(find(element, "retry").hidden).toBe(true);
    expect(element.shadowRoot?.activeElement).toBe(find(element, "widget"));
    await settle();
    expect(loads()).toBe(2);
    answer();
    await settle();
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.retrying);
    await pass(600);
    expect(loads()).toBe(6);
  });

  it("refreshes once, at once, for Refresh while a try waits, and counts from there", async () => {
    const element = await drawn([DOWN]);
    void element.refresh();
    await pass(6);
    expect(refreshes()).toBe(3);
    find(element, "refresh").click();
    expect(said(element)).toBe("Refreshing...");
    await settle();
    expect(refreshes()).toBe(4);
    await pass(600);
    expect(refreshes()).toBe(8);
  });

  describe.each(["in the event", "after a macrotask", "not in an event"] as const)(
    "a page that asks again %s",
    (when) => {
      /** Calls `refresh()` for each error, at most forty times so a loop cannot hold the run. */
      function asking(element: AgUiWidget): () => number {
        let calls = 0;
        if (when !== "not in an event") {
          element.addEventListener("ag-ui-widget-error", () => {
            calls += 1;
            if (calls > 40) {
              return;
            }
            if (when === "in the event") {
              void element.refresh();
            } else {
              setTimeout(() => void element.refresh(), 0);
            }
          });
        }
        return () => calls;
      }

      it("leaves the try at a failed load to come in its time", async () => {
        serve({ "GET 1/": [DOWN, DOWN, live({}, [BUDGET])], "POST 1/refresh/": [ALL_READ] });
        const element = mount("1");
        asking(element);
        await settle();
        await pass(1);
        let resolved = false;
        void element.refresh().then(() => {
          resolved = true;
        });
        await pass(0.5);
        expect([loads(), resolved]).toEqual([1, true]);
        await pass(0.5);
        expect(loads()).toBe(2);
        await pass(3);
        expect(loads()).toBe(2);
        await pass(1);
        expect(loads()).toBe(3);
      });

      it("leaves the try at a failed refresh to come in its time", async () => {
        const element = await drawn([DOWN, DOWN, ALL_READ]);
        const calls = asking(element);
        find(element, "refresh").click();
        await settle();
        await pass(1);
        let resolved = false;
        void element.refresh().then(() => {
          resolved = true;
        });
        await pass(0.5);
        expect([refreshes(), resolved]).toEqual([1, true]);
        await pass(0.5);
        expect(refreshes()).toBe(2);
        await pass(3);
        expect(refreshes()).toBe(2);
        await pass(1);
        expect(refreshes()).toBe(3);
        expect(calls()).toBe(when === "not in an event" ? 0 : 2);
      });
    },
  );

  it("keeps the focus on Try again through its tries, and on the card once it is drawn", async () => {
    serve({ "GET 1/": [DOWN, DOWN, recorded.detail], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    await settle();
    const button = find(element, "retry");
    button.focus();
    const answer = hold("GET 1/");
    await pass(2);
    expect(button.hidden).toBe(false);
    answer();
    await settle();
    expect(element.shadowRoot?.activeElement).toBe(button);
    await pass(4);
    expect(button.hidden).toBe(true);
    expect(element.shadowRoot?.activeElement).toBe(find(element, "widget"));
  });

  it("takes no focus when it draws a widget nobody was on", async () => {
    serve({ "GET 3/": [DOWN, recorded.detailSnapshot] });
    const element = mount("3");
    await pass(2);
    expect(find(element, "title").hidden).toBe(false);
    expect(element.shadowRoot?.activeElement).toBeNull();
  });

  it("does not wait for the floor of the last refresh to load again, and keeps it for the next", async () => {
    const element = await drawn([ALL_READ]);
    void element.refresh();
    await settle();
    expect(refreshes()).toBe(1);
    serve({ "GET 1/": [DOWN, live()], "POST 1/refresh/": [ALL_READ] });
    element.toggleAttribute("block-remote-images", true);
    await pass(2);
    expect(find(element, "title").textContent).toBe("Open invoices");
    expect(refreshes()).toBe(1);
    await pass(89);
    expect(refreshes()).toBe(2);
  });

  it("keeps a try that waits when refresh-seconds changes", async () => {
    serve({ "GET 1/": [DOWN, recorded.detail], "POST 1/refresh/": [DOWN, ALL_READ] });
    const element = mount("1");
    await settle();
    element.setAttribute("refresh-seconds", "300");
    await pass(2);
    expect([loads(), refreshes()]).toEqual([2, 1]);
    element.setAttribute("refresh-seconds", "200");
    await pass(2);
    expect(refreshes()).toBe(2);
    // And the interval as it is by then follows the one that was answered.
    await pass(199);
    expect(refreshes()).toBe(2);
    await pass(1);
    expect(refreshes()).toBe(3);
  });

  it("never sends an action again, and tries the refresh after one that worked", async () => {
    serve({
      "GET 1/": [live({}, [BUDGET])],
      "POST 1/refresh/": [ALL_READ, DOWN, ALL_READ],
      "POST 1/actions/": [failure(503), failure(502), recorded.actionOk],
    });
    const element = mount("1");
    await settle();
    for (const line of ["actionFailed", "actionUnanswered"] as const) {
      action(element).click();
      await pass(120);
      expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS[line]);
    }
    expect([count("POST 1/actions/"), refreshes()]).toEqual([2, 1]);
    action(element).click();
    await settle();
    expect(refreshes()).toBe(2);
    expect(said(element)).toBe(old("refreshRetrying"));
    await pass(600);
    expect([count("POST 1/actions/"), refreshes()]).toEqual([3, 3]);
  });

  it("has all its tries for the refresh after an action, whatever the ones before took", async () => {
    const element = await drawn([DOWN]);
    void element.refresh();
    await pass(6);
    expect(refreshes()).toBe(3);
    serve({ "POST 1/refresh/": [DOWN], "POST 1/actions/": [recorded.actionOk] });
    action(element).click();
    await pass(600);
    expect(refreshes()).toBe(8);
  });

  it("leaves what an action came to on the card while its tries go on", async () => {
    const element = await drawn([DOWN]);
    void element.refresh();
    await settle();
    serve({ "POST 1/refresh/": [DOWN], "POST 1/actions/": [failure(502)] });
    action(element).click();
    await pass(600);
    expect(refreshes()).toBe(5);
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.actionUnanswered);
  });

  it("says it still tries where an action took the line down for its question", async () => {
    const element = await drawn([DOWN]);
    void element.refresh();
    await settle();
    serve({ "POST 1/refresh/": [DOWN], "POST 1/actions/": [recorded.consent] });
    action(element).click();
    await settle();
    expect(said(element)).toBe("");
    await pass(2);
    expect(said(element)).toBe(old("refreshRetrying"));
    expect(find(element, "consent")).not.toBeNull();
  });

  it("joins refresh() to a load it tries by itself", async () => {
    serve({ "GET 3/": [DOWN, recorded.detailSnapshot] });
    const element = mount("3");
    await settle();
    const answer = hold("GET 3/");
    await pass(2);
    let resolved = false;
    const joined = element.refresh().then(() => {
      resolved = true;
    });
    await settle();
    expect(resolved).toBe(false);
    answer();
    await joined;
    expect(find(element, "title").hidden).toBe(false);
    expect(count("GET 3/")).toBe(2);
  });

  it("puts a try aside for the refresh an action elsewhere on the page asks for", async () => {
    const element = await drawn([DOWN]);
    void element.refresh();
    await pass(6);
    expect(refreshes()).toBe(3);
    const other = document.createElement("div");
    other.setAttribute("data-widgets-url", URL_BASE);
    document.body.append(other);
    const detail = { id: "1", name: "mark_paid", status: "ok" };
    other.dispatchEvent(new CustomEvent("ag-ui-widget-acted", { detail, bubbles: true }));
    await vi.advanceTimersByTimeAsync(91_999);
    expect(refreshes()).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(refreshes()).toBe(4);
    await pass(600);
    expect(refreshes()).toBe(8);
  });

  it("drops a pin heard before its try, which reads what the server has now", async () => {
    serve({ "GET 1/": [DOWN, live({ pinned: false })], "POST 1/refresh/": [ALL_READ] });
    const element = mount("1");
    await settle();
    const other = document.createElement("div");
    other.setAttribute("data-widgets-url", URL_BASE);
    document.body.append(other);
    const detail = { id: "1", pinned: true };
    other.dispatchEvent(new CustomEvent("ag-ui-widget-pinned", { detail, bubbles: true }));
    await pass(2);
    expect(find(element, "pin").getAttribute("aria-pressed")).toBe("false");
  });

  it("says each of its lines in the host's words", async () => {
    const strings = {
      retrying: "Ainda a tentar",
      refreshRetrying: "Ainda a atualizar",
      signInExpired: "Inicie sessao",
      refreshSignInExpired: "Inicie sessao para atualizar",
    };
    serve({
      "GET 1/": [failure(401), DOWN, live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [DOWN, failure(401)],
    });
    const element = mount("1");
    element.strings = strings;
    await settle();
    expect(said(element)).toBe(strings.signInExpired);
    find(element, "retry").click();
    await settle();
    expect(said(element)).toBe(strings.retrying);
    await pass(2);
    expect(said(element)).toBe(strings.refreshRetrying);
    await pass(2);
    expect(said(element)).toBe(strings.refreshSignInExpired);
    expect(find(element, "messages").hasAttribute("data-failed")).toBe(true);
  });
});

describe("the time of the data that a failed refresh leaves", () => {
  const READ_AT = Date.parse("2026-12-01T09:30:00Z");
  const FAILED = [
    [401, "refreshSignInExpired"],
    [500, "refreshFailed"],
    [503, "refreshRetrying"],
  ] as const;

  /** A widget drawn at {@link READ_AT} whose first read is answered with `first`, refreshed an hour later. */
  async function stale(first: Recorded, status: number, strings = {}): Promise<AgUiWidget> {
    vi.setSystemTime(READ_AT);
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 }, [BUDGET])],
      "POST 1/refresh/": [first, failure(status)],
    });
    const element = mount("1", { lang: "en" });
    element.strings = strings;
    await settle();
    vi.setSystemTime(READ_AT + 3_600_000);
    find(element, "refresh").click();
    await settle();
    return element;
  }

  it.each(FAILED)(
    "is in the line of a %i, and stays the same over the next one",
    async (_, key) => {
      const element = await stale(ALL_READ, _);
      const line = said(element) as string;
      expect(line).toBe(old(key, READ_AT));
      expect(line).toMatch(/This is the data read Dec 1, 2026, \d+:30\s[AP]M\.$/);
      find(element, "refresh").click();
      await settle();
      expect(said(element)).toBe(line);
    },
  );

  it.each(FAILED)(
    "is no time, and no raw token, where a %i comes before any was read",
    async (status, key) => {
      const none = read([{ path: "/budget", status: "refused" }]);
      const element = await stale(none, status);
      expect(said(element)).toBe(old(key, null));
      expect(said(element)).toMatch(/This is the data read before\.$/);
    },
  );

  it("leaves a host's own text without the token as it is, with a time and with none", async () => {
    const strings = { refreshFailed: "Nao foi possivel atualizar." };
    expect(said(await stale(ALL_READ, 500, strings))).toBe(strings.refreshFailed);
    document.body.replaceChildren();
    expect(said(await stale(failure(500), 500, strings))).toBe(strings.refreshFailed);
  });

  it("fills a host's own token, in its words where no time is known, and when they change", async () => {
    const strings = { refreshFailed: "Dados lidos {time}.", readBefore: "antes" };
    const element = await stale(failure(500), 500, strings);
    expect(said(element)).toBe("Dados lidos antes.");
    element.strings = { ...strings, readBefore: "mais cedo" };
    expect(said(element)).toBe("Dados lidos mais cedo.");
  });
});

describe("what a widget shows while it works", () => {
  const spinners = (element: AgUiWidget) =>
    find(element, "status").querySelectorAll('[part="spinner"]').length;

  it("has the spinner beside its loading line, once that is late", async () => {
    serve({ "GET 1/": [live()], "POST 1/refresh/": [ALL_READ] });
    const come = hold("GET 1/");
    const element = mount("1");
    await vi.advanceTimersByTimeAsync(299);
    expect([said(element), find(element, "status").hidden]).toEqual(["", false]);
    await vi.advanceTimersByTimeAsync(1);
    expect([said(element), spinners(element)]).toEqual(["Loading the widget...", 1]);
    come();
    await settle();
    expect([said(element), spinners(element)]).toEqual(["", 0]);
  });

  it("has it while a viewer's refresh and an action are on their way, and not after", async () => {
    serve({
      "GET 1/": [live({ minRefreshSeconds: 0 })],
      "POST 1/refresh/": [ALL_READ],
      "POST 1/actions/": [failure(500)],
    });
    const element = mount("1");
    await settle();
    find(element, "refresh").click();
    expect([said(element), spinners(element)]).toEqual(["Refreshing...", 1]);
    await settle();
    expect([said(element), spinners(element)]).toEqual(["Refreshed.", 0]);
    (find(element, "surface").querySelector("button") as HTMLButtonElement).click();
    expect([said(element), spinners(element)]).toEqual(["Working...", 1]);
    await settle();
    expect([said(element), spinners(element)]).toEqual(["That did not work.", 0]);
  });
});

describe("a print", () => {
  const SEEN_AT = Date.parse("2026-12-01T09:30:00Z");
  const PAPER = "ag-ui-print";

  /** The lines above the surface each time the dialog opened, by the class of each. */
  let printed: Record<string, string>[];
  /** What the dialog does while it is open. */
  let during: () => void;

  beforeEach(() => {
    vi.setSystemTime(SEEN_AT);
    printed = [];
    during = () => {};
    vi.stubGlobal("print", () => {
      const paper = document.querySelector(PAPER)?.shadowRoot?.children ?? [];
      printed.push(
        Object.fromEntries([...paper].map((line) => [line.className, line.textContent ?? ""])),
      );
      during();
      window.dispatchEvent(new Event("afterprint"));
    });
  });

  const at = (time: string | number) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(time),
    );
  const HOUR = 3_600_000;
  const words = DEFAULT_WIDGET_STRINGS;
  const answers = (...refresh: Recorded[]) => ({
    "GET 1/": [live({ minRefreshSeconds: 0 }, [BUDGET])],
    "POST 1/refresh/": refresh,
  });

  /** Print through the button, and what the paper then says. */
  async function press(element: AgUiWidget): Promise<Record<string, string>> {
    find(element, "print").click();
    await settle();
    return printed.at(-1) ?? {};
  }

  it("says when a live widget's data was read, not when it is printed, and names nobody", async () => {
    serve(answers(ALL_READ));
    const element = mount("1");
    await settle();
    vi.setSystemTime(SEEN_AT + HOUR);
    const paper = await press(element);
    expect(paper["title"]).toBe("Open invoices");
    expect(paper["saved"]).toBe(`Data read ${at(SEEN_AT)}`);
    expect(paper["surface"]).toContain("901");
    expect(Object.keys(paper).sort()).toEqual(["frozen", "saved", "surface", "title"]);
    expect(paper["frozen"]).toBe("Kept as saved, not refreshed: currency");
  });

  it.each([
    [401, "refreshSignInExpired"],
    [500, "refreshFailed"],
    [503, "refreshRetrying"],
  ] as const)(
    "keeps the time of the last read through a %i, and says why it is old",
    async (status, key) => {
      serve(answers(ALL_READ, failure(status)));
      const element = mount("1");
      await settle();
      vi.setSystemTime(SEEN_AT + HOUR);
      find(element, "refresh").click();
      await settle();
      const paper = await press(element);
      expect(paper["saved"]).toBe(`Data read ${at(SEEN_AT)}`);
      // Its time is in the line above.
      expect(paper["failed"]).toBe(old(key, null));
    },
  );

  it("still says that the data is old when the card's line has come to say something else", async () => {
    serve({ ...answers(ALL_READ, failure(500)), "PUT 1/pin/": [failure(500)] });
    const element = mount("1");
    await settle();
    find(element, "refresh").click();
    await settle();
    find(element, "pin").click();
    await settle();
    expect(said(element)).toBe(words.pinFailed);
    const paper = await press(element);
    expect(paper["failed"]).toBe(old("refreshFailed", null));
    expect(Object.values(paper)).not.toContain(words.pinFailed);
  });

  it("says neither once a refresh worked again, and has its time", async () => {
    serve(answers(ALL_READ, failure(500), ALL_READ));
    const element = mount("1");
    await settle();
    find(element, "refresh").click();
    await settle();
    vi.setSystemTime(SEEN_AT + HOUR);
    find(element, "refresh").click();
    await settle();
    expect(said(element)).toBe(words.refreshed);
    const paper = await press(element);
    expect(paper["saved"]).toBe(`Data read ${at(SEEN_AT + HOUR)}`);
    expect(paper).not.toHaveProperty("failed");
    expect(Object.values(paper)).not.toContain(words.refreshed);
  });

  it.each([
    ["its first refresh failed", failure(500), true],
    ["the server had read it moments before", failure(429, "30"), false],
    ["no part of it could be read", read([{ path: "/budget", status: "failed" }]), false],
  ])("says when it is printed where %s", async (_, answer, fails) => {
    serve(answers(answer));
    const element = mount("1");
    await settle();
    vi.setSystemTime(SEEN_AT + HOUR);
    const paper = await press(element);
    expect(paper["saved"]).toBe(`Printed ${at(SEEN_AT + HOUR)}`);
    expect("failed" in paper).toBe(fails);
  });

  it("forgets the time and the failure of the widget that was there before", async () => {
    serve({
      ...answers(ALL_READ, failure(500)),
      "GET 2/": [live({ id: "2", minRefreshSeconds: 0 })],
      "POST 2/refresh/": [failure(429, "30")],
    });
    const element = mount("1");
    await settle();
    find(element, "refresh").click();
    await settle();
    element.setAttribute("widget-id", "2");
    await settle();
    vi.setSystemTime(SEEN_AT + HOUR);
    const paper = await press(element);
    expect(paper["saved"]).toBe(`Printed ${at(SEEN_AT + HOUR)}`);
    expect(paper).not.toHaveProperty("failed");
  });

  it("says what was withheld and what could not be read", async () => {
    serve(
      answers(
        read([
          { path: "/budget", status: "refused" },
          { path: "/invoices", status: "ok", value: [{ number: 8 }] },
          { path: "/rate", status: "failed" },
        ]),
      ),
    );
    const element = mount("1");
    await settle();
    const paper = await press(element);
    expect(paper["withheld"]).toBe(words.withheld);
    expect(paper["unread"]).toBe(words.unread);
  });

  it("opens the list of what is kept as saved, and leaves the card's own closed", async () => {
    const frozen = ["a", "b", "c", "d"].map((name) => ({ path: `/${name}`, binding: "frozen" }));
    serve({ "GET 1/": [live({ paths: frozen })] });
    const element = mount("1");
    await settle();
    let open: boolean | undefined;
    during = () => {
      open = document.querySelector(PAPER)?.shadowRoot?.querySelector("details")?.open;
    };
    await press(element);
    expect(open).toBe(true);
    expect(find(element, "frozen").querySelector("details")?.open).toBe(false);
  });

  it("says when a snapshot was saved and by whom", async () => {
    serve({ "GET 3/": [recorded.detailSnapshot] });
    const element = mount("3");
    await settle();
    const { savedAt } = recorded.detailSnapshot.body;
    expect((await press(element))["saved"]).toBe(`Saved ${at(savedAt)} by Ana Sousa`);
  });

  it("proposes the widget's title as the file's name, or the page's for one with none", async () => {
    document.title = "The page";
    serve({
      "GET 1/": [live({}, []), live({ title: "" })],
      "POST 1/refresh/": [ALL_READ],
    });
    const element = mount("1");
    await settle();
    const titles: string[] = [];
    during = () => titles.push(document.title);
    await press(element);
    expect(document.title).toBe("The page");
    element.setAttribute("block-remote-images", "");
    await settle();
    expect(await press(element)).not.toHaveProperty("title");
    // One the page set meanwhile is not taken back.
    during = () => {
      document.title = "Set meanwhile";
    };
    await press(element);
    expect(titles).toEqual(["Open invoices", "The page"]);
    expect(document.title).toBe("Set meanwhile");
  });

  it("is offered once the widget is drawn, in the host's words, unless the host turns it off", async () => {
    serve(answers(ALL_READ));
    const element = mount("1");
    const button = find(element, "print");
    expect(button.hidden).toBe(true);
    await element.print();
    button.click();
    expect(printed).toEqual([]);
    await settle();
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe("Print");
    element.strings = { print: "Imprimir", readAt: "Lido {time}" };
    expect(button.textContent).toBe("Imprimir");
    expect((await press(element))["saved"]).toBe(`Lido ${at(SEEN_AT)}`);

    element.setAttribute("data-print-button", "false");
    expect(button.hidden).toBe(true);
    await element.print();
    expect(printed).toHaveLength(2);
    element.setAttribute("data-print-button", "");
    expect(button.hidden).toBe(false);
    expect(routes().filter((route) => route === "GET 1/")).toHaveLength(1);
    element.setAttribute("widget-id", "");
    expect(button.hidden).toBe(true);
  });

  it("is not offered where the browser cannot print", async () => {
    vi.stubGlobal("print", undefined);
    serve(answers(ALL_READ));
    const element = mount("1");
    await settle();
    expect(find(element, "print").hidden).toBe(true);
    expect(find(element, "pin").hidden).toBe(false);
  });
});

describe("defineWidget", () => {
  it("throws naming the tag when another class holds it", () => {
    vi.spyOn(customElements, "get").mockReturnValue(class extends HTMLElement {});
    expect(() => defineWidget()).toThrow("<ag-ui-widget> is already defined by another class");
  });
});

describe("the notices of a widget's surface", () => {
  /** A surface holding an unknown component and one inside itself, and one of an unknown catalog. */
  function undrawable(): Recorded {
    const body = structuredClone(recorded.detail.body);
    const catalogId = body.catalogId;
    const components = [
      { id: "root", component: "Column", children: ["gauge", "loop"] },
      { id: "gauge", component: "Gauge" },
      { id: "loop", component: "Card", child: "loop" },
    ];
    const operations = [
      { version: "1.0", createSurface: { surfaceId: "drawn", catalogId, components } },
      { version: "1.0", createSurface: { surfaceId: "other", catalogId: "other", components } },
    ];
    return { ...recorded.detail, body: { ...body, operations } as typeof body };
  }

  const PORTUGUESE = {
    noticeCatalog: "O catálogo {catalog} não pode ser desenhado aqui.",
    noticeComponent: "{component} não pode ser desenhado aqui.",
    noticeCycle: "{component} ({id}) contém-se a si mesmo.",
  };
  const ENGLISH_DRAWN = [
    "This surface uses a Gauge component, which cannot be drawn here.",
    "Card loop contains itself.",
    "This surface uses the catalog other, which cannot be drawn here.",
  ];
  const PORTUGUESE_DRAWN = [
    "Gauge não pode ser desenhado aqui.",
    "Card (loop) contém-se a si mesmo.",
    "O catálogo other não pode ser desenhado aqui.",
  ];

  const notices = (element: AgUiWidget) =>
    [...find(element, "surface").querySelectorAll('[part~="a2ui-notice"]')].map(
      (notice) => notice.textContent,
    );

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    serve({ "GET 1/": [undrawable()] });
  });

  it("are English without strings of the host's", async () => {
    const element = mount("1");
    await settle();
    expect(notices(element)).toEqual(ENGLISH_DRAWN);
  });

  it("are each the host's own words", async () => {
    const element = mount("1");
    element.strings = PORTUGUESE;
    await settle();
    expect(notices(element)).toEqual(PORTUGUESE_DRAWN);
  });

  it("follow a change of strings while the widget is drawn", async () => {
    const element = mount("1");
    await settle();
    element.strings = PORTUGUESE;
    expect(notices(element)).toEqual(PORTUGUESE_DRAWN);
    element.strings = {};
    expect(notices(element)).toEqual(ENGLISH_DRAWN);
  });

  it("leave the surface as it is where other strings change", async () => {
    const element = mount("1");
    await settle();
    const drawn = find(element, "surface").firstElementChild;
    element.strings = { pin: "Fixar" };
    expect(find(element, "pin").textContent).toBe("Fixar");
    expect(find(element, "surface").firstElementChild).toBe(drawn);
  });
});
