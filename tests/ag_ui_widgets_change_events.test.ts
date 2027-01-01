import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WIDGET_TAG, WIDGETS_TAG } from "../src/constants.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";
import recorded from "./fixtures/widget_sharing.json";
import widgets from "./fixtures/widgets.json";

/**
 * `ag-ui-widget-deleted` and `ag-ui-widget-shared`, over the list and the moves a released
 * django-ag-ui answered: there 1 is personal and can be shared, 5 is shared and can be taken
 * back. The events are listened for by their literal names, as a page does.
 */

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

type Row = Record<string, unknown> & { readonly id: string };
type Heard = { readonly type: string; readonly detail: unknown };

const A = recorded.answers;
const BASE = "/agent/widgets/";
const LIST = `GET ${BASE}`;
const CATALOG = { catalogId: widgets.detail.body.catalogId, components: {}, renderers: {} };
const DELETED = "ag-ui-widget-deleted";
const SHARED = "ag-ui-widget-shared";
const ERROR = "ag-ui-widget-error";
const GONE: Answer = { status: 204, body: null };
/** Not a status: the request gets no answer. */
const DOWN: Answer = { status: 0, body: null };

const get = (id: string) => `GET ${BASE}${id}/`;
const remove = (id: string) => `DELETE ${BASE}${id}/`;
const patch = (id: string) => `PATCH ${BASE}${id}/`;
const refusal = (status: number): Answer => ({ status, body: { error: "no" } });

/** The recorded list without the widgets named. */
function without(...ids: string[]): Answer {
  const rows = A.list.body.widgets as Row[];
  return { status: 200, body: { widgets: rows.filter(({ id }) => !ids.includes(id)) } };
}

let sent: string[];
let routes: Record<string, Answer[]>;
let held: (() => void)[];
let holding: string | null;

const asked = (route: string) => sent.filter((each) => each === route).length;
const settle = () => vi.advanceTimersByTimeAsync(0);
const release = async () => {
  holding = null;
  held.pop()?.();
  await settle();
};

async function mount<T extends HTMLElement>(
  tag: string,
  attributes: Record<string, string> = {},
): Promise<T> {
  const element = document.createElement(tag) as T & { catalog: unknown };
  for (const [name, value] of Object.entries({ "data-widgets-url": BASE, ...attributes })) {
    element.setAttribute(name, value);
  }
  element.catalog = CATALOG;
  document.body.append(element);
  await settle();
  return element;
}

const mountList = (attributes?: Record<string, string>) =>
  mount<AgUiWidgets>(WIDGETS_TAG, attributes);
const mountWidget = (id: string, attributes?: Record<string, string>) =>
  mount<AgUiWidget>(WIDGET_TAG, { "widget-id": id, ...attributes });

const find = (element: HTMLElement, part: string) =>
  element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
const cards = (element: AgUiWidgets) => [...find(element, "widgets").children] as AgUiWidget[];
const ids = (element: AgUiWidgets) => cards(element).map((card) => card.getAttribute("widget-id"));
const card = (element: AgUiWidgets, id: string) =>
  cards(element).find((each) => each.getAttribute("widget-id") === id) as AgUiWidget;
const status = (element: HTMLElement) => find(element, "status").textContent;

/**
 * Press a card's button, and the one that agrees to what it asks. The question gives the focus
 * up first: happy-dom throws for `activeElement` of a shadow root while it is in another one.
 */
function agree(element: AgUiWidgets, id: string, name: "delete" | "share"): void {
  const asking = card(element, id);
  find(asking, name).click();
  find(asking, `${name}-question`).blur();
  find(asking, `${name}-agree`).click();
}

/** The events `target` hears of these types, in their order. */
function heard(target: EventTarget, ...types: string[]): Heard[] {
  const events: Heard[] = [];
  for (const type of types.length > 0 ? types : [DELETED, SHARED]) {
    const { signal } = listening;
    const hear = (event: Event) => events.push({ type, detail: (event as CustomEvent).detail });
    target.addEventListener(type, hear, { signal });
  }
  return events;
}

/** Something on the page tells of a change, as a list of `url` does. */
function tell(type: string, detail: unknown, url: string | null = BASE): void {
  const from = document.createElement("div");
  if (url !== null) {
    from.setAttribute("data-widgets-url", url);
  }
  document.body.append(from);
  from.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
}

const deleted = (id: string): Heard => ({ type: DELETED, detail: { id } });
const shared = (id: string, to: boolean): Heard => ({ type: SHARED, detail: { id, shared: to } });

/** Aborted after each test: what it listens for on the document goes with it. */
let listening: AbortController;

