import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateBody } from "../src/conformance/validate.js";
import { WIDGET_TAG, WIDGETS_TAG } from "../src/constants.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";

/**
 * `reload()` of a widget and of the list of them, and the refresh of an updated widget whose data
 * the page holds, against a server that keeps its own limit as the contract's does.
 */

const BASE = "/agent/widgets/";
const CATALOG_ID = "https://reload.test/catalog";
const FLOOR = 60;
const TEXT = DEFAULT_WIDGET_STRINGS;

type Body = Record<string, unknown>;
interface Refusal {
  readonly status: number;
  readonly retryAfter?: number;
}

/** What the server holds of one widget, and what it was last asked. */
interface Kept {
  version: number;
  mode: "live" | "snapshot";
  /** Whether part of its data is the browser's to read. */
  client: boolean;
  /** When this viewer may refresh it next. */
  from: number;
  /** What was last read for this viewer, and of which version. */
  shown: { version: number; paths: Body[] } | null;
  /** The version whose first leg waits for the browser's results. */
  waiting: number | null;
  /** The catalog it is saved under, where that is not the one the page registered. */
  catalog?: string;
}

let kept: Map<string, Kept>;
let sent: string[];
/** Every `429` the server answered a refresh with. */
let tooSoon: number;
/** How often a refresh read the data: what it reads is this number. */
let reads: number;
/** What the next answers to `METHOD path` are instead, `null` the usual one; one answer, one entry. */
let instead: Map<string, (Refusal | null)[]>;
/** The next answer to a route waits for this. */
let holding: Map<string, Promise<void>>;
let listed: string[];

const now = () => performance.now() / 1000;
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
const settle = () => pass(0);

function widget(id: string, change: Partial<Kept> = {}): Kept {
  const state: Kept = {
    version: 1,
    mode: "live",
    client: false,
    from: 0,
    shown: null,
    waiting: null,
    ...change,
  };
  kept.set(id, state);
  return state;
}

function detail(id: string, state: Kept): Body {
  const { shown, version, mode, client, catalog = CATALOG_ID } = state;
  const values = shown?.version === version ? shown.paths : [];
  const value = (path: string) => values.find((each) => each["path"] === path)?.["value"] ?? null;
  const text = (name: string): Body => ({
    id: name,
    component: "Text",
    text: { "@path": `/${name}` },
  });
  const bound = mode === "live" ? [{ path: "/count", binding: "bound" }] : [];
  return {
    id,
    title: `Version ${version}`,
    scope: "personal",
    mode,
    pinned: true,
    version,
    catalogId: catalog,
    operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "s",
          catalogId: catalog,
          components: [
            { id: "root", component: "Column", children: ["count", "picked", "go"] },
            text("count"),
            text("picked"),
            { id: "label", component: "Text", text: "Go" },
            {
              id: "go",
              component: "Button",
              child: "label",
              action: { event: { name: "go", context: {} } },
            },
          ],
          dataModel: {
            count: mode === "live" ? value("/count") : `kept in ${version}`,
            picked: value("/picked"),
          },
        },
      },
    ],
    paths: client ? [...bound, { path: "/picked", binding: "bound" }] : bound,
    actions: [{ name: "go", binding: mode === "live" ? "bound" : "unbound" }],
    minRefreshSeconds: FLOOR,
    ...(mode === "snapshot" ? { savedAt: "2026-12-14T11:49:11Z" } : {}),
  };
}

function refresh(state: Kept, body: Body): Response {
  const answer = (paths: Body[], clientCalls: Body[] = []): Response => {
    state.shown = { version: state.version, paths };
    return Response.json({
      paths,
      version: state.version,
      ...(clientCalls.length > 0 ? { clientCalls } : {}),
    });
  };
  const count = { path: "/count", status: "ok", value: `read ${reads}` };
  if ("clientResults" in body) {
    if (state.waiting !== state.version) {
      return Response.json({ error: "none waits" }, { status: 409 });
    }
    state.waiting = null;
    const result = (body["clientResults"] as Body)["c1"];
    return answer([count, { path: "/picked", status: "ok", value: result }]);
  }
  if (state.mode === "snapshot") {
    return Response.json({ error: "a snapshot" }, { status: 409 });
  }
  const left = Math.ceil(state.from - now());
  if (left > 0) {
    tooSoon += 1;
    return refused({ status: 429, retryAfter: left });
  }
  state.from = now() + FLOOR;
  reads += 1;
  const fresh = { ...count, value: `read ${reads}` };
  if (!state.client) {
    return answer([fresh]);
  }
  state.waiting = state.version;
  return answer(
    [fresh, { path: "/picked", status: "client" }],
    [{ id: "c1", tool: "pick", args: {} }],
  );
}

