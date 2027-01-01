import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateBody } from "../src/conformance/validate.js";
import { WIDGET_PINNED_EVENT, WIDGET_TAG, WIDGETS_TAG } from "../src/constants.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidget } from "../src/widget/define_widget.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";
import type { ListedWidget, WidgetsLoadedDetail } from "../src/widget.js";
import recorded from "./fixtures/widgets.json";

type Body = Record<string, unknown>;

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

const BASE = "/agent/widgets/";
const ALL = `GET ${BASE}`;
const PINNED = `GET ${BASE}?pinned=1`;
const CATALOG = { catalogId: recorded.detail.body.catalogId, components: {}, renderers: {} };

/** A list row as the contract has it, cut from the widget the server recorded. */
function row(id: string, title = `Widget ${id}`): Body {
  const { scope, mode } = recorded.detail.body;
  return { id, title, scope, mode, pinned: true };
}

/** The list's answer, held to the contract's schema, so no test draws what no server sends. */
function list(...rows: Body[]): Answer {
  const body = { widgets: rows };
  expect(validateBody("widgets.schema.json", "list", body).errors).toEqual([]);
  return { status: 200, body };
}

const failure = (status: number): Answer => ({ status, body: { error: "no" } });

let sent: { route: string; init: RequestInit }[];
let routes: Record<string, Answer[]>;
/** Answers held back until their function is called, in the order they were asked. */
let held: (() => void)[];
let holding: string | null;

const asked = (route: string) => sent.filter((each) => each.route === route).length;
const settle = () => vi.advanceTimersByTimeAsync(0);

function mount(
  attributes: Record<string, string> = { pinned: "" },
  set: (list: AgUiWidgets) => void = () => {},
): AgUiWidgets {
  const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  for (const [name, value] of Object.entries({ "data-widgets-url": BASE, ...attributes })) {
    element.setAttribute(name, value);
  }
  element.catalog = CATALOG;
  set(element);
  document.body.append(element);
  return element;
}

function find(element: HTMLElement, part: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
}

const cards = (element: AgUiWidgets) => [...find(element, "widgets").children] as AgUiWidget[];
const ids = (element: AgUiWidgets) => cards(element).map((card) => card.getAttribute("widget-id"));
const said = (element: AgUiWidgets) => ({
  status: find(element, "widgets-status").textContent,
  empty: find(element, "widgets-empty").textContent,
  retry: !find(element, "widgets-retry").hidden,
});
const heard = (element: AgUiWidgets) => element.shadowRoot?.querySelector(".heard")?.textContent;

/** Say that `from` was pinned or unpinned, as a widget does once the server kept it. */
function tell(from: EventTarget, id: string, pinned: boolean): void {
  const detail = { id, pinned };
  from.dispatchEvent(
    new CustomEvent(WIDGET_PINNED_EVENT, { detail, bubbles: true, composed: true }),
  );
}

/** Something else on the page with a widgets URL, or none. */
function elsewhere(url: string | null): HTMLElement {
  const other = document.createElement("div");
  if (url !== null) {
    other.setAttribute("data-widgets-url", url);
  }
  document.body.append(other);
  return other;
}