beforeEach(() => {
  vi.useFakeTimers();
  defineWidgets();
  sent = [];
  held = [];
  holding = null;
  routes = { [LIST]: [A.list] };
  listening = new AbortController();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url}`;
    sent.push(route);
    const queue = routes[route] ?? [];
    const id = new RegExp(`${BASE}(\\w+)/$`).exec(url)?.[1];
    const answer = (queue.length > 1 ? queue.shift() : queue[0]) ?? {
      status: 200,
      body: { ...widgets.detailSnapshot.body, id },
    };
    if (route === holding) {
      await new Promise<void>((resolve) => held.push(resolve));
    }
    if (answer === DOWN) {
      throw new TypeError("down");
    }
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body), {
      status: answer.status,
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  listening.abort();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("a widget deleted from the list", () => {
  it.each([204, 404])(
    "is told once, on its card, the list and the page, after a %i",
    async (code) => {
      routes[remove("1")] = [code === 204 ? GONE : refusal(code)];
      const element = await mountList();
      const events = [card(element, "1"), element, document].map((each) => heard(each));
      let last: CustomEvent | null = null;
      let listed: string[] = [];
      document.addEventListener(DELETED, (event) => {
        last = event as CustomEvent;
        listed = element.widgets.map(({ id }) => id);
      });
      agree(element, "1", "delete");
      expect(events).toEqual([[], [], []]);
      await settle();

      expect(events).toEqual([[deleted("1")], [deleted("1")], [deleted("1")]]);
      expect(last).toMatchObject({ bubbles: true, composed: true, cancelable: false });
      // A page that hears it finds the list as it is now.
      expect(listed).toEqual(["2", "3", "4", "5", "6", "7"]);
      expect(asked(LIST)).toBe(1);
    },
  );

  it.each([
    ["a 403", refusal(403), 403],
    ["a 500", refusal(500), 500],
    ["a page in place of the answer", { status: 200, body: {} }, 200],
    ["no answer", DOWN, null],
  ])("is told as a failure alone after %s", async (_name, answer, code) => {
    routes[remove("1")] = [answer];
    const element = await mountList();
    const events = heard(document, DELETED, SHARED, ERROR);
    agree(element, "1", "delete");
    await settle();
    expect(events).toEqual([{ type: ERROR, detail: { id: "1", during: "delete", status: code } }]);
    expect(ids(element)).toContain("1");
  });

  it("is told by the list where a read took the card away before the answer", async () => {
    routes[LIST] = [A.list, without("1")];
    routes[remove("1")] = [GONE];
    const element = await mountList();
    const events = [element, document].map((each) => heard(each));
    holding = remove("1");
    agree(element, "1", "delete");
    await element.reload();
    expect(ids(element)).not.toContain("1");
    await release();
    expect(events).toEqual([[deleted("1")], [deleted("1")]]);
  });

  it("is not told once the list left the page, or lists another URL", async () => {
    routes[remove("1")] = [GONE];
    routes["GET /other/"] = [A.list];
    const element = await mountList();
    const events = [element, document].map((each) => heard(each));
    holding = remove("1");
    agree(element, "1", "delete");
    element.setAttribute("data-widgets-url", "/other/");
    await settle();
    await release();
    expect(ids(element)).toContain("1");

    element.setAttribute("data-widgets-url", BASE);
    await settle();
    holding = remove("1");
    agree(element, "1", "delete");
    element.remove();
    await release();
    expect(asked(remove("1"))).toBe(2);
    expect(events).toEqual([[], []]);
  });

  it("leaves a list that was taken off the page and put back meanwhile", async () => {
    routes[remove("1")] = [GONE];
    const element = await mountList();
    const events = heard(document);
    holding = remove("1");
    agree(element, "1", "delete");
    element.remove();
    document.body.append(element);
    await settle();
    expect(ids(element)).toContain("1");
    await release();
    expect(ids(element)).not.toContain("1");
    expect(events).toEqual([deleted("1")]);
  });
});

describe("a widget shared or taken back from the list", () => {
  it.each([
    ["shared", "1", A.shared, A.listShared, true],
    ["taken back", "5", A.takenBackUnseen, A.listUnseen, false],
  ])("is told once, on its card, the list and the page: %s", async (_name, id, kept, after, to) => {
    routes[LIST] = [A.list, after];
    routes[patch(id)] = [kept];
    const element = await mountList();
    const events = [card(element, id), element, document].map((each) => heard(each));
    let last: CustomEvent | null = null;
    let listed: boolean | undefined;
    document.addEventListener(
      SHARED,
      (event) => {
        last = event as CustomEvent;
        listed = element.widgets.find((each) => each.id === id)?.shared;
      },
      { signal: listening.signal },
    );
    agree(element, id, "share");
    expect(events).toEqual([[], [], []]);
    await settle();

    expect(events).toEqual([[shared(id, to)], [shared(id, to)], [shared(id, to)]]);
    expect(last).toMatchObject({ bubbles: true, composed: true, cancelable: false });
    expect(listed).toBe(to);
    expect(asked(LIST)).toBe(2);
  });

  it.each([
    ["a 400", refusal(400), 400],
    ["a 403", refusal(403), 403],
    ["a page in place of the answer", { status: 200, body: {} }, 200],
    ["no answer", DOWN, null],
  ])("is told as a failure alone after %s", async (_name, answer, code) => {
    routes[patch("1")] = [answer];
    const element = await mountList();
    const events = heard(document, DELETED, SHARED, ERROR);
    agree(element, "1", "share");
    await settle();
    expect(events).toEqual([{ type: ERROR, detail: { id: "1", during: "share", status: code } }]);
  });

  it.each([
    ["alone", false],
    ["after a read had taken the card away", true],
  ])("is told as neither where the server has no such widget to move, %s", async (_name, read) => {
    routes[LIST] = [A.list, without("1")];
    routes[patch("1")] = [refusal(404)];
    const element = await mountList();
    const events = heard(document);
    holding = patch("1");
    agree(element, "1", "share");
    await settle();
    if (read) {
      await element.reload();
    }
    await release();
    expect(ids(element)).toEqual(["2", "3", "4", "5", "6", "7"]);
    expect(events).toEqual([]);
  });

  it("is told by the list where a read took the card away before the answer", async () => {
    routes[LIST] = [A.list, A.listUnseen];
    routes[patch("5")] = [A.takenBackUnseen];
    const element = await mountList();
    const events = heard(document);
    holding = patch("5");
    agree(element, "5", "share");
    await element.reload();
    expect(ids(element)).not.toContain("5");
    await release();
    expect(events).toEqual([shared("5", false)]);
    expect(asked(LIST)).toBe(2);
  });

  it("is not told once the list left the page", async () => {
    routes[patch("1")] = [A.shared];
    const element = await mountList();
    const events = [element, document].map((each) => heard(each));
    holding = patch("1");
    agree(element, "1", "share");
    element.remove();
    await release();
    expect(events).toEqual([[], []]);
  });
});

describe("the other lists of the page", () => {
  it("drop a widget deleted in one of them, ask nothing and tell nothing more", async () => {
    routes[LIST] = [without("2", "3", "4", "5", "6", "7")];
    routes["GET /other/"] = [without()];
    routes[remove("1")] = [GONE];
    const [one, same, other] = [
      await mountList(),
      await mountList({ "data-widgets-url": BASE.slice(0, -1) }),
      await mountList({ "data-widgets-url": "/other/" }),
    ];
    const events = heard(document);
    const before = sent.length;
    agree(one, "1", "delete");
    await settle();
    expect([one, same].map(ids)).toEqual([[], []]);
    expect(find(same, "widgets-empty").textContent).toBe(DEFAULT_WIDGET_STRINGS.noWidgets);
    // It is read out once, by the list it was deleted from.
    const read = [one, same].map((each) => each.shadowRoot?.querySelector(".heard")?.textContent);
    expect(read).toEqual(["Open invoices is deleted.", ""]);
    expect(ids(other)).toContain("1");
    expect(events).toEqual([deleted("1")]);
    expect(sent.slice(before)).toEqual([remove("1")]);
  });

  it.each([
    ["204", GONE],
    ["404", refusal(404)],
  ])("tell nothing of a delete they heard of first, their own answered %s", async (_name, late) => {
    routes[remove("1")] = [GONE, late];
    const [one, other] = [await mountList(), await mountList()];
    const events = [document, other].map((each) => heard(each));
    holding = remove("1");
    agree(one, "1", "delete");
    agree(other, "1", "delete");
    await settle();
    held.shift()?.();
    await settle();
    expect(ids(other)).not.toContain("1");
    await release();
    expect(asked(remove("1"))).toBe(2);
    expect(events).toEqual([[deleted("1")], []]);
  });

  it("read again where a read on its way may be from before the change", async () => {
    const element = await mountList();
    for (const [type, detail] of [
      [DELETED, { id: "9" }],
      [SHARED, { id: "9", shared: true }],
    ] as const) {
      holding = LIST;
      const before = asked(LIST);
      const reading = element.reload();
      await settle();
      tell(type, detail);
      await release();
      await reading;
      expect(asked(LIST), type).toBe(before + 2);
    }
  });

  it("read again, once, for a move they do not show, and for no other", async () => {
    routes[LIST] = [A.list, A.list, A.listShared];
    routes[patch("1")] = [A.shared];
    const [one, other] = [await mountList(), await mountList()];
    const events = heard(document);
    const before = asked(LIST);
    agree(one, "1", "share");
    await settle();
    expect([one, other].map((each) => each.widgets[0]?.shared)).toEqual([true, true]);
    expect(asked(LIST)).toBe(before + 2);
    expect(events).toEqual([shared("1", true)]);

    tell(SHARED, { id: "1", shared: true });
    tell(SHARED, { id: "9", shared: true });
    tell(SHARED, { id: "1", shared: false }, "/other/");
    tell(SHARED, { id: "1", shared: false }, null);
    await settle();
    expect(asked(LIST)).toBe(before + 2);
  });

  it("hear nothing once off the page", async () => {
    const element = await mountList();
    element.remove();
    const before = sent.length;
    tell(DELETED, { id: "1" });
    tell(SHARED, { id: "1", shared: true });
    await settle();
    expect(sent).toHaveLength(before);
  });
});

describe("a widget that stands by itself", () => {
  it("says it is gone once it is deleted from a list, with no request and no error", async () => {
    routes[remove("1")] = [GONE];
    routes[get("1")] = [{ status: 200, body: { ...widgets.detailSnapshot.body, id: "1" } }];
    const list = await mountList();
    const [same, other, elsewhere] = [
      await mountWidget("1"),
      await mountWidget("2"),
      await mountWidget("1", { "data-widgets-url": "/other/" }),
    ];
    const events = heard(document, DELETED, SHARED, ERROR);
    const before = sent.length;
    agree(list, "1", "delete");
    await settle();
    expect(status(same)).toBe("This widget could not be found.");
    expect(find(same, "surface").childNodes).toHaveLength(0);
    expect([find(same, "title").hidden, find(same, "retry").hidden]).toEqual([true, false]);
    expect([other, elsewhere].map((each) => find(each, "title").hidden)).toEqual([false, false]);
    expect(events).toEqual([deleted("1")]);
    expect(sent.slice(before)).toEqual([remove("1")]);
  });

  it("draws nothing of a fetch that was on its way when it was deleted", async () => {
    holding = get("1");
    const element = await mountWidget("1");
    tell(DELETED, { id: "1" });
    await release();
    expect(status(element)).toBe("This widget could not be found.");
    expect(find(element, "surface").childNodes).toHaveLength(0);
  });

  it("knows whether it is shared from its own read, and nothing before or without one", async () => {
    routes[get("1")] = [widgets.detailSnapshot];
    routes[get("2")] = [widgets.detailSharedUnread];
    routes[get("3")] = [refusal(403)];
    holding = get("1");
    const [own, theirs, refused] = [
      await mountWidget("1"),
      await mountWidget("2"),
      await mountWidget("3"),
    ];
    expect([own, theirs, refused].map((each) => each.shared)).toEqual([null, true, null]);
    let told: boolean | null = null;
    own.addEventListener("ag-ui-widget-loaded", () => {
      told = own.shared;
    });
    await release();
    expect([told, own.shared]).toEqual([false, false]);
    theirs.remove();
    expect(theirs.shared).toBeNull();
  });

  it("follows a move made in a list, one made while it is fetched too", async () => {
    routes[LIST] = [A.list, A.listShared];
    routes[patch("1")] = [A.shared];
    const list = await mountList();
    const [same, other] = [await mountWidget("1"), await mountWidget("2")];
    expect(same.shared).toBe(false);
    agree(list, "1", "share");
    await settle();
    expect([same, other, card(list, "1")].map((each) => each.shared)).toEqual([true, false, true]);

    holding = get("1");
    const late = await mountWidget("1");
    tell(SHARED, { id: "1", shared: true });
    expect(late.shared).toBeNull();
    await release();
    expect(late.shared).toBe(true);
    late.remove();
    document.body.append(late);
    await settle();
    // Fetched anew, so what the server says now is what counts.
    expect(late.shared).toBe(false);
  });

  it("forgets a share heard during a fetch that failed, once a retry reads it", async () => {
    const personal = { ...widgets.detailSnapshot.body, id: "1" };
    routes[get("1")] = [refusal(503), { status: 200, body: personal }];
    holding = get("1");
    const element = await mountWidget("1");
    tell(SHARED, { id: "1", shared: true });
    await release();
    expect(element.shared).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked(get("1"))).toBe(2);
    expect(element.shared).toBe(false);
  });

  it("hears nothing once off the page", async () => {
    const element = await mountWidget("1");
    element.remove();
    tell(DELETED, { id: "1" });
    expect(status(element)).toBe("");
  });
});

describe("an element taken off the page", () => {
  it("takes back every listener it put on the document", async () => {
    const adds = vi.spyOn(document, "addEventListener");
    const removes = vi.spyOn(document, "removeEventListener");
    const elements = [await mountList(), await mountWidget("1")];
    for (const element of elements) {
      element.remove();
    }
    await settle();
    const kept = adds.mock.calls.filter(
      ([type, listener]) =>
        !removes.mock.calls.some(([gone, from]) => gone === type && from === listener),
    );
    expect(adds.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining([DELETED, SHARED]),
    );
    expect(kept.map(([type]) => type)).toEqual([]);
  });
});