function refused({ status, retryAfter }: Refusal): Response {
  const headers = retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) };
  return Response.json({ error: "no" }, { status, headers });
}

/** The server read the request before it was held, so its answer is of then. */
function serve(method: string, path: string, body: Body): Response {
  const planned = instead.get(`${method} ${path}`)?.shift() ?? null;
  if (planned !== null) {
    if (planned.status === 0) {
      throw new TypeError("down");
    }
    return refused(planned);
  }
  if (path === "") {
    return Response.json({
      widgets: listed.map((id) => ({
        id,
        title: `Widget ${id}`,
        scope: "personal",
        mode: kept.get(id)?.mode,
        pinned: true,
      })),
    });
  }
  const [id, action] = path.split("/") as [string, string];
  const state = kept.get(id);
  if (state === undefined) {
    return refused({ status: 404 });
  }
  if (action === "refresh") {
    return refresh(state, body);
  }
  if (action === "actions") {
    state.from = 0;
    return Response.json({ status: "ok" });
  }
  if (action === "pin") {
    return new Response(null, { status: 204 });
  }
  const answer = detail(id, state);
  expect(validateBody("widgets.schema.json", "detail", answer).errors).toEqual([]);
  return Response.json(answer);
}

function hold(route: string): () => void {
  let release = (): void => {};
  holding.set(route, new Promise((resolve) => (release = resolve)));
  return release;
}

function place<T extends AgUiWidget | AgUiWidgets>(tag: string, attributes: Body): T {
  const element = document.createElement(tag) as T;
  for (const [name, value] of Object.entries({ "data-widgets-url": BASE, ...attributes })) {
    element.setAttribute(name, String(value));
  }
  element.catalog = { catalogId: CATALOG_ID, components: {}, renderers: {} };
  element.registerTool({
    name: "pick",
    description: "",
    parameters: { type: "object" },
    refreshable: true,
    handler: () => "picked",
  });
  document.body.append(element);
  return element;
}

/** A widget on the page, drawn and read, so that its own clock holds the next refresh back. */
async function mount(id = "1"): Promise<AgUiWidget> {
  const element = place<AgUiWidget>(WIDGET_TAG, { "widget-id": id });
  await settle();
  sent = [];
  return element;
}

const find = (element: Element, part: string) =>
  element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
const title = (element: Element) => find(element, "title").textContent;
const said = (element: Element) => find(element, "status").textContent;
const shows = (element: Element, id: string) =>
  find(element, "surface").querySelector(`[data-a2ui-id="${id}"]`)?.textContent;
const press = (element: Element) =>
  (find(element, "surface").querySelector("button") as HTMLElement).click();
