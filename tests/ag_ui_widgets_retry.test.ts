import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateBody } from "../src/conformance/validate.js";
import { WIDGET_PINNED_EVENT, WIDGETS_TAG } from "../src/constants.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";
import recorded from "./fixtures/widgets.json";

/** What a list of saved widgets does by itself when reading it got no answer. */

interface Answer {
  /** `0` is no answer at all. */
  readonly status: number;
  readonly body: unknown;
}

const BASE = "/agent/widgets/";
const OTHER = "/other/";
const ALL = `GET ${BASE}`;
const PINNED = `GET ${BASE}?pinned=1`;
const CATALOG = { catalogId: recorded.detail.body.catalogId, components: {}, renderers: {} };
const SECOND = 1000;
/** When each of the four tries is sent after the one before it, with nothing added at random. */
const WAITS = [2, 4, 8, 16];
const RETRYING = "Could not load the widgets. Trying again...";
const FAILED = "Could not load the widgets.";

/** The list's answer, held to the contract's schema, so no test draws what no server sends. */
function list(...ids: string[]): Answer {
  const { scope, mode } = recorded.detail.body;
  const widgets = ids.map((id) => ({ id, title: `Widget ${id}`, scope, mode, pinned: true }));
  expect(validateBody("widgets.schema.json", "list", { widgets }).errors).toEqual([]);
  return { status: 200, body: { widgets } };
}

const failure = (status: number): Answer => ({ status, body: { error: "no" } });
const DOWN = failure(503);

let sent: { route: string; signal: AbortSignal | null | undefined }[];
/** The answers of each list, the last one over and over. */
let routes: Record<string, Answer[]>;
/** While set, a list's answer waits here until its function is called. */
let held: (() => void)[] | null;

const asked = (route = PINNED) => sent.filter((each) => each.route === route).length;
const settle = () => vi.advanceTimersByTimeAsync(0);
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * SECOND);

function mount(attributes: Record<string, string> = { pinned: "" }): AgUiWidgets {
  const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  for (const [name, value] of Object.entries({ "data-widgets-url": BASE, ...attributes })) {
    element.setAttribute(name, value);
  }
  element.catalog = CATALOG;
  document.body.append(element);
  return element;
}

function find(element: HTMLElement, part: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
}

const cards = (element: AgUiWidgets) => [...find(element, "widgets").children] as HTMLElement[];
const ids = (element: AgUiWidgets) => cards(element).map((card) => card.getAttribute("widget-id"));
const said = (element: AgUiWidgets) => find(element, "widgets-status").textContent;
const offered = (element: AgUiWidgets) => !find(element, "widgets-retry").hidden;

