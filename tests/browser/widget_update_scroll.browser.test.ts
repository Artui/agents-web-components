import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import { WIDGET_DELETED_EVENT } from "../../src/constants.js";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";

/**
 * Where the page is scrolled to while a card fetches the widget it shows again, because that was
 * updated, and that the height it keeps meanwhile is gone afterwards.
 */

const BASE = "/agent/widgets/";
const CATALOG_ID = "https://scroll.test/catalog";
/** The height of the box that scrolls. */
const WINDOW = 400;
/** The least height a card has when nothing holds it. */
const NONE = "0px";

/** The version the server holds, and the lines its drawing has. */
let version: number;
let lines: number;
/** What a fetch of the widget waits for, and the status it then answers. */
let held: Promise<void>;
let status: number;
let fetched: number;
let printed: string[];
let snapshot: boolean;
let floor: number;
/** Whether a fetch comes without the data, as for a version nobody has read yet: then the card is high for its data. */
let blank: boolean;
/** What the answer to a refresh waits for. */
let heldRead: Promise<void>;

const later = window.setTimeout.bind(window);
const frames = async (count = 3): Promise<void> => {
  for (let at = 0; at < count; at += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};
/** How far an element stands below the top of the box that scrolls. */
const topOf = (element: Element, scroller: Element): number =>
  Math.round(element.getBoundingClientRect().top - scroller.getBoundingClientRect().top);
/** Wait in the browser's own time, faked timers or not. */
async function until(check: () => boolean): Promise<void> {
  for (let turn = 0; !check(); turn += 1) {
    expect(turn, check.toString()).toBeLessThan(500);
    await new Promise((resolve) => later(resolve, 10));
  }
}
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

/** Hold the next fetches back until what this returns is called. */
function holdFetch(): () => void {
  let open = (): void => {};
  held = new Promise((resolve) => (open = resolve));
  return open;
}

const find = (element: Element, part: string) =>
  element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
const title = (element: Element) => find(element, "title").textContent;
const said = (element: Element) => find(element, "status").textContent ?? "";
const leastHeight = (element: Element) => getComputedStyle(find(element, "widget")).minHeight;

const detail = (): Record<string, unknown> => ({
  id: "1",
  title: `Version ${version}`,
  scope: "personal",
  mode: snapshot ? "snapshot" : "live",
  pinned: true,
  version,
  catalogId: CATALOG_ID,
  operations: [
    {
      version: "1.0",
      createSurface: {
        surfaceId: "s",
        catalogId: CATALOG_ID,
        components: [
          {
            id: "root",
            component: "Column",
            children: ["count", ...Array.from({ length: lines }, (_, at) => `line${at}`)],
          },
          { id: "count", component: "Text", text: { "@path": "/count" } },
          ...Array.from({ length: lines }, (_, at) => ({
            id: `line${at}`,
            component: "Text",
            text: `Line ${at}`,
          })),
        ],
        dataModel: { count: blank ? null : 1 },
      },
    },
  ],
  paths: snapshot ? [] : [{ path: "/count", binding: "bound" }],
  actions: [],
  minRefreshSeconds: floor,
});

interface Page {
  readonly scroller: HTMLElement;
  /** The element the host put on its page: the widget, or the list it is in. */
  readonly placed: HTMLElement;
  readonly widget: AgUiWidget;
}

/** A box that scrolls, with so much above the card and so much below it. */
async function open(above: number, below: number, tag = WIDGET_TAG): Promise<Page> {
  const scroller = document.createElement("div");
  scroller.style.cssText = `height: ${WINDOW}px; overflow: auto`;
  const space = (height: number): HTMLElement => {
    const block = document.createElement("div");
    block.style.height = `${height}px`;
    return block;
  };
  const placed = document.createElement(tag) as AgUiWidget | AgUiWidgets;
  placed.setAttribute("data-widgets-url", BASE);
  placed.setAttribute("widget-id", "1");
  placed.catalog = { catalogId: CATALOG_ID, components: {}, renderers: {} };
  scroller.append(space(above), placed, space(below));
  document.body.append(scroller);
  const widget = () =>
    (tag === WIDGET_TAG ? placed : placed.shadowRoot?.querySelector(WIDGET_TAG)) as AgUiWidget;
  await until(() => (widget() ?? null) !== null && title(widget()) === "Version 1");
  await widget().refresh();
  return { scroller, placed, widget: widget() };
}

/** Update the widget and refresh it, and stop once its fetch is on its way and was drawn empty. */
async function update({ widget }: Page): Promise<{ readonly done: Promise<void> }> {
  version += 1;
  const before = fetched;
  const done = widget.refresh();
  await until(() => fetched === before + 1);
  await frames();
  expect(find(widget, "surface").childElementCount).toBe(0);
  return { done };
}

beforeEach(() => {
  defineWidgets();
  version = 1;
  lines = 20;
  held = Promise.resolve();
  status = 200;
  fetched = 0;
  printed = [];
  [snapshot, floor, blank, heldRead] = [false, 0, false, Promise.resolve()];
  vi.stubGlobal("print", () => {
    const papers = [...document.querySelectorAll("ag-ui-print")];
    printed.push(papers.map((paper) => paper.shadowRoot?.textContent).join("|"));
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.slice(BASE.length);
    if (path === "" || path.startsWith("?")) {
      const { id, title, scope, mode, pinned } = detail();
      return new Response(JSON.stringify({ widgets: [{ id, title, scope, mode, pinned }] }));
    }
    if (path.endsWith("refresh/")) {
      const value = blank ? `${version} `.repeat(9000) : version;
      const paths = [{ path: "/count", status: "ok", value }];
      await heldRead;
      return new Response(JSON.stringify({ paths, version }));
    }
    expect(init.method).toBe("GET");
    const answer = detail();
    fetched += 1;
    await held;
    return new Response(JSON.stringify(answer), { status });
  });
});

afterEach(async () => {
  vi.useRealTimers();
  document.body.replaceChildren();
  window.dispatchEvent(new Event("afterprint"));
  await cdp().send("Emulation.setEmulatedMedia", { media: "" });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each([
  ["a widget", WIDGET_TAG],
  ["a card of a list", WIDGETS_TAG],
])("the scroll position while %s is updated", (_, tag) => {
  it("stays at the end of the page, with the focus elsewhere", async () => {
    const page = await open(100, 0, tag);
    const { scroller, widget } = page;
    scroller.scrollTop = scroller.scrollHeight;
    const at = scroller.scrollTop;
    expect(at).toBeGreaterThan(50);
    const arrive = holdFetch();
    const { done } = await update(page);
    const meanwhile = scroller.scrollTop;
    arrive();
    await done;
    await frames();
    expect(title(widget)).toBe("Version 2");
    expect([meanwhile, scroller.scrollTop]).toEqual([at, at]);
    expect(leastHeight(widget)).toBe(NONE);
  });

  it("stays on a card partly above the view, with the focus on its Refresh button", async () => {
    // All of the card fits the view, or the browser would have no reason to scroll to it.
    lines = 6;
    const page = await open(600, 1200, tag);
    const { scroller, widget } = page;
    const button = find(widget, "refresh");
    button.focus({ preventScroll: true });
    scroller.scrollTop = 600;
    scroller.scrollTop += topOf(widget, scroller) + 60;
    await frames();
    const at = scroller.scrollTop;
    expect(topOf(widget, scroller)).toBe(-60);
    expect(topOf(button, scroller)).toBeGreaterThan(0);
    const arrive = holdFetch();
    const { done } = await update(page);
    const meanwhile = scroller.scrollTop;
    arrive();
    await done;
    await frames();
    expect(title(widget)).toBe("Version 2");
    expect(widget.shadowRoot?.activeElement).toBe(find(widget, "widget"));
    expect([meanwhile, scroller.scrollTop]).toEqual([at, at]);
  });
});

describe.each([
  ["a widget", WIDGET_TAG],
  ["a card of a list", WIDGETS_TAG],
])("the scroll position while %s is loaded by reload()", (_, tag) => {
  const reload = ({ placed }: Page): Promise<void> =>
    tag === WIDGET_TAG
      ? (placed as AgUiWidget).reload()
      : (placed as AgUiWidgets).reload({ widgets: ["1"] });

  it.each([
    ["at the top of the view", 0],
    ["a little above the view", 4],
    ["partly above the view", 60],
  ])("stays on a card %s, drawn some frames before its data is in", async (_where, above) => {
    // A card that is all in the view is what the browser keeps in place. One that is not leaves it to choose
    // within: while the card is empty, the line that says it loads, which the drawing then moves down.
    lines = 6;
    const page = await open(600, 1200, tag);
    const { scroller, widget } = page;
    scroller.scrollTop = 600;
    scroller.scrollTop += topOf(widget, scroller) + above;
    await frames();
    const at = scroller.scrollTop;
    version = 2;
    const arrive = holdFetch();
    let read = (): void => {};
    heldRead = new Promise((resolve) => (read = resolve));
    const done = reload(page);
    await until(() => fetched === 2);
    await frames();
    const emptied = scroller.scrollTop;
    arrive();
    await until(() => title(widget) === "Version 2");
    await frames();
    const drawn = scroller.scrollTop;
    read();
    await done;
    await frames();
    expect([emptied, drawn, scroller.scrollTop]).toEqual([at, at, at]);
    expect(leastHeight(widget)).toBe(NONE);
  });

  it("stays at the end of the page until the data is in, where the fetch has none", async () => {
    [floor, blank] = [60, true];
    lines = 1;
    const page = await open(100, 0, tag);
    const { scroller, widget } = page;
    await until(() => widget.offsetHeight > WINDOW);
    scroller.scrollTop = scroller.scrollHeight;
    const [at, height] = [scroller.scrollTop, widget.offsetHeight];
    const stays = async (): Promise<void> => {
      await frames();
      expect([scroller.scrollTop, widget.offsetHeight]).toEqual([at, height]);
    };
    version = 2;
    const arrive = holdFetch();
    let read = (): void => {};
    heldRead = new Promise((resolve) => (read = resolve));
    const done = reload(page);
    await until(() => fetched === 2);
    expect(find(widget, "surface").childElementCount).toBe(0);
    await stays();
    arrive();
    await until(() => title(widget) === "Version 2");
    await stays();
    // Another drops that read, and its end lets nothing go that the newer load keeps.
    const again = holdFetch();
    void reload(page);
    await until(() => fetched === 3);
    read();
    heldRead = new Promise((resolve) => (read = resolve));
    await stays();
    again();
    await until(() => title(widget) === "Version 2");
    await stays();
    read();
    await done;
    await stays();
    expect(leastHeight(widget)).toBe(NONE);
  });

  it("stays on a snapshot partly above the view, with the focus on one of its buttons", async () => {
    snapshot = true;
    lines = 6;
    const page = await open(600, 1200, tag);
    const { scroller, widget } = page;
    find(widget, "print").focus({ preventScroll: true });
    scroller.scrollTop = 600;
    scroller.scrollTop += topOf(widget, scroller) + 60;
    await frames();
    const at = scroller.scrollTop;
    version = 2;
    const arrive = holdFetch();
    const done = reload(page);
    await until(() => fetched === 2);
    await frames();
    const meanwhile = scroller.scrollTop;
    arrive();
    await done;
    await frames();
    expect([title(widget), leastHeight(widget)]).toEqual(["Version 2", NONE]);
    expect([meanwhile, scroller.scrollTop]).toEqual([at, at]);
    expect(widget.shadowRoot?.activeElement).toBe(find(widget, "widget"));
  });
});

/** A widget partly above the end of its page, scrolled there, with its updated form on the way. */
async function updating(): Promise<
  Page & { readonly at: number; readonly height: number; readonly arrive: () => void }
> {
  lines = 6;
  const page = await open(300, 200);
  page.scroller.scrollTop = page.scroller.scrollHeight;
  expect(topOf(page.widget, page.scroller)).toBeLessThan(0);
  const [at, height] = [page.scroller.scrollTop, page.widget.offsetHeight];
  const arrive = holdFetch();
  await update(page);
  expect(page.widget.offsetHeight).toBe(height);
  return { ...page, at, height, arrive };
}

describe("the height a card keeps while it is updated", () => {
  it("is kept through the tries at a load that failed, and by Try again, without scrolling", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { scroller, widget, at, height, arrive } = await updating();
    const stays = async (): Promise<void> => {
      await frames();
      expect([widget.offsetHeight, scroller.scrollTop]).toEqual([height, at]);
    };
    status = 503;
    arrive();
    await until(() => said(widget).endsWith("Trying again..."));
    await stays();

    // A try that comes by itself.
    await pass(2);
    await until(() => fetched === 3);
    await stays();

    const retry = find(widget, "retry");
    retry.focus({ preventScroll: true });
    retry.click();
    await until(() => fetched === 4 && said(widget).endsWith("Trying again..."));
    expect(widget.shadowRoot?.activeElement).toBe(find(widget, "widget"));
    await stays();

    // The focus is on the button as the widget comes by itself, and the button goes.
    retry.focus({ preventScroll: true });
    status = 200;
    await pass(2);
    await until(() => title(widget) === "Version 2");
    expect(widget.shadowRoot?.activeElement).toBe(find(widget, "widget"));
    await stays();
    expect(leastHeight(widget)).toBe(NONE);
  });

  it.each([
    ["an answer that no other try would change", 500, 0],
    ["the last of its tries", 503, 4],
  ])("is gone once the card says that the load failed, after %s", async (_, answered, tries) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { widget, height, arrive } = await updating();
    status = answered;
    arrive();
    for (let made = 0; made < tries; made += 1) {
      await until(() => vi.mocked(Math.random).mock.calls.length === made + 1);
      expect(leastHeight(widget)).not.toBe(NONE);
      await pass(2 * 2 ** made);
    }
    await until(() => said(widget) === widget.strings.failed);
    expect(leastHeight(widget)).toBe(NONE);
    expect(widget.offsetHeight).toBeLessThan(height);
  });

  it("is gone with another widget-id", async () => {
    const { widget, arrive } = await updating();
    widget.setAttribute("widget-id", "2");
    expect(leastHeight(widget)).toBe(NONE);
    arrive();
    await until(() => title(widget) === "Version 2");
    expect(leastHeight(widget)).toBe(NONE);
  });

  it("is gone once the widget was deleted from a list on the page", async () => {
    const { widget } = await updating();
    const list = document.createElement(WIDGETS_TAG);
    list.setAttribute("data-widgets-url", BASE);
    document.body.append(list);
    list.dispatchEvent(
      new CustomEvent(WIDGET_DELETED_EVENT, { detail: { id: "1" }, bubbles: true, composed: true }),
    );
    expect(said(widget)).toBe(widget.strings.notFound);
    expect(leastHeight(widget)).toBe(NONE);
  });

  it("is gone once the card left the page, and stays so when it comes back", async () => {
    const { scroller, widget, arrive } = await updating();
    widget.remove();
    expect(find(widget, "widget").style.minHeight).toBe("");
    arrive();
    scroller.append(widget);
    await until(() => title(widget) === "Version 2");
    expect(leastHeight(widget)).toBe(NONE);
  });

  it("is kept where the card is only moved on the page", async () => {
    const { scroller, widget, height, arrive } = await updating();
    scroller.prepend(widget);
    expect(widget.offsetHeight).toBe(height);
    arrive();
    await until(() => title(widget) === "Version 2");
    expect(leastHeight(widget)).toBe(NONE);
  });

  it("holds the page for a second update that came while the first was loading", async () => {
    const { scroller, widget, at, arrive } = await updating();
    version = 3;
    arrive();
    await until(() => title(widget) === "Version 2");
    // The refresh that follows a load differs again, and the widget is not fetched for that one.
    await until(() => said(widget).startsWith("Could not refresh."));
    await frames();
    expect([scroller.scrollTop, leastHeight(widget)]).toEqual([at, NONE]);

    const last = holdFetch();
    const done = widget.refresh();
    await until(() => fetched === 3);
    await frames();
    expect(scroller.scrollTop).toBe(at);
    last();
    await done;
    await frames();
    expect(title(widget)).toBe("Version 3");
    expect([scroller.scrollTop, leastHeight(widget)]).toEqual([at, NONE]);
  });

  it("leaves no more room than a shorter new drawing takes", async () => {
    const { widget } = await open(100, 0);
    const height = widget.offsetHeight;
    lines = 3;
    version = 2;
    await widget.refresh();
    expect(title(widget)).toBe("Version 2");
    expect(widget.offsetHeight).toBeLessThan(height / 2);
  });

  it("is no blank room where the page is printed, and a list's print waits for the new drawing", async () => {
    const page = await open(100, 0, WIDGETS_TAG);
    const height = page.widget.offsetHeight;
    const arrive = holdFetch();
    await update(page);
    await cdp().send("Emulation.setEmulatedMedia", { media: "print" });
    expect(page.widget.offsetHeight).toBeLessThan(height / 2);
    await cdp().send("Emulation.setEmulatedMedia", { media: "" });
    expect(page.widget.offsetHeight).toBe(height);

    find(page.placed, "widgets-print").click();
    await frames();
    expect(printed).toEqual([]);
    arrive();
    await until(() => printed.length === 1);
    expect(printed[0]).toContain("Version 2");
    window.dispatchEvent(new Event("afterprint"));
    await until(() => find(page.widget, "surface").childElementCount === 1);
    expect([page.widget.offsetHeight, leastHeight(page.widget)]).toEqual([height, NONE]);
  });

  it("is right where the update comes while the drawing is lent to a print", async () => {
    const { scroller, widget } = await open(100, 0);
    scroller.scrollTop = scroller.scrollHeight;
    const [at, height] = [scroller.scrollTop, widget.offsetHeight];
    const over = widget.print();
    expect(printed).toHaveLength(1);
    version = 2;
    const arrive = holdFetch();
    const done = widget.refresh();
    await until(() => fetched === 2);
    // The print has nothing left to show, so it ends and gives the emptied drawing back.
    await over;
    await frames();
    expect([widget.offsetHeight, scroller.scrollTop]).toEqual([height, at]);
    arrive();
    await done;
    await frames();
    expect(title(widget)).toBe("Version 2");
    expect([widget.offsetHeight, scroller.scrollTop, leastHeight(widget)]).toEqual([
      height,
      at,
      NONE,
    ]);
  });
});