/** Whether a promise has ended by now. */
function ended(promise: Promise<unknown>): { readonly yes: boolean } {
  const state = { yes: false };
  void promise.then(() => (state.yes = true));
  return state;
}
const wait = (seconds: number) => TEXT.refreshSoon.replace("{seconds}", String(seconds));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  defineWidgets();
  kept = new Map();
  sent = [];
  instead = new Map();
  holding = new Map();
  listed = [];
  [tooSoon, reads] = [0, 0];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.slice(BASE.length);
    const route = `${init.method} ${path}`;
    sent.push(route);
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const answer = serve(String(init.method), path, body);
    const gate = holding.get(route);
    holding.delete(route);
    if (gate !== undefined) {
      // As a browser does, an aborted request ends at once.
      await new Promise<void>((resolve, reject) => {
        void gate.then(resolve);
        init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
      });
    }
    return answer;
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("reload() of a widget", () => {
  it("fetches a live one and reads its data at once, inside the time its refreshes wait", async () => {
    const state = widget("1");
    const element = await mount();
    await element.refresh();
    expect(sent).toEqual([]);

    // As a server that lets a refresh through with the update does.
    Object.assign(state, { version: 2, from: 0 });
    const read = hold("POST 1/refresh/");
    const done = ended(element.reload());
    await settle();
    expect([title(element), shows(element, "count")]).toEqual(["Version 2", ""]);
    expect(done.yes).toBe(false);
    read();
    await settle();
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/"]);
    expect([shows(element, "count"), said(element)]).toEqual(["read 2", ""]);
    expect([done.yes, tooSoon]).toEqual([true, 0]);
  });

  it("fetches a snapshot, and sends no refresh for it", async () => {
    const state = widget("1", { mode: "snapshot" });
    const element = await mount();
    state.version = 2;
    await element.refresh();
    expect(sent).toEqual([]);
    await element.reload();
    expect([title(element), shows(element, "count")]).toEqual(["Version 2", "kept in 2"]);
    await pass(600);
    expect(sent).toEqual(["GET 1/"]);
  });

  it("waits with the refresh as long as the server said, not with the fetch", async () => {
    const state = widget("1");
    const element = await mount();
    // The server's limit holds though the widget was updated, and it says so once.
    state.version = 2;
    await element.reload();
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/"]);
    expect([tooSoon, said(element)]).toEqual([1, wait(FLOOR)]);

    await pass(20);
    state.version = 3;
    sent = [];
    const done = ended(element.reload());
    await settle();
    expect(sent).toEqual(["GET 1/"]);
    expect([title(element), shows(element, "count")]).toEqual(["Version 3", ""]);
    expect([said(element), done.yes]).toEqual([wait(FLOOR - 20), true]);
    await pass(FLOOR - 20);
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/"]);
    expect([shows(element, "count"), tooSoon]).toEqual(["read 2", 1]);
  });

  it("says nothing of that wait where the fetch had every value", async () => {
    widget("1");
    const element = await mount();
    await element.reload();
    await element.reload();
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/", "GET 1/"]);
    expect([shows(element, "count"), said(element)]).toEqual(["read 1", ""]);
  });

  it("says nothing of that wait on what is a snapshot by now", async () => {
    const state = widget("1");
    const element = await mount();
    await element.reload();
    expect(tooSoon).toBe(1);
    Object.assign(state, { version: 2, mode: "snapshot", client: true });
    await element.reload();
    expect([shows(element, "picked"), said(element)]).toEqual(["", ""]);
  });

  it("waits with the refresh after a 429 that did not say how long, too", async () => {
    widget("1");
    const element = await mount();
    instead.set("POST 1/refresh/", [{ status: 429 }]);
    await element.reload();
    sent = [];
    await element.reload();
    expect(sent).toEqual(["GET 1/"]);
  });

  it("makes one fetch of several calls in one task, and of other changes in it", async () => {
    widget("1");
    widget("2", { version: 7 });
    const element = await mount();
    const calls = [element.reload(), element.reload()];
    element.catalog = { catalogId: CATALOG_ID, components: {}, renderers: {} };
    calls.push(element.reload());
    await Promise.all(calls);
    expect(sent.filter((route) => route === "GET 1/")).toHaveLength(1);

    sent = [];
    const done = element.reload();
    element.setAttribute("widget-id", "2");
    await done;
    expect(sent).toEqual(["GET 2/", "POST 2/refresh/"]);
    expect(title(element)).toBe("Version 7");
  });

  it("drops a load on its way, and ends the earlier call with the newer load", async () => {
    const state = widget("1", { mode: "snapshot" });
    const element = await mount();
    const old = hold("GET 1/");
    const first = ended(element.reload());
    await settle();
    state.version = 2;
    const fresh = hold("GET 1/");
    const second = ended(element.reload());
    await settle();
    expect(sent).toEqual(["GET 1/", "GET 1/"]);
    old();
    await settle();
    expect([find(element, "surface").childElementCount, first.yes, second.yes]).toEqual([
      0,
      false,
      false,
    ]);
    fresh();
    await settle();
    expect([title(element), first.yes, second.yes]).toEqual(["Version 2", true, true]);
  });

  it("drops a refresh on its way, and takes nothing of its answer", async () => {
    const state = widget("1");
    const element = await mount();
    await pass(FLOOR);
    const answer = hold("POST 1/refresh/");
    const asked = ended(element.refresh());
    await settle();
    const refreshed = vi.fn();
    element.addEventListener("ag-ui-widget-refreshed", refreshed);
    Object.assign(state, { version: 2, from: 0 });
    await element.reload();
    expect(shows(element, "count")).toBe("read 3");
    answer();
    await settle();
    expect(shows(element, "count")).toBe("read 3");
    expect([refreshed.mock.calls.length, asked.yes]).toEqual([1, true]);
  });

  it("leaves a try that is planned after a failed load to come, and ends at once", async () => {
    widget("1");
    instead.set("GET 1/", [{ status: 503 }]);
    const element = await mount();
    expect(said(element)).toBe(TEXT.retrying);
    await element.reload();
    expect([sent, said(element)]).toEqual([[], TEXT.retrying]);
    await pass(2);
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/"]);
    expect(title(element)).toBe("Version 1");
  });

  it("fetches in place of a refresh that is to be tried again", async () => {
    const state = widget("1");
    instead.set("POST 1/refresh/", [{ status: 503 }]);
    const element = await mount();
    state.version = 2;
    await element.reload();
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/"]);
    await pass(FLOOR - 1);
    expect([title(element), sent.length]).toEqual(["Version 2", 2]);
  });

  it("fetches again after a load that failed for good", async () => {
    instead.set("GET 1/", [{ status: 500 }]);
    widget("1");
    const element = await mount();
    expect(said(element)).toBe(TEXT.failed);
    await element.reload();
    expect([title(element), said(element)]).toEqual(["Version 1", ""]);
  });

  it.each([
    ["before", (element: AgUiWidget) => [element.reload(), element.setAttribute("widget-id", "2")]],
    ["after", (element: AgUiWidget) => [element.setAttribute("widget-id", "2"), element.reload()]],
  ])("tries once by itself when told to wait, called %s the widget changes", async (_, change) => {
    widget("1");
    widget("2");
    const element = await mount();
    instead.set("GET 2/", [{ status: 429, retryAfter: 30 }]);

    change(element);
    await settle();
    await pass(30);

    expect(sent.filter((route) => route === "GET 2/")).toHaveLength(2);
    expect(title(element)).toBe("Version 1");
    expect(find(element, "retry").hidden).toBe(true);
  });

  it("never rejects, whatever the answer is", async () => {
    widget("1");
    const element = await mount();
    const failed = vi.fn();
    element.addEventListener("ag-ui-widget-error", failed);
    for (const status of [500, 403, 404, 400]) {
      instead.set("GET 1/", [{ status }]);
      await expect(element.reload()).resolves.toBeUndefined();
    }
    kept.delete("1");
    await expect(element.reload()).resolves.toBeUndefined();
    instead.set("GET 1/", [{ status: 0 }]);
    await expect(element.reload()).resolves.toBeUndefined();
    expect(failed).toHaveBeenCalledTimes(6);
  });
});