/** Hide or show the document, as a tab switch does. */
function setHidden(hidden: boolean): void {
  Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** What the line of the list is changed to from now on, each write of it. */
function lines(element: AgUiWidgets): () => string[] {
  const written: string[] = [];
  const node = find(element, "widgets-status");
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

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  defineWidgets();
  sent = [];
  held = null;
  routes = {};
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url}`;
    sent.push({ route, signal: init.signal });
    const queue = routes[route];
    const id = /(\w+)\/$/.exec(url)?.[1];
    // Any widget the list names is fetched as the recorded snapshot, which asks for nothing more.
    const answer = (queue && (queue.length > 1 ? queue.shift() : queue[0])) ?? {
      status: 200,
      body: { ...recorded.detailSnapshot.body, id, pinned: true },
    };
    if (queue !== undefined && held !== null) {
      const waiting = held;
      await new Promise<void>((resolve) => waiting.push(resolve));
    }
    if (answer.status === 0) {
      throw new TypeError("Failed to fetch");
    }
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  Reflect.deleteProperty(document, "hidden");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a list that got no answer", () => {
  it.each([
    ["no answer", 0],
    ["a 502", 502],
    ["a 503", 503],
    ["a 504", 504],
  ])("reads itself again by itself after %s, and draws its cards", async (_, status) => {
    routes[PINNED] = [failure(status), list("1", "2")];
    const element = mount();
    const loaded = vi.fn();
    const errors = vi.fn();
    element.addEventListener("ag-ui-widgets-loaded", loaded);
    element.addEventListener("ag-ui-widget-error", errors);
    await settle();
    expect(said(element)).toBe(RETRYING);
    expect(offered(element)).toBe(true);
    expect(find(element, "widgets-messages").hasAttribute("data-failed")).toBe(true);
    await vi.advanceTimersByTimeAsync(2 * SECOND - 1);
    expect(asked()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(ids(element)).toEqual(["1", "2"]);
    expect(said(element)).toBe("");
    expect(offered(element)).toBe(false);
    expect(find(element, "widgets-messages").hasAttribute("data-failed")).toBe(false);
    await pass(600);
    expect(asked()).toBe(2);
    expect(loaded).toHaveBeenCalledTimes(1);
    expect(errors).not.toHaveBeenCalled();
  });

  it.each([
    ["a 401", failure(401)],
    ["a 403", failure(403)],
    ["a 404", failure(404)],
    ["a 429", failure(429)],
    ["a 500", failure(500)],
    ["a body that is no list", { status: 200, body: {} }],
  ])("asks nothing by itself after %s", async (_, answer) => {
    routes[PINNED] = [DOWN, answer];
    const element = mount();
    await pass(600);
    expect(asked()).toBe(2);
    expect(offered(element)).toBe(true);
    expect(said(element)).not.toBe(RETRYING);
  });

  it("stops after four tries, each wait longer, with one line for them all and one at the end", async () => {
    routes[PINNED] = [DOWN];
    const element = mount();
    await settle();
    const written = lines(element);
    for (const [index, wait] of WAITS.entries()) {
      expect(said(element)).toBe(RETRYING);
      expect(written()).toEqual([]);
      await vi.advanceTimersByTimeAsync(wait * SECOND - 1);
      expect(asked()).toBe(index + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(asked()).toBe(index + 2);
    }
    expect(written()).toEqual([FAILED]);
    expect(offered(element)).toBe(true);
    await pass(3600);
    expect(asked()).toBe(5);
  });

  it("adds up to half of a wait at random", async () => {
    vi.mocked(Math.random).mockReturnValue(0.5);
    routes[PINNED] = [DOWN];
    mount();
    await vi.advanceTimersByTimeAsync(2_499);
    expect(asked()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked()).toBe(2);
  });

  it("makes no try while the page is hidden, and one when it is shown", async () => {
    routes[PINNED] = [DOWN, DOWN, list("1")];
    const element = mount();
    await settle();
    setHidden(true);
    await pass(3600);
    expect(asked()).toBe(1);
    setHidden(false);
    await settle();
    expect(asked()).toBe(2);
    await pass(4);
    expect(ids(element)).toEqual(["1"]);
  });

  it("keeps the cards it has while a later read is tried again", async () => {
    routes[PINNED] = [list("1", "2"), DOWN, DOWN, list("2", "3")];
    const element = mount();
    await settle();
    const before = cards(element);
    await element.reload();
    expect(said(element)).toBe(RETRYING);
    expect(offered(element)).toBe(true);
    expect(cards(element)).toEqual(before);
    await pass(2);
    expect(asked()).toBe(3);
    expect(cards(element)).toEqual(before);
    expect(find(element, "widgets").hidden).toBe(false);
    await pass(4);
    expect(ids(element)).toEqual(["2", "3"]);
    expect(cards(element)[0]).toBe(before[1]);
    expect([said(element), offered(element)]).toEqual(["", false]);
  });

  it("keeps the cards it has when a later read fails for good, and says so", async () => {
    routes[PINNED] = [list("1", "2"), DOWN];
    const element = mount();
    await settle();
    const before = cards(element);
    await element.reload();
    await pass(600);
    expect(asked()).toBe(6);
    expect(cards(element)).toEqual(before);
    expect([said(element), offered(element)]).toEqual([FAILED, true]);
  });

  it.each([401, 403])("takes the cards away when a try is answered with a %d", async (status) => {
    routes[PINNED] = [list("1"), DOWN, failure(status)];
    const element = mount();
    await settle();
    await element.reload();
    expect(ids(element)).toEqual(["1"]);
    await pass(2);
    expect(cards(element)).toEqual([]);
  });
});

describe("asking for the list while it tries by itself", () => {
  it("sends nothing for reload(), however often a page calls it, while a try waits", async () => {
    routes[PINNED] = [DOWN];
    const element = mount();
    await settle();
    let resolved = 0;
    const again = async () => {
      await element.reload();
      resolved += 1;
    };
    // A page that asks ten times a second, and once the moment the last call came back.
    for (let tenth = 1; tenth < 20; tenth += 1) {
      void again().then(again);
      await pass(0.1);
      expect(asked()).toBe(1);
    }
    expect(resolved).toBe(38);
    await pass(0.1);
    expect(asked()).toBe(2);
    void again();
    // Nor did the calls start the count over.
    await pass(600);
    expect(asked()).toBe(5);
  });

  it("sends nothing for reload() while a try waits for the page to be shown", async () => {
    routes[PINNED] = [DOWN];
    const element = mount();
    await settle();
    setHidden(true);
    await pass(60);
    await element.reload();
    expect(asked()).toBe(1);
  });

  it("asks at once for reload() after the last try, for four more", async () => {
    routes[PINNED] = [DOWN];
    const element = mount();
    await pass(600);
    expect(asked()).toBe(5);
    await element.reload();
    expect(asked()).toBe(6);
    await pass(600);
    expect(asked()).toBe(10);
  });

  it("asks once, at once, for Try again while a try waits, and counts from there", async () => {
    routes[PINNED] = [DOWN];
    const element = mount();
    await pass(7);
    expect(asked()).toBe(3);
    find(element, "widgets-retry").click();
    expect([said(element), offered(element)]).toEqual(["", false]);
    await settle();
    expect([asked(), said(element)]).toEqual([4, RETRYING]);
    await pass(600);
    expect(asked()).toBe(8);
  });

  it("puts the try aside that waited when Try again was pressed", async () => {
    routes[PINNED] = [DOWN, list("1")];
    const element = mount();
    await pass(1);
    held = [];
    find(element, "widgets-retry").click();
    await pass(30);
    expect(asked()).toBe(2);
    held[0]?.();
    await pass(600);
    expect(ids(element)).toEqual(["1"]);
    expect(asked()).toBe(2);
  });

  it("draws only the newer answer where Try again is pressed while a try is on its way", async () => {
    routes[PINNED] = [DOWN, DOWN, list("1")];
    const element = mount();
    await settle();
    held = [];
    await pass(2);
    expect([asked(), said(element), offered(element)]).toEqual([2, RETRYING, true]);
    find(element, "widgets-retry").click();
    await settle();
    expect(sent.at(-2)?.signal?.aborted).toBe(true);
    held[1]?.();
    await settle();
    expect(ids(element)).toEqual(["1"]);
    held[0]?.();
    await pass(600);
    expect(ids(element)).toEqual(["1"]);
    expect([asked(), said(element)]).toEqual([3, ""]);
  });

  it("asks at once for a widget pinned elsewhere on the page, which the server answered", async () => {
    routes[PINNED] = [DOWN, list("1")];
    const element = mount();
    await settle();
    const other = document.createElement("div");
    other.setAttribute("data-widgets-url", BASE);
    document.body.append(other);
    const detail = { id: "1", pinned: true };
    other.dispatchEvent(new CustomEvent(WIDGET_PINNED_EVENT, { detail, bubbles: true }));
    await settle();
    expect(ids(element)).toEqual(["1"]);
    await pass(600);
    expect(asked()).toBe(2);
  });
});

describe("a try that waits, once the list is another one", () => {
  it("is dropped when the list leaves the page, and one that comes back starts over", async () => {
    routes[PINNED] = [DOWN];
    const element = mount();
    await pass(6);
    expect(asked()).toBe(3);
    const listening = vi.spyOn(document, "removeEventListener");
    element.remove();
    expect(listening.mock.calls.map(([type]) => type)).toContain("visibilitychange");
    expect(vi.getTimerCount()).toBe(0);
    await pass(600);
    expect(asked()).toBe(3);
    document.body.append(element);
    await settle();
    expect(asked()).toBe(4);
    await pass(600);
    expect(asked()).toBe(8);
  });

  it("is not planned for an answer that comes after the list left the page", async () => {
    routes[PINNED] = [DOWN];
    held = [];
    const element = mount();
    await settle();
    element.remove();
    held[0]?.();
    await pass(600);
    expect(asked()).toBe(1);
    expect([said(element), offered(element)]).toEqual(["", false]);
  });

  it("is dropped for another URL, which has all its tries, and for none", async () => {
    routes = { [PINNED]: [DOWN], [`GET ${OTHER}?pinned=1`]: [DOWN] };
    const element = mount();
    await pass(6);
    expect(asked()).toBe(3);
    element.setAttribute("data-widgets-url", OTHER);
    expect([said(element), offered(element)]).toEqual(["", false]);
    await pass(600);
    expect([asked(), asked(`GET ${OTHER}?pinned=1`)]).toEqual([3, 5]);
    element.setAttribute("data-widgets-url", BASE);
    await settle();
    expect(asked()).toBe(4);
    element.removeAttribute("data-widgets-url");
    await pass(600);
    expect(asked()).toBe(4);
  });

  it("is dropped when pinned changes, for a read that has all its tries", async () => {
    routes = { [PINNED]: [DOWN], [ALL]: [DOWN] };
    const element = mount();
    await pass(6);
    element.removeAttribute("pinned");
    await pass(600);
    expect([asked(), asked(ALL)]).toEqual([3, 5]);
  });

  it("does not hold back a reload() in the task that changed the list", async () => {
    routes = { [PINNED]: [DOWN], [ALL]: [list("4")] };
    const element = mount();
    await settle();
    element.removeAttribute("pinned");
    await element.reload();
    expect(ids(element)).toEqual(["4"]);
    await pass(600);
    expect([asked(), asked(ALL)]).toEqual([1, 1]);
  });
});

describe("what the list says of it", () => {
  it("says that the sign-in expired for a 401, and as before for a 403", async () => {
    routes[PINNED] = [failure(401), failure(403)];
    const element = mount();
    await settle();
    expect(said(element)).toBe("Your sign-in has expired. Sign in again to see these widgets.");
    expect(offered(element)).toBe(true);
    expect(find(element, "widgets-messages").hasAttribute("data-failed")).toBe(true);
    find(element, "widgets-retry").click();
    await settle();
    expect(said(element)).toBe("You may not see these widgets.");
    expect(offered(element)).toBe(true);
  });

  it("says loading again, without the button, for Try again over the cards it has", async () => {
    routes[PINNED] = [list("1"), failure(500)];
    const element = mount();
    await settle();
    await element.reload();
    expect([said(element), offered(element)]).toEqual([FAILED, true]);
    held = [];
    find(element, "widgets-retry").click();
    await vi.advanceTimersByTimeAsync(300);
    expect([said(element), offered(element), ids(element)]).toEqual([
      DEFAULT_WIDGET_STRINGS.listLoading,
      false,
      ["1"],
    ]);
  });

  it("says both new lines in the host's words, changed while they show too", async () => {
    routes[PINNED] = [DOWN, failure(401)];
    const element = mount();
    element.strings = { listRetrying: "Ainda a tentar", listSignInExpired: "Inicie sessao" };
    await settle();
    expect(said(element)).toBe("Ainda a tentar");
    element.strings = { listRetrying: "Outra vez", listSignInExpired: "Entre" };
    expect(said(element)).toBe("Outra vez");
    await pass(2);
    expect(said(element)).toBe("Entre");
    element.strings = {};
    expect(said(element)).toBe(DEFAULT_WIDGET_STRINGS.listSignInExpired);
  });

  // With cards to draw it is a test of `tests/browser`: happy-dom makes no card while a shadow root has focus.
  it("keeps the focus on Try again through its tries, and in the list once it is read", async () => {
    routes[PINNED] = [DOWN, DOWN, list()];
    const element = mount();
    await settle();
    const button = find(element, "widgets-retry");
    button.focus();
    held = [];
    await pass(2);
    expect(button.hidden).toBe(false);
    held[0]?.();
    held = null;
    await settle();
    expect(element.shadowRoot?.activeElement).toBe(button);
    await pass(4);
    expect(button.hidden).toBe(true);
    expect(element.shadowRoot?.activeElement).toBe(find(element, "widgets-messages"));
  });

  it("takes no focus when it draws a list nobody was on", async () => {
    routes[PINNED] = [DOWN, list("1")];
    const element = mount();
    await pass(2);
    expect(ids(element)).toEqual(["1"]);
    expect(element.shadowRoot?.activeElement).toBeNull();
  });
});