beforeEach(() => {
  vi.useFakeTimers();
  defineWidgets();
  sent = [];
  held = [];
  holding = null;
  routes = {
    [PINNED]: [list(row("1", "Open invoices"), row("2"), row("3"))],
    [ALL]: [list(row("1"), row("4"))],
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url}`;
    sent.push({ route, init });
    const queue = routes[route] ?? [];
    const widget = new RegExp(`${BASE}(\\w+)/$`).exec(url)?.[1];
    // Any widget the list names is fetched as the recorded snapshot, which asks for nothing more.
    const answer = (queue.length > 1 ? queue.shift() : queue[0]) ?? {
      status: 200,
      body: { ...recorded.detailSnapshot.body, id: widget, pinned: true },
    };
    if (route === holding) {
      await new Promise<void>((resolve) => held.push(resolve));
    }
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body), {
      status: answer.status,
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("<ag-ui-widgets>", () => {
  it("draws the pinned widgets in the server's order, and says how many", async () => {
    const counted: unknown[] = [];
    const loaded = (event: Event) => counted.push((event as CustomEvent).detail);
    document.addEventListener("ag-ui-widgets-loaded", loaded);
    const element = mount();
    expect(said(element)).toEqual({ status: "", empty: "", retry: false });
    await Promise.resolve();
    // A list that comes fast flashes no line.
    expect(said(element).status).toBe("");
    await settle();
    document.removeEventListener("ag-ui-widgets-loaded", loaded);

    expect(sent[0]?.route).toBe(PINNED);
    expect(asked(ALL)).toBe(0);
    expect(ids(element)).toEqual(["1", "2", "3"]);
    expect(cards(element).map((card) => card.localName)).toEqual(Array(3).fill(WIDGET_TAG));
    expect(find(element, "widgets").getAttribute("role")).toBe("list");
    expect(cards(element).map((card) => card.getAttribute("role"))).toEqual(
      Array(3).fill("listitem"),
    );
    expect(said(element)).toEqual({ status: "", empty: "", retry: false });
    const listed = [
      { id: "1", title: "Open invoices", shared: false },
      { id: "2", title: "Widget 2", shared: false },
      { id: "3", title: "Widget 3", shared: false },
    ];
    expect(counted).toEqual([{ count: 3, widgets: listed }]);
  });

  it("lists as widgets what its cards show, from no answer to the last one", async () => {
    const [one, two] = [
      { id: "1", title: "Open invoices", shared: false },
      { id: "2", title: "Widget 2", shared: true },
    ];
    const both = list(row("1", "Open invoices"), { ...row("2"), scope: "shared" });
    const gone = list(row("1", "Open invoices"));
    routes[PINNED] = [failure(500), both, failure(500), failure(403), both, gone, both];
    const element = mount();
    expect(element.widgets).toEqual([]);
    await settle();
    // The first read failed, so there is nothing to list.
    expect(element.widgets).toEqual([]);
    const reading = element.reload();
    expect(element.widgets).toEqual([]);
    await reading;
    expect(element.widgets).toEqual([one, two]);
    // A failure keeps the cards, a refusal does not.
    await element.reload();
    expect(element.widgets).toEqual([one, two]);
    await element.reload();
    expect(element.widgets).toEqual([]);
    await element.reload();
    // A card that goes with no read of the list is not listed either.
    tell(cards(element)[1] as AgUiWidget, "2", false);
    expect(element.widgets).toEqual([one]);
    await settle();
    element.remove();
    expect(element.widgets).toEqual([]);
  });

  it("is not changed by what a page does to the widgets it is given", async () => {
    let given: WidgetsLoadedDetail | undefined;
    const element = mount();
    element.addEventListener("ag-ui-widgets-loaded", (event) => {
      given = (event as CustomEvent<WidgetsLoadedDetail>).detail;
    });
    await settle();
    const before = structuredClone(element.widgets);
    expect(before).toHaveLength(3);
    for (const widgets of [element.widgets, given?.widgets] as ListedWidget[][]) {
      Object.assign(widgets[0] as object, { id: "9", title: "Mine", shared: true });
      widgets.length = 1;
      expect(element.widgets).toEqual(before);
    }
    // Nothing is drawn from them: the cards, their marks and the report keep the list's own.
    element.strings = {};
    expect(ids(element)).toEqual(["1", "2", "3"]);
    const mark = cards(element)[0]?.shadowRoot?.querySelector<HTMLElement>(".mark-slot");
    expect(mark?.hidden).toBe(true);
    await element.reload();
    expect(element.widgets).toEqual(before);
  });

  it("draws no card for a row whose id would leave the widgets URL, and asks for no such widget", async () => {
    routes[ALL] = [list(row("1"), row("."), row(".."), row("4"))];
    const element = mount({});
    await settle();
    expect(ids(element)).toEqual(["1", "4"]);
    expect(asked(`GET ${BASE}1/`)).toBe(1);
    expect(sent.map(({ route }) => route)).not.toContain(`GET ${BASE}./`);
    expect(sent.map(({ route }) => route)).not.toContain(`GET ${BASE}../`);
  });

  it("draws every widget the viewer may see without the pinned attribute, and follows it", async () => {
    const element = mount({});
    await settle();
    expect(ids(element)).toEqual(["1", "4"]);
    const [first] = cards(element);
    element.setAttribute("pinned", "");
    await settle();
    expect(ids(element)).toEqual(["1", "2", "3"]);
    expect(cards(element)[0]).toBe(first);
    element.removeAttribute("pinned");
    await settle();
    expect(ids(element)).toEqual(["1", "4"]);
    expect([asked(ALL), asked(PINNED)]).toEqual([2, 1]);
  });

  it("asks for nothing without a URL, and starts over for another one", async () => {
    const element = mount({ pinned: "", "data-widgets-url": "" });
    await settle();
    await element.reload();
    expect(sent).toEqual([]);
    expect(said(element)).toEqual({ status: "", empty: "", retry: false });

    element.setAttribute("data-widgets-url", BASE);
    element.setAttribute("data-widgets-url", BASE);
    await settle();
    const before = cards(element);
    expect(before).toHaveLength(3);
    // As a framework does when it draws again: the same value is no change.
    element.setAttribute("data-widgets-url", BASE);
    await settle();
    expect(cards(element)).toEqual(before);
    expect(asked(PINNED)).toBe(1);
    routes["GET /other/?pinned=1"] = [list(row("1"))];
    element.setAttribute("data-widgets-url", "/other");
    expect(cards(element)).toEqual([]);
    await settle();
    expect(ids(element)).toEqual(["1"]);
    expect(cards(element)[0]).not.toBe(before[0]);
    expect(cards(element)[0]?.getAttribute("data-widgets-url")).toBe("/other");
    const asks = sent.length;
    element.removeAttribute("data-widgets-url");
    await settle();
    expect(cards(element)).toEqual([]);
    expect(sent).toHaveLength(asks);
  });

  it("skips a row with no id, draws one named twice once, and names one with no title by its id", async () => {
    const { title: _, ...untitled } = row("5");
    const widgets = [{ ...row("1"), id: 1 }, null, row("5"), row("5"), row(""), untitled];
    routes[PINNED] = [{ status: 200, body: { widgets: [...widgets, { ...row("6"), title: 6 }] } }];
    const element = mount();
    await settle();
    expect(ids(element)).toEqual(["5", "6"]);
    tell(cards(element)[1] as AgUiWidget, "6", false);
    expect(heard(element)).toBe("6 is no longer pinned.");
  });

  it("says a list with nothing on it is empty, in the words of what was asked", async () => {
    routes[PINNED] = [list()];
    routes[ALL] = [list()];
    const element = mount();
    await settle();
    expect(said(element)).toEqual({
      status: "",
      empty: DEFAULT_WIDGET_STRINGS.noPinnedWidgets,
      retry: false,
    });
    expect(find(element, "widgets-empty").hidden).toBe(false);
    expect(find(element, "widgets").hidden).toBe(true);
    element.removeAttribute("pinned");
    await settle();
    expect(said(element).empty).toBe(DEFAULT_WIDGET_STRINGS.noWidgets);
  });

  it("gives up on a list that is never answered after a minute, and offers it again", async () => {
    holding = PINNED;
    const element = mount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(said(element)).toEqual({
      status: "Could not load the widgets. Trying again...",
      empty: "",
      retry: true,
    });
    holding = null;
    find(element, "widgets-retry").click();
    await settle();
    expect(ids(element)).toEqual(["1", "2", "3"]);
  });

  it.each([
    [401, "Your sign-in has expired. Sign in again to see these widgets."],
    [403, "You may not see these widgets."],
  ])("says a %d is refused, with none of the cards left", async (status, line) => {
    routes[PINNED] = [list(row("1")), failure(status), list(row("1"))];
    const element = mount();
    const loaded = vi.fn();
    element.addEventListener("ag-ui-widgets-loaded", loaded);
    await settle();
    await element.reload();
    expect(said(element)).toEqual({
      status: line,
      empty: "",
      retry: true,
    });
    expect(find(element, "widgets-messages").hasAttribute("data-failed")).toBe(true);
    expect(cards(element)).toEqual([]);
    expect(loaded).toHaveBeenCalledTimes(1);
    find(element, "widgets-retry").click();
    expect(said(element)).toEqual({ status: "", empty: "", retry: false });
    await settle();
    expect(ids(element)).toEqual(["1"]);
  });

  it.each([
    ["a 500", failure(500)],
    ["a body that is no list", { status: 200, body: { widgets: {} } }],
    ["a body that is no object", { status: 200, body: [] }],
  ])("says %s is a failure, keeps the cards, and reads again on Try again", async (_, bad) => {
    routes[PINNED] = [bad, list(row("1")), bad, list(row("1"))];
    const element = mount();
    await settle();
    expect(said(element)).toEqual({
      status: "Could not load the widgets.",
      empty: "",
      retry: true,
    });
    find(element, "widgets-retry").click();
    await settle();
    const [card] = cards(element);
    await element.reload();
    expect(said(element).status).toBe("Could not load the widgets.");
    expect(cards(element)).toEqual([card]);
    find(element, "widgets-retry").click();
    await settle();
    expect(cards(element)).toEqual([card]);
    expect(said(element)).toEqual({ status: "", empty: "", retry: false });
  });

  it("gives every card what it was given, before the card is fetched the one time", async () => {
    const credentials = "include";
    const handler = vi.fn(() => 1.09);
    routes[PINNED] = [list(row("1"), row("2")), list(row("5"), row("1"))];
    routes[`GET ${BASE}1/`] = [recorded.detail];
    routes[`POST ${BASE}1/refresh/`] = [recorded.refresh, recorded.secondLeg];
    const tool = {
      name: "read_selection",
      description: "",
      parameters: { type: "object" },
      refreshable: true,
      handler,
    };
    const attributes = {
      pinned: "",
      "refresh-seconds": "300",
      "data-csrf-token": "t1",
      "data-print-button": "false",
    };
    const element = mount(attributes, (each) => {
      each.headers = { "X-One": "1" };
      each.getHeaders = async () => ({ "X-Two": "2" });
      each.credentials = credentials;
      each.trustedOrigins = ["https://one.test"];
      each.strings = { pin: "Keep" };
      each.registerTool(tool);
    });
    await settle();

    for (const { route, init } of sent) {
      const headers = new Headers(init.headers);
      const seen = [headers.get("X-One"), headers.get("X-Two"), headers.get("X-CSRFToken")];
      expect([...seen, init.credentials], route).toEqual(["1", "2", "t1", credentials]);
    }
    expect([asked(`GET ${BASE}1/`), asked(`GET ${BASE}2/`)]).toEqual([1, 1]);
    expect(handler).toHaveBeenCalledTimes(1);

    // A card that comes later is given the same, and those that stay are not fetched again.
    await element.reload();
    await settle();
    expect([1, 2, 5].map((id) => asked(`GET ${BASE}${id}/`))).toEqual([1, 1, 1]);
    const [late] = cards(element) as [AgUiWidget];
    expect(late.getAttribute("widget-id")).toBe("5");
    expect(late.getAttribute("refresh-seconds")).toBe("300");
    expect(late.getAttribute("data-print-button")).toBe("false");
    expect(late.catalog).toBe(element.catalog);
    expect([late.headers, late.getHeaders, late.credentials, late.trustedOrigins]).toEqual([
      element.headers,
      element.getHeaders,
      element.credentials,
      element.trustedOrigins,
    ]);
    expect(find(late, "pin").textContent).toBe("Keep");
  });

  it("passes a later change on to the cards that are there", async () => {
    vi.stubGlobal("print", () => {});
    const element = mount({ pinned: "", "data-csrf-token": "t1" });
    await settle();
    const [card] = cards(element) as [AgUiWidget];
    const fetched = asked(`GET ${BASE}1/`);
    element.headers = { "X-One": "1" };
    element.getHeaders = () => ({});
    element.credentials = "omit";
    element.trustedOrigins = ["https://one.test"];
    element.strings = { pin: "Keep", noPinnedWidgets: "Nothing here" };
    element.setAttribute("refresh-seconds", "9");
    element.setAttribute("data-csrf-cookie", "c");
    element.setAttribute("data-csrf-header", "X-H");
    element.removeAttribute("data-csrf-token");
    const register = vi.spyOn(card, "registerTool");
    const tool = { name: "t", description: "", parameters: {}, handler: () => 1 };
    element.registerTool(tool);
    expect(register).toHaveBeenCalledWith(tool);
    expect([card.headers, card.getHeaders]).toEqual([element.headers, element.getHeaders]);
    expect([card.credentials, card.trustedOrigins]).toEqual(["omit", ["https://one.test"]]);
    expect(element.strings.noPinnedWidgets).toBe("Nothing here");
    expect(find(card, "pin").textContent).toBe("Keep");
    const passed = ["refresh-seconds", "data-csrf-cookie", "data-csrf-header", "data-csrf-token"];
    expect(passed.map((name) => card.getAttribute(name))).toEqual(["9", "c", "X-H", null]);
    expect(find(card, "print").hidden).toBe(false);
    element.setAttribute("data-print-button", "false");
    expect(find(card, "print").hidden).toBe(true);
    element.removeAttribute("data-print-button");
    expect(find(card, "print").hidden).toBe(false);
    await settle();
    expect([asked(`GET ${BASE}1/`), asked(PINNED)]).toEqual([fetched, 1]);

    // A single widget is fetched again for another catalog, so each card is.
    element.catalog = null;
    expect(card.catalog).toBeNull();
    await settle();
    expect(asked(`GET ${BASE}1/`)).toBe(fetched + 1);
    expect(() => {
      element.catalog = { catalogId: "" } as never;
    }).toThrow(/ag-ui-widgets catalog/);
  });

  it("tells the console once of an origin that gets its headers and is not trusted", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const far = { pinned: "", "data-widgets-url": "https://far.test/w/" };
    routes["GET https://far.test/w/?pinned=1"] = [list()];
    const element = mount(far, (each) => {
      each.headers = { Authorization: "Bearer x" };
    });
    await settle();
    await element.reload();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0])).toContain("https://far.test");

    mount(far, (each) => {
      each.headers = { Authorization: "Bearer x" };
      each.trustedOrigins = ["https://far.test"];
    });
    await settle();
    expect(asked("GET https://far.test/w/?pinned=1")).toBe(3);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("reading the list again", () => {
  it("keeps the cards that stay, and adds and takes away only what changed", async () => {
    routes[PINNED]?.push(list(row("9"), row("1"), row("3")));
    const element = mount();
    await settle();
    const [one, , three] = cards(element);
    await element.reload();
    await settle();
    expect(ids(element)).toEqual(["9", "1", "3"]);
    expect([cards(element)[1], cards(element)[2]]).toEqual([one, three]);
    expect([1, 2, 3, 9].map((id) => asked(`GET ${BASE}${id}/`))).toEqual([1, 1, 1, 1]);
  });

  it("draws nothing of a read that a newer one took the place of", async () => {
    const element = mount();
    await settle();
    holding = PINNED;
    routes[PINNED] = [list(row("7")), list(row("8"))];
    const loaded = vi.fn();
    element.addEventListener("ag-ui-widgets-loaded", loaded);
    const reads = [element.reload()];
    await settle();
    reads.push(element.reload());
    await settle();
    expect(held).toHaveLength(2);
    expect(sent.at(-2)?.init.signal?.aborted).toBe(true);
    held[1]?.();
    await settle();
    expect(ids(element)).toEqual(["8"]);
    held[0]?.();
    await Promise.all(reads);
    expect(ids(element)).toEqual(["8"]);
    expect(loaded).toHaveBeenCalledTimes(1);
  });

  it("asks once when it is told to in the task that connects it", async () => {
    const element = mount();
    await element.reload();
    await settle();
    expect(asked(PINNED)).toBe(1);
  });

  it("stops everything once it leaves the page, and starts over when it is back", async () => {
    const element = mount();
    await settle();
    holding = PINNED;
    void element.reload();
    await settle();
    const listening = vi.spyOn(document, "removeEventListener");
    element.remove();
    expect(listening.mock.calls.map(([type]) => type)).toContain(WIDGET_PINNED_EVENT);
    expect(sent.at(-1)?.init.signal?.aborted).toBe(true);
    expect(cards(element)).toEqual([]);
    held[0]?.();
    await settle();
    expect(cards(element)).toEqual([]);

    const asks = sent.length;
    tell(elsewhere(BASE), "77", true);
    await element.reload();
    element.setAttribute("pinned", "again");
    await settle();
    expect(sent).toHaveLength(asks);

    holding = null;
    document.body.append(element);
    await settle();
    expect(ids(element)).toEqual(["1", "2", "3"]);
  });
});

describe("pinning and the list", () => {
  it("takes away a card its viewer unpins, says so, and reads nothing again", async () => {
    routes[`DELETE ${BASE}1/pin/`] = [{ status: 204, body: null }];
    const element = mount();
    await settle();
    const pinned = vi.fn();
    element.addEventListener(WIDGET_PINNED_EVENT, pinned);
    find(cards(element)[0] as AgUiWidget, "pin").click();
    await settle();
    expect(ids(element)).toEqual(["2", "3"]);
    expect(heard(element)).toBe("Open invoices is no longer pinned.");
    expect(pinned).toHaveBeenCalledTimes(1);
    expect(asked(PINNED)).toBe(1);

    // Pinned again elsewhere, it is back, and nothing says it is not.
    tell(elsewhere(BASE), "1", true);
    await settle();
    expect(ids(element)).toEqual(["1", "2", "3"]);
    expect(heard(element)).toBe("");
  });

  it("says the list is empty once the last card goes", async () => {
    routes[PINNED] = [list(row("1"))];
    const element = mount();
    await settle();
    tell(cards(element)[0] as AgUiWidget, "1", true);
    expect(ids(element)).toEqual(["1"]);
    tell(cards(element)[0] as AgUiWidget, "1", false);
    expect(said(element).empty).toBe(DEFAULT_WIDGET_STRINGS.noPinnedWidgets);
    expect(heard(element)).toBe("Widget 1 is no longer pinned.");
  });

  it("reads the list again after an unpin that a read was already on its way for", async () => {
    const element = mount();
    await settle();
    holding = PINNED;
    void element.reload();
    await settle();
    routes[PINNED] = [list(row("2"), row("3"))];
    tell(cards(element)[0] as AgUiWidget, "1", false);
    await settle();
    held[0]?.();
    await settle();
    expect(ids(element)).toEqual(["2", "3"]);
    held[1]?.();
    await settle();
    expect(ids(element)).toEqual(["2", "3"]);
    expect(asked(PINNED)).toBe(3);
  });

  it("reads itself again, once, for a pin or an unpin elsewhere that it does not show", async () => {
    const element = mount();
    await settle();
    const kept = cards(element);
    tell(elsewhere(BASE), "9", true);
    tell(elsewhere(BASE), "2", false);
    await settle();
    expect(asked(PINNED)).toBe(2);
    expect(cards(element)).toEqual(kept);
    expect(asked(`GET ${BASE}1/`)).toBe(1);

    tell(elsewhere(BASE), "2", true); // it is there
    tell(elsewhere(BASE), "9", false); // it is not
    tell(elsewhere("/other/"), "9", true);
    tell(elsewhere(null), "9", true);
    tell(document, "9", true);
    await settle();
    expect(asked(PINNED)).toBe(2);

    // Another spelling of the same address.
    tell(elsewhere(new URL(BASE, location.href).href.slice(0, -1)), "9", true);
    await settle();
    expect(asked(PINNED)).toBe(3);

    // While the list is on its way, no one can tell what it will show.
    holding = PINNED;
    void element.reload();
    await settle();
    tell(elsewhere(BASE), "2", true);
    await settle();
    expect(asked(PINNED)).toBe(5);
  });

  it("leaves the list of every widget alone, whatever is pinned where", async () => {
    const element = mount({});
    await settle();
    tell(cards(element)[0] as AgUiWidget, "1", false);
    tell(elsewhere(BASE), "9", true);
    await settle();
    expect(ids(element)).toEqual(["1", "4"]);
    expect(heard(element)).toBe("");
    expect(asked(ALL)).toBe(1);
  });
});

describe("deleting a widget", () => {
  const gone = (status: number): Answer => ({ status, body: { error: "no" } });
  const card = (element: AgUiWidgets, id: string) =>
    cards(element).find((each) => each.getAttribute("widget-id") === id) as AgUiWidget;
  const route = (id: string) => `DELETE ${BASE}${id}/`;
  /** What a card offers and asks: no button is null, as is a question that is not open. */
  const shown = (each: AgUiWidget) => ({
    button: seen(each, "delete"),
    question: seen(each, "delete-question"),
    status: find(each, "delete-status")?.textContent,
  });

  function seen(each: AgUiWidget, name: string): string | null {
    const element = find(each, name);
    return element === null || element.closest("[hidden]") !== null ? null : element.textContent;
  }

  /** Open the question of a card, and press one of its buttons or neither. */
  function press(each: AgUiWidget, ...names: string[]): void {
    for (const name of names) {
      expect(seen(each, name), name).not.toBeNull();
      find(each, name).click();
    }
  }

  it("asks first, names the widget, and sends nothing until it is told to", async () => {
    const element = mount();
    await settle();
    const first = card(element, "1");
    expect(shown(first)).toEqual({ button: "Delete", question: null, status: "" });
    press(first, "delete");
    expect(shown(first).question).toBe('Delete "Open invoices"?CancelDelete');
    const question = find(first, "delete-question");
    expect(question.getAttribute("role")).toBe("group");
    const id = question.getAttribute("aria-labelledby");
    expect(first.shadowRoot?.getElementById(id ?? "")?.textContent).toBe('Delete "Open invoices"?');
    press(first, "delete-cancel");
    expect(shown(first).question).toBeNull();
    await settle();
    expect(asked(route("1"))).toBe(0);
    expect(shown(card(element, "2")).question).toBeNull();
  });

  it("says that a shared widget goes from everyone, and only of a shared one", async () => {
    routes[ALL] = [list({ ...row("1"), scope: "shared" }, { ...row("2"), scope: "personal" })];
    const element = mount({});
    await settle();
    const told = "It is shared: deleting it takes it away from everyone.";
    for (const [id, words] of [
      ["1", told],
      ["2", ""],
    ] as const) {
      press(card(element, id), "delete");
      const shared = find(card(element, id), "delete-shared");
      expect([shared.textContent, shared.hidden]).toEqual([words, words === ""]);
    }
    expect(find(card(element, "1"), "delete-question").getAttribute("aria-describedby")).toBe(
      find(card(element, "1"), "delete-shared").id,
    );
  });

  it.each([204, 404])("takes the card off the list once the server answers %i", async (status) => {
    routes[route("1")] = [gone(status)];
    const errors = vi.fn();
    const element = mount({ pinned: "", "data-csrf-token": "token" }, (each) => {
      each.credentials = "include";
      each.getHeaders = () => ({ Authorization: "Bearer 1" });
    });
    element.addEventListener("ag-ui-widget-error", errors);
    await settle();
    const left = cards(element).slice(1);
    press(card(element, "1"), "delete", "delete-agree");
    expect(shown(card(element, "1")).status).toBe("Deleting...");
    expect(
      card(element, "1").shadowRoot?.querySelector('.delete-status > [part="spinner"]'),
    ).not.toBeNull();
    await settle();

    expect(cards(element)).toEqual(left);
    expect(heard(element)).toBe("Open invoices is deleted.");
    expect(errors).not.toHaveBeenCalled();
    expect([asked(route("1")), asked(PINNED)]).toEqual([1, 1]);
    const { init } = sent.find((each) => each.route === route("1")) as { init: RequestInit };
    const headers = init.headers as Headers;
    expect(init.credentials).toBe("include");
    expect(headers.get("X-CSRFToken")).toBe("token");
    expect(headers.get("Authorization")).toBe("Bearer 1");
  });

  it("says the list is empty once its last widget is deleted", async () => {
    routes[ALL] = [list(row("1"))];
    routes[route("1")] = [gone(204)];
    const element = mount({});
    await settle();
    press(card(element, "1"), "delete", "delete-agree");
    await settle();
    expect(said(element)).toEqual({
      status: "",
      empty: DEFAULT_WIDGET_STRINGS.noWidgets,
      retry: false,
    });
  });

  it.each([
    [403, "You may not delete this widget."],
    [200, "Could not delete the widget."],
    [401, "Could not delete the widget."],
    [500, "Could not delete the widget."],
  ])("keeps the card on a %i, says why, and can be asked again", async (status, why) => {
    routes[route("1")] = [gone(status), gone(204)];
    const element = mount();
    const errors: unknown[] = [];
    element.addEventListener("ag-ui-widget-error", (event) => errors.push(event));
    await settle();
    const first = card(element, "1");
    press(first, "delete", "delete-agree");
    await settle();

    expect(ids(element)).toEqual(["1", "2", "3"]);
    expect(shown(first)).toEqual({ button: "Delete", question: null, status: why });
    expect(find(first, "delete-status").getAttribute("role")).toBe("status");
    expect(find(first, "surface").textContent).not.toBe("");
    expect(errors.map((event) => (event as CustomEvent).detail)).toEqual([
      { id: "1", during: "delete", status },
    ]);
    expect((errors[0] as Event).composed).toBe(true);
    const line = find(first, "delete-status").firstChild;
    await element.reload();
    // Not written again, or it would be read out again.
    expect(find(first, "delete-status").firstChild).toBe(line);

    press(first, "delete");
    expect(shown(first).status).toBe("");
    press(first, "delete-agree");
    await settle();
    expect(ids(element)).toEqual(["2", "3"]);
  });

  it("gives up on a delete that is never answered after a minute", async () => {
    const element = mount();
    await settle();
    holding = route("1");
    press(card(element, "1"), "delete", "delete-agree");
    await vi.advanceTimersByTimeAsync(59_999);
    expect(shown(card(element, "1")).status).toBe("Deleting...");
    await vi.advanceTimersByTimeAsync(1);
    expect(shown(card(element, "1")).status).toBe("Could not delete the widget.");
  });

  it("sends one request however often it is pressed, and cannot be cancelled once sent", async () => {
    routes[route("1")] = [gone(204)];
    const element = mount();
    await settle();
    holding = route("1");
    const first = card(element, "1");
    press(first, "delete", "delete-agree", "delete-agree", "delete-cancel", "delete");
    find(first, "delete-question").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    press(first, "delete-agree");
    await settle();
    expect(asked(route("1"))).toBe(1);
    expect(shown(first)).toMatchObject({
      question: expect.stringContaining("Open invoices"),
      status: "Deleting...",
    });
    for (const name of ["delete-agree", "delete-cancel"]) {
      expect(find(first, name).getAttribute("aria-disabled")).toBe("true");
    }
    press(card(element, "2"), "delete");
    expect(find(card(element, "2"), "delete-agree").getAttribute("aria-disabled")).toBe("false");
    held[0]?.();
    await settle();
    expect(ids(element)).toEqual(["2", "3"]);
    expect(shown(card(element, "2")).question).not.toBeNull();
  });

  it("keeps the question through a read of the list, in the words the list has now", async () => {
    const element = mount();
    await settle();
    const first = card(element, "1");
    press(first, "delete");
    routes[PINNED] = [list(row("2"), { ...row("1", "Renamed"), scope: "shared" })];
    routes[route("1")] = [gone(204)];
    await element.reload();
    expect(card(element, "1")).toBe(first);
    expect(shown(first).question).toContain('Delete "Renamed"?It is shared');
    press(first, "delete-agree");
    await settle();
    expect(ids(element)).toEqual(["2"]);
  });

  it("reads the list again after a delete that a read was already on its way for", async () => {
    const element = mount();
    await settle();
    routes[route("1")] = [gone(204)];
    holding = PINNED;
    void element.reload();
    await settle();
    press(card(element, "1"), "delete", "delete-agree");
    await settle();
    expect(ids(element)).toEqual(["2", "3"]);
    holding = null;
    held[0]?.(); // Read before the delete, so it still has the widget.
    routes[PINNED] = [list(row("2"), row("3"))];
    await settle();
    expect(asked(PINNED)).toBe(3);
    expect(ids(element)).toEqual(["2", "3"]);
    expect(heard(element)).toBe("Open invoices is deleted.");
  });

  it("leaves the list as it is where a read took the card away before the answer", async () => {
    const element = mount();
    await settle();
    routes[route("1")] = [gone(204)];
    holding = route("1");
    press(card(element, "1"), "delete", "delete-agree");
    await settle();
    routes[PINNED] = [list(row("3"))];
    await element.reload();
    held[0]?.();
    await settle();
    expect(ids(element)).toEqual(["3"]);
    expect(heard(element)).toBe("");
  });

  it("offers it on a card that could not be drawn, by itself", async () => {
    routes[`GET ${BASE}1/`] = [gone(500)];
    routes[route("1")] = [gone(204)];
    const element = mount({ pinned: "", "chat-about": "" });
    await settle();
    const first = card(element, "1");
    expect(["title", "pin", "chat-about", "delete"].map((name) => seen(first, name))).toEqual([
      null,
      null,
      null,
      "Delete",
    ]);
    press(first, "delete", "delete-agree");
    await settle();
    expect(ids(element)).toEqual(["2", "3"]);
  });

  it("keeps the focus on Delete when a refresh finds the widget gone", async () => {
    routes[`GET ${BASE}1/`] = [recorded.detail];
    routes[`POST ${BASE}1/refresh/`] = [{ status: 200, body: { paths: [] } }, gone(404)];
    const element = mount();
    await settle();
    const first = card(element, "1");
    const button = find(first, "delete");
    button.focus();
    expect(first.shadowRoot?.activeElement).toBe(button);
    await first.refresh();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(find(first, "status").textContent).toBe("This widget could not be found.");
    expect(first.shadowRoot?.activeElement).toBe(button);
  });

  it("keeps the focus on the open question when a refresh finds the widget gone", async () => {
    routes[`GET ${BASE}1/`] = [recorded.detail];
    routes[`POST ${BASE}1/refresh/`] = [{ status: 200, body: { paths: [] } }, gone(404)];
    const element = mount();
    await settle();
    const first = card(element, "1");
    press(first, "delete");
    const question = find(first, "delete-question");
    expect(first.shadowRoot?.activeElement).toBe(question);
    await first.refresh();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(find(first, "status").textContent).toBe("This widget could not be found.");
    expect(first.shadowRoot?.activeElement).toBe(question);
  });

  it("offers no Chat about this on a card that could not be drawn, whatever the list is told later", async () => {
    routes[`GET ${BASE}1/`] = [gone(500)];
    const element = mount();
    await settle();
    const first = card(element, "1");
    element.setAttribute("chat-about", "");
    expect(["chat-about", "delete"].map((name) => seen(first, name))).toEqual([null, "Delete"]);
  });

  it("is turned off and on by the host, on a card that could not be drawn too", async () => {
    routes[`GET ${BASE}2/`] = [gone(500)];
    const element = mount({ pinned: "", "data-delete-button": "false" });
    await settle();
    const all = () => cards(element).map((each) => seen(each, "delete"));
    const footer = () => find(card(element, "2"), "footer").hidden;
    expect([all(), footer()]).toEqual([[null, null, null], true]);
    expect(seen(card(element, "1"), "pin")).toBe("Pin");
    element.removeAttribute("data-delete-button");
    expect([all(), footer()]).toEqual([["Delete", "Delete", "Delete"], false]);
    press(card(element, "1"), "delete");
    element.setAttribute("data-delete-button", "false");
    expect([all(), footer()]).toEqual([[null, null, null], true]);
    expect(shown(card(element, "1")).question).toBeNull();
    expect(seen(card(element, "1"), "pin")).toBe("Pin");
    element.setAttribute("data-delete-button", "");
    expect(all()).toEqual(["Delete", "Delete", "Delete"]);
    expect(asked(PINNED)).toBe(1);
  });

  it("says it in the host's words, changed while the question is open too", async () => {
    routes[route("1")] = [gone(403)];
    const element = mount({ pinned: "" }, (each) => {
      each.strings = { delete: "Apagar" };
    });
    await settle();
    const first = card(element, "1");
    press(first, "delete");
    element.strings = {
      delete: "Eliminar",
      deletePrompt: "Eliminar {title}?",
      deleteCancel: "Cancelar",
      deleteForbidden: "Sem permissao.",
    };
    expect(shown(first)).toMatchObject({
      button: "Eliminar",
      question: "Eliminar Open invoices?CancelarEliminar",
    });
    press(first, "delete-agree");
    await settle();
    expect(shown(first).status).toBe("Sem permissao.");
  });

  it("is not on a widget that stands by itself", async () => {
    defineWidget();
    const alone = document.createElement(WIDGET_TAG) as AgUiWidget;
    alone.setAttribute("data-widgets-url", BASE);
    alone.setAttribute("widget-id", "1");
    document.body.append(alone);
    await settle();
    expect(find(alone, "title").hidden).toBe(false);
    expect(find(alone, "delete")).toBeNull();
  });
});

describe("printing the list", () => {
  it("prints its cards in order under a heading, names one that is not there, and takes all back", async () => {
    let printed: (string | undefined)[] = [];
    vi.stubGlobal("print", () => {
      const lines = [...document.querySelectorAll("ag-ui-print")].flatMap((paper) => [
        ...(paper.shadowRoot?.querySelectorAll('[part="report"], [part="title"], .failed') ?? []),
      ]);
      printed = [document.title, ...lines.map((line) => line.textContent)];
      window.dispatchEvent(new Event("afterprint"));
    });
    vi.setSystemTime(new Date(2026, 2, 5, 23, 30));
    routes[`GET ${BASE}1/`] = [failure(404)];
    const { title } = recorded.detailSnapshot.body;
    const element = mount({ pinned: "" });
    await settle();
    find(element, "widgets-print").click();
    // The day is the viewer's own.
    expect(printed).toEqual([
      "Pinned widgets 2026-03-05",
      "Pinned widgets",
      "Open invoices",
      "This widget could not be found.",
      title,
      title,
    ]);
    expect(document.querySelector("ag-ui-print")).toBeNull();
    expect(cards(element).every((card) => find(card, "surface") !== null)).toBe(true);
  });
});

describe("defineWidgets", () => {
  it("throws naming the tag when another class holds it, and defines nothing over it", () => {
    const get = vi.spyOn(customElements, "get");
    const own = customElements.get(WIDGET_TAG);
    get.mockImplementation((tag) => (tag === WIDGET_TAG ? own : HTMLElement));
    expect(defineWidgets).toThrow(/<ag-ui-widgets> is already defined by another class/);
    get.mockReturnValue(HTMLElement);
    expect(defineWidgets).toThrow(/<ag-ui-widget> is already defined/);
    get.mockRestore();
    expect(defineWidget).not.toThrow();
  });
});