describe("reload() of a card with something to be answered first", () => {
  it("waits for an action, keeps what it came to, and sends one refresh for both", async () => {
    const state = widget("1");
    const element = await mount();
    const answer = hold("POST 1/actions/");
    press(element);
    await settle();
    state.version = 2;
    await element.reload();
    expect([sent, title(element)]).toEqual([["POST 1/actions/"], "Version 1"]);
    answer();
    await settle();
    expect(sent).toEqual(["POST 1/actions/", "GET 1/", "POST 1/refresh/"]);
    expect([title(element), shows(element, "count")]).toEqual(["Version 2", "read 2"]);
    expect([said(element), tooSoon]).toEqual([TEXT.actionOk, 0]);
  });

  it("waits for one that was pressed in the same task, after the call", async () => {
    widget("1");
    const element = await mount();
    const answer = hold("POST 1/actions/");
    const done = element.reload();
    press(element);
    await done;
    expect(sent).toEqual(["POST 1/actions/"]);
    answer();
    await settle();
    expect(sent).toEqual(["POST 1/actions/", "GET 1/", "POST 1/refresh/"]);
  });

  it("waits for the answer to an action's question", async () => {
    const state = widget("1");
    const element = await mount();
    const usual = globalThis.fetch;
    const consent = { token: "t", tool: "go", arguments: {} };
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      url.endsWith("actions/")
        ? Promise.resolve(Response.json({ status: "consent", consent }))
        : usual(url, init),
    );
    press(element);
    await settle();
    state.version = 2;
    await element.reload();
    await pass(FLOOR);
    expect(sent).toEqual([]);
    find(element, "consent-decline").click();
    await settle();
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/"]);
    expect(title(element)).toBe("Version 2");
  });

  it("leaves a later change of the catalog to drop that question, as before", async () => {
    widget("1");
    const element = await mount();
    await element.reload();
    sent = [];
    hold("POST 1/actions/");
    press(element);
    await settle();
    element.catalog = { catalogId: CATALOG_ID, components: {}, renderers: {} };
    await settle();
    expect(sent.slice(0, 2)).toEqual(["POST 1/actions/", "GET 1/"]);
  });

  it("does not take the place of a catalog changed earlier in the same task", async () => {
    widget("1");
    const element = await mount();
    hold("POST 1/actions/");
    press(element);
    await settle();
    element.catalog = { catalogId: CATALOG_ID, components: {}, renderers: {} };
    await element.reload();
    expect(sent.slice(0, 2)).toEqual(["POST 1/actions/", "GET 1/"]);
  });

  it("keeps the line of an action that failed where the data has to wait", async () => {
    const state = widget("1");
    const element = await mount();
    instead.set("POST 1/refresh/", [{ status: 429, retryAfter: 30 }]);
    await element.reload();
    instead.set("POST 1/actions/", [{ status: 500 }]);
    press(element);
    await settle();
    const line = said(element);
    expect(line).not.toBe("");
    state.version = 2;
    await element.reload();
    expect([title(element), shows(element, "count"), said(element)]).toEqual([
      "Version 2",
      "",
      line,
    ]);
  });

  it("waits for a pin, which the new drawing then shows", async () => {
    widget("1");
    const element = await mount();
    const answer = hold("DELETE 1/pin/");
    find(element, "pin").click();
    await element.reload();
    expect(sent).toEqual(["DELETE 1/pin/"]);
    answer();
    await settle();
    expect(sent).toEqual(["DELETE 1/pin/", "GET 1/", "POST 1/refresh/"]);
  });

  it("fetches, and not only refreshes, where a refresh waited for the same answer", async () => {
    const state = widget("1");
    const element = await mount();
    await pass(FLOOR);
    const answer = hold("POST 1/actions/");
    press(element);
    await element.reload();
    // This one finds the update while the action is on its way.
    state.version = 2;
    await element.refresh();
    expect(sent).toEqual(["POST 1/actions/", "POST 1/refresh/"]);
    state.from = 0;
    answer();
    await settle();
    expect(sent.slice(2)).toEqual(["GET 1/", "POST 1/refresh/"]);
    expect(shows(element, "count")).toBe("read 3");
  });
});

describe("reload() and the page", () => {
  it("reads the data at once again after a wait the server named is over", async () => {
    const state = widget("1");
    const element = await mount();
    await pass(FLOOR);
    instead.set("POST 1/refresh/", [{ status: 429, retryAfter: 30 }]);
    await element.refresh();
    await pass(30);
    expect(shows(element, "count")).toBe("read 2");
    sent = [];
    state.from = 0;
    await element.reload();
    expect(sent).toEqual(["GET 1/", "POST 1/refresh/"]);
  });

  it("lets go of the card of an element that names no widget", async () => {
    widget("1");
    const element = await mount();
    element.removeAttribute("widget-id");
    await settle();
    await element.reload();
    expect(find(element, "widget").hasAttribute("data-held")).toBe(false);
    expect(sent).toEqual([]);
  });

  it("does nothing for an element that is not on the page", async () => {
    widget("1");
    const element = await mount();
    element.remove();
    await element.reload();
    await pass(FLOOR);
    expect(sent).toEqual([]);
    const made = document.createElement(WIDGET_TAG) as AgUiWidget;
    await made.reload();
    expect(sent).toEqual([]);
  });

  it("ends where the element leaves the page meanwhile, and the widget is loaded when it is back", async () => {
    widget("1");
    const element = await mount();
    const answer = hold("GET 1/");
    const done = ended(element.reload());
    await settle();
    element.remove();
    answer();
    await settle();
    expect([done.yes, find(element, "surface").childElementCount]).toEqual([true, 0]);
    document.body.append(element);
    await settle();
    expect(title(element)).toBe("Version 1");
  });

  it("fetches once more for a call from a listener of the load, before its refresh", async () => {
    const state = widget("1");
    const element = await mount();
    const calls: Promise<void>[] = [];
    element.addEventListener("ag-ui-widget-loaded", () => calls.push(element.reload()), {
      once: true,
    });
    state.from = 0;
    await element.reload();
    await Promise.all(calls);
    await pass(FLOOR - 1);
    expect(sent).toEqual(["GET 1/", "GET 1/", "POST 1/refresh/"]);
  });

  it("adds no fetch to the tries for a call from every error, while it tries by itself", async () => {
    widget("1");
    const element = await mount();
    element.addEventListener("ag-ui-widget-error", () => void element.reload());
    instead.set(
      "GET 1/",
      [503, 503, 503].map((status) => ({ status })),
    );
    await element.reload();
    await settle();
    expect(sent).toEqual(["GET 1/"]);
    await pass(2);
    expect(sent).toHaveLength(2);
    await pass(4);
    expect(sent).toHaveLength(3);
    await pass(8);
    expect(sent.slice(3)).toEqual(["GET 1/", "POST 1/refresh/"]);
  });

  it("fetches once for a call from an error that ends the tries", async () => {
    widget("1");
    const element = await mount();
    element.addEventListener("ag-ui-widget-error", () => void element.reload(), { once: true });
    instead.set("GET 1/", [{ status: 500 }, { status: 500 }]);
    await element.reload();
    await pass(600);
    expect(sent).toEqual(["GET 1/", "GET 1/"]);
    expect(said(element)).toBe(TEXT.failed);
  });
});

describe("a fetch that the server said to wait with", () => {
  /** A widget whose first load was answered with a `429` that names 30 seconds. */
  async function waiting(): Promise<AgUiWidget> {
    widget("1");
    widget("2");
    instead.set("GET 1/", [{ status: 429, retryAfter: 30 }]);
    const element = place<AgUiWidget>(WIDGET_TAG, { "widget-id": "1" });
    await settle();
    expect([sent, said(element)]).toEqual([["GET 1/"], TEXT.failed]);
    sent = [];
    return element;
  }

  it("is made by itself once it may be, for reload(), refresh() and every other change", async () => {
    const element = await waiting();
    await pass(10);
    expect(sent).toEqual([]);
    await element.reload();
    await element.reload();
    expect(said(element)).toBe(TEXT.retrying);
    await element.refresh();
    element.catalog = { catalogId: CATALOG_ID, components: {}, renderers: {} };
    await settle();
    const place = element.parentElement as HTMLElement;
    element.remove();
    await settle();
    place.append(element);
    await pass(19.9);
    expect([sent, said(element)]).toEqual([[], TEXT.retrying]);
    await pass(0.1);
    expect(sent[0]).toBe("GET 1/");
    expect(title(element)).toBe("Version 1");
  });

  it("is not made by Try again either, which keeps its place and the focus", async () => {
    const element = await waiting();
    const retry = find(element, "retry");
    retry.focus();
    retry.click();
    await settle();
    expect([sent, said(element), retry.hidden]).toEqual([[], TEXT.retrying, false]);
    expect(element.shadowRoot?.activeElement).toBe(retry);
    retry.click();
    await pass(30);
    expect(title(element)).toBe("Version 1");
    expect(sent.filter((route) => route === "GET 1/")).toHaveLength(1);
  });

  it("is announced once, whatever asks meanwhile", async () => {
    const element = await waiting();
    await element.reload();
    const changes = vi.fn();
    new MutationObserver(changes).observe(element.shadowRoot as ShadowRoot, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    await element.reload();
    find(element, "retry").click();
    await settle();
    expect([changes.mock.calls.length, said(element)]).toEqual([0, TEXT.retrying]);
  });

  it("is made at once by Try again after a 503, which is tried as before", async () => {
    widget("1");
    instead.set("GET 1/", [{ status: 503, retryAfter: 30 }]);
    const element = await mount();
    find(element, "retry").click();
    await settle();
    expect(sent[0]).toBe("GET 1/");
  });

  it("is made by nothing where nobody asks", async () => {
    await waiting();
    await pass(600);
    expect(sent).toEqual([]);
  });

  it("is made at once for another widget, and where the 429 named no time", async () => {
    const element = await waiting();
    element.setAttribute("widget-id", "2");
    await settle();
    expect(sent[0]).toBe("GET 2/");
    instead.set("GET 2/", [{ status: 429 }]);
    await element.reload();
    sent = [];
    await element.reload();
    expect(sent[0]).toBe("GET 2/");
  });
});

describe("a reload() whose own fetch the server said to wait with", () => {
  const held = (element: Element) => find(element, "widget").hasAttribute("data-held");
  const refusal = (retryAfter = 30): Refusal => ({ status: 429, retryAfter });

  /** Drawn, then loaded again, and that fetch answered as `answers` say. */
  async function refused(...answers: Refusal[]): Promise<AgUiWidget> {
    widget("1");
    widget("2");
    const element = await mount();
    instead.set("GET 1/", answers.length > 0 ? answers : [refusal()]);
    await element.reload();
    return element;
  }

  it("is made once more by itself when the wait is over, and the card says so", async () => {
    const element = await refused();
    const retry = find(element, "retry");
    expect([sent, said(element), retry.hidden, held(element)]).toEqual([
      ["GET 1/"],
      TEXT.retrying,
      false,
      true,
    ]);
    await pass(29.9);
    expect(sent).toEqual(["GET 1/"]);
    await pass(0.1);
    expect(sent.slice(0, 2)).toEqual(["GET 1/", "GET 1/"]);
    expect([title(element), retry.hidden, held(element)]).toEqual(["Version 1", true, false]);
  });

  it("is not carried to the next widget the element is given", async () => {
    widget("1");
    widget("2");
    const element = await mount();
    await element.reload();
    await settle();
    sent = [];
    instead.set("GET 2/", [refusal()]);

    element.setAttribute("widget-id", "2");
    await settle();
    await pass(60);

    expect(sent).toEqual(["GET 2/"]);
  });

  it("is given up where that try is told to wait as well", async () => {
    const element = await refused(refusal(), refusal());
    await pass(30);
    expect([sent, said(element)]).toEqual([["GET 1/", "GET 1/"], TEXT.failed]);
    expect([find(element, "retry").hidden, held(element)]).toEqual([false, false]);
    await pass(600);
    expect(sent).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is made a second later where the server named no time to wait", async () => {
    const element = await refused(refusal(0));
    expect([sent, said(element)]).toEqual([["GET 1/"], TEXT.retrying]);
    await pass(1);
    expect(sent[1]).toBe("GET 1/");
    expect(title(element)).toBe("Version 1");
  });

  it("is still one where reload(), refresh() and Try again ask meanwhile", async () => {
    const element = await refused();
    await pass(10);
    await element.reload();
    await element.refresh();
    find(element, "retry").click();
    await settle();
    expect([sent, said(element)]).toEqual([["GET 1/"], TEXT.retrying]);
    await pass(20);
    expect(sent.filter((route) => route === "GET 1/")).toHaveLength(2);
  });

  it("leaves no timer behind where the element is taken off the page", async () => {
    const element = await refused();
    element.remove();
    await settle();
    expect(vi.getTimerCount()).toBe(0);
    await pass(600);
    expect(sent).toEqual(["GET 1/"]);
  });

  it("is dropped for another widget, whose own fetch is made at once", async () => {
    const element = await refused();
    element.setAttribute("widget-id", "2");
    await settle();
    await pass(600);
    expect(sent.filter((route) => route.startsWith("GET"))).toEqual(["GET 1/", "GET 2/"]);
    expect(title(element)).toBe("Version 1");
  });

  it("is planned for a card the list is told to load again", async () => {
    widget("1");
    listed = ["1"];
    const list = place<AgUiWidgets>(WIDGETS_TAG, {});
    await settle();
    const card = find(list, "widgets").children[0] as AgUiWidget;
    sent = [];
    instead.set("GET 1/", [refusal()]);
    await list.reload({ widgets: ["1"] });
    expect(said(card)).toBe(TEXT.retrying);
    await pass(30);
    expect(sent.filter((route) => route === "GET 1/")).toHaveLength(2);
    expect(title(card)).toBe("Version 1");
  });
});

describe("reload() of the list", () => {
  async function list(): Promise<AgUiWidgets> {
    widget("1");
    widget("2", { mode: "snapshot" });
    widget("3");
    listed = ["1", "2", "3"];
    const element = place<AgUiWidgets>(WIDGETS_TAG, {});
    await settle();
    sent = [];
    for (const state of kept.values()) {
      Object.assign(state, { version: 2, from: 0 });
    }
    return element;
  }
  const titles = (element: AgUiWidgets) => [...find(element, "widgets").children].map(title);

  it("reads the list alone where no card is named", async () => {
    const element = await list();
    await element.reload();
    await element.reload({});
    await element.reload({ widgets: [] });
    expect(sent).toEqual(["GET ", "GET ", "GET "]);
    expect(titles(element)).toEqual(["Version 1", "Version 1", "Version 1"]);
  });

  it("fetches every card inside its floor, a snapshot too, and ends once they are read", async () => {
    const element = await list();
    const read = hold("POST 3/refresh/");
    const done = ended(element.reload({ widgets: "all" }));
    await settle();
    expect(done.yes).toBe(false);
    read();
    await settle();
    expect(done.yes).toBe(true);
    expect([...sent].sort()).toEqual([
      "GET ",
      "GET 1/",
      "GET 2/",
      "GET 3/",
      "POST 1/refresh/",
      "POST 3/refresh/",
    ]);
    expect(titles(element)).toEqual(["Version 2", "Version 2", "Version 2"]);
  });

  it("fetches the cards named by id, and passes over an id that is not on the list", async () => {
    const element = await list();
    await element.reload({ widgets: ["2", "9"] });
    expect([...sent].sort()).toEqual(["GET ", "GET 2/"]);
    expect(titles(element)).toEqual(["Version 1", "Version 2", "Version 1"]);
  });

  it("ends where a card goes from the list meanwhile, and where the list is not answered", async () => {
    const element = await list();
    listed = ["2"];
    hold("GET 1/");
    await element.reload({ widgets: "all" });
    expect(titles(element)).toEqual(["Version 2"]);
    instead.set("GET ", [{ status: 503 }]);
    await expect(element.reload({ widgets: "all" })).resolves.toBeUndefined();
    sent = [];
    // The list waits for its own try, and its cards do not.
    await element.reload({ widgets: ["2"] });
    expect(sent).toEqual(["GET 2/"]);
  });
});

describe("an updated widget with data the page holds", () => {
  /** Drawn and read, then saved again, and refreshed as soon as the server lets it. */
  async function updated(): Promise<AgUiWidget> {
    const state = widget("1", { client: true });
    const element = await mount();
    expect([shows(element, "count"), shows(element, "picked")]).toEqual(["read 1", "picked"]);
    await pass(FLOOR);
    state.version = 2;
    return element;
  }

  it("has that data once the new drawing is in, with no second refresh counted", async () => {
    const element = await updated();
    await element.refresh();
    expect(title(element)).toBe("Version 2");
    expect([shows(element, "count"), shows(element, "picked")]).toEqual(["read 2", "picked"]);
    expect(sent).toEqual(["POST 1/refresh/", "GET 1/", "POST 1/refresh/"]);
    expect([tooSoon, said(element)]).toEqual([0, ""]);
  });

  it("has it where a reload() comes while the new drawing is fetched", async () => {
    const element = await updated();
    hold("GET 1/");
    void element.refresh();
    await settle();
    expect(sent).toEqual(["POST 1/refresh/", "GET 1/"]);
    await element.reload();
    expect([shows(element, "picked"), tooSoon]).toEqual(["picked", 0]);
  });

  it("has it where a listener of the load asks for a reload()", async () => {
    const element = await updated();
    element.addEventListener("ag-ui-widget-loaded", () => void element.reload(), { once: true });
    await element.refresh();
    await settle();
    expect([shows(element, "picked"), tooSoon]).toEqual(["picked", 0]);
  });

  it.each([
    ["answered", null],
    ["told to wait", { status: 429, retryAfter: 30 }],
  ])(
    "reads nothing for a drawing of a catalog the page lacks, its second leg %s",
    async (_, second) => {
      const element = await updated();
      (kept.get("1") as Kept).catalog = "https://reload.test/other";
      const handler = vi.fn(() => "picked");
      element.registerTool({
        name: "pick",
        description: "",
        parameters: { type: "object" },
        refreshable: true,
        handler,
      });
      const refreshed = vi.fn();
      element.addEventListener("ag-ui-widget-refreshed", refreshed);
      instead.set("POST 1/refresh/", [null, second]);
      await element.refresh();
      expect(sent).toEqual(["POST 1/refresh/", "GET 1/"]);
      expect([handler.mock.calls.length, refreshed.mock.calls.length]).toEqual([0, 0]);
      expect(find(element, "widget").hasAttribute("data-held")).toBe(false);
    },
  );

  it("clears an action's line once a later refresh succeeds, after one that differed twice", async () => {
    const element = await updated();
    const state = kept.get("1") as Kept;
    const fetched = hold("GET 1/");
    void element.refresh();
    await settle();
    // Saved once more after the fetch read it, so the refresh of the new drawing differs too.
    state.version = 3;
    fetched();
    await settle();
    await pass(FLOOR);
    expect(said(element)).toContain("Could not refresh.");
    state.version = 2;
    instead.set("POST 1/refresh/", [{ status: 429, retryAfter: 30 }]);
    press(element);
    await settle();
    expect(said(element)).toBe(TEXT.actionOk);
    state.from = 0;
    await pass(30);
    expect(said(element)).toBe("");
  });

  it("says when it comes where the widget was saved once more before the fetch", async () => {
    const element = await updated();
    const state = kept.get("1") as Kept;
    const told = hold("POST 1/refresh/");
    void element.refresh();
    await settle();
    state.version = 3;
    told();
    await settle();
    expect([title(element), shows(element, "picked")]).toEqual(["Version 3", ""]);
    expect([sent, said(element)]).toEqual([["POST 1/refresh/", "GET 1/"], wait(FLOOR)]);
    await pass(FLOOR);
    expect([shows(element, "picked"), tooSoon]).toEqual(["picked", 0]);
  });
});
