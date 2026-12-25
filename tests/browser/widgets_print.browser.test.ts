import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import {
  type AgUiWidget,
  type AgUiWidgets,
  chartComponent,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";

/**
 * Printing a list of widgets as one report: which of them are on the paper and what
 * stands for one that is not there, and that every card is back and works after it.
 * What a PDF then holds is `tests/print_widget_pdf.test.ts`.
 */

type Body = Record<string, unknown>;

const BASE = "/agent/widgets/";
const CATALOG_ID = "https://print.test/catalog";
const PAPER = "ag-ui-print";
const NOT_READY = "This widget was not ready when this was printed.";

const text = (id: string, value: unknown) => ({ id, component: "Text", text: value });
const COMPONENTS: Body[] = [
  text("count", { "@path": "/count" }),
  { id: "field", component: "TextField", label: "Remark", value: { "@path": "/remark" } },
];
const PHOTO = {
  id: "photo",
  component: "Image",
  url: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
};

let ids: string[];
let routes: Record<string, () => unknown>;
let dialogs: number;

function detail(id: string, change: Body = {}, components = COMPONENTS, count: unknown = 1): Body {
  const root = { id: "root", component: "Column", children: components.map((each) => each["id"]) };
  const createSurface = {
    surfaceId: "s",
    catalogId: CATALOG_ID,
    components: [root, ...components],
    dataModel: { count, remark: "" },
  };
  return {
    ...row(id),
    catalogId: CATALOG_ID,
    operations: [{ version: "1.0", createSurface }],
    paths: [{ path: "/count", binding: "bound" }],
    actions: [],
    minRefreshSeconds: 0,
    ...change,
  };
}
const row = (id: string): Body => ({
  id,
  title: `Report ${id}`,
  scope: "personal",
  mode: "live",
  pinned: true,
});
const read = (count: number) => ({ paths: [{ path: "/count", status: "ok", value: count }] });
const refused = (status: number) => new Response("{}", { status });

/** An answer that comes when its function is called. */
function later(answer: () => unknown): { route: () => unknown; come: () => void } {
  let come = (): void => {};
  const wait = new Promise<void>((resolve) => (come = resolve));
  return { route: () => wait.then(answer), come: () => come() };
}

function part(element: Element, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}
const button = (list: AgUiWidgets) => part(list, "widgets-print");
const cards = (list: AgUiWidgets) =>
  [...(list.shadowRoot?.querySelectorAll(WIDGET_TAG) ?? [])] as AgUiWidget[];
const card = (list: AgUiWidgets, id: string) =>
  cards(list).find((each) => each.getAttribute("widget-id") === id) as AgUiWidget;
const drawn = (element: ParentNode | null | undefined, id: string) =>
  element?.querySelector(`[data-a2ui-id="${id}"]`) as HTMLElement;
const field = (element: AgUiWidget) =>
  drawn(part(element, "surface"), "field").querySelector("input") as HTMLInputElement;

const papers = () => [...document.querySelectorAll<HTMLElement>(PAPER)];
/** What is on each paper that has something on it: its title, its other lines, and what is drawn. */
const onPaper = () =>
  papers().flatMap((paper) => {
    const [title, ...rest] = [...(paper.shadowRoot?.children ?? [])];
    return title === undefined
      ? []
      : [[title.textContent, ...rest.filter((each) => !each.matches("time")).map(said)]];
  });
const said = (line: Element) =>
  line.matches(".surface") ? `drawn ${drawn(line, "count")?.textContent}` : line.textContent;
const HEADING = ["Widgets"];

const say = (type: string) => window.dispatchEvent(new Event(type));
const settled = () => new Promise((resolve) => setTimeout(resolve));
/** Whether every card has its surface, and nothing of a print is left on the page. */
const isBack = (list: AgUiWidgets) =>
  cards(list).every((each) => part(each, "surface") !== null) &&
  papers().length === 0 &&
  document.adoptedStyleSheets.length === 0 &&
  document.title === "The page";

function place(attributes: Record<string, string> = {}): AgUiWidgets {
  const list = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  for (const [name, value] of Object.entries({ "data-widgets-url": BASE, ...attributes })) {
    list.setAttribute(name, value);
  }
  list.catalog = { ...chartComponent(), catalogId: CATALOG_ID };
  document.body.append(list);
  return list;
}

/** Place a list and wait until each of its cards shows what it is to show. */
async function mount(attributes: Record<string, string> = {}): Promise<AgUiWidgets> {
  const list = place(attributes);
  await vi.waitFor(() => {
    expect(cards(list)).toHaveLength(ids.length);
    for (const each of cards(list)) {
      const count = drawn(part(each, "surface"), "count")?.textContent;
      expect(count === "8" || !part(each, "retry").hidden).toBe(true);
    }
  });
  await settled();
  return list;
}

beforeEach(() => {
  defineWidgets();
  dialogs = 0;
  ids = ["1", "2", "3"];
  routes = {};
  vi.stubGlobal("print", () => {
    dialogs += 1;
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url.slice(BASE.length)}`;
    const [, id = "", rest = ""] = /^(\d*)\/?(.*)$/.exec(url.slice(BASE.length)) ?? [];
    const usual = () => {
      if (init.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return id === "" ? { widgets: ids.map(row) } : rest === "" ? detail(id) : read(8);
    };
    const answer = await (routes[route] ?? usual)();
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer));
  });
  document.title = "The page";
});

afterEach(async () => {
  vi.useRealTimers();
  document.body.replaceChildren();
  say("afterprint");
  await settled();
  document.documentElement.removeAttribute("style");
  await cdp().send("Emulation.setEmulatedMedia", { media: "" });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("printing a list of widgets", () => {
  it("puts every card on paper in the task of the press, and gives each back whole and working", async () => {
    const list = await mount();
    await userEvent.fill(field(card(list, "2")), "Typed by hand");
    const height = list.offsetHeight;
    button(list).click();
    expect(dialogs).toBe(1);
    expect(onPaper()).toEqual([
      HEADING,
      ["Report 1", "drawn 8"],
      ["Report 2", "drawn 8"],
      ["Report 3", "drawn 8"],
    ]);
    const today = new Date().toLocaleDateString("sv-SE");
    expect(document.title).toBe(`Widgets ${today}`);
    expect(papers()[0]?.shadowRoot?.querySelector("time")?.textContent).toMatch(/^Printed .+/);
    expect(list.offsetHeight).toBe(height);

    say("afterprint");
    await settled();
    expect(isBack(list)).toBe(true);
    expect(field(card(list, "2")).value).toBe("Typed by hand");
    expect(document.querySelector(".written")).toBeNull();
    routes["POST 3/refresh/"] = () => read(9);
    await userEvent.click(part(card(list, "3"), "refresh"));
    await vi.waitFor(() =>
      expect(drawn(part(card(list, "3"), "surface"), "count").textContent).toBe("9"),
    );
    button(list).click();
    expect(dialogs).toBe(2);
    expect(onPaper()[3]).toEqual(["Report 3", "drawn 9"]);
  });

  it("writes every time and the page's date in the language of the list", async () => {
    const list = await mount({ lang: "de", "data-print-page-header": "date" });
    button(list).click();
    const german = (options: Intl.DateTimeFormatOptions, at: Date) =>
      new Intl.DateTimeFormat("de", options).format(at);
    // The heading's, and those of the cards, which stand in the list's shadow root.
    const times = papers().map((paper) => paper.shadowRoot?.querySelector("time"));
    expect(times).toHaveLength(4);
    for (const time of times) {
      const at = new Date(time?.dateTime ?? "");
      expect(time?.textContent).toContain(german({ dateStyle: "medium", timeStyle: "short" }, at));
    }
    const page = document.adoptedStyleSheets.flatMap((sheet) =>
      [...sheet.cssRules].map((rule) => rule.cssText),
    );
    expect(page.join()).toContain(`"${german({ dateStyle: "medium" }, new Date())}"`);
  });

  it("gives the cards back where the browser refuses, and lays them out as they are for a late dialog", async () => {
    const list = await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    button(list).click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(cards(list).every((each) => part(each, "surface") !== null)).toBe(true);
    card(list, "2").remove();
    say("beforeprint");
    expect(onPaper()).toEqual([HEADING, ["Report 1", "drawn 8"], ["Report 3", "drawn 8"]]);
    say("afterprint");
    expect(isBack(list)).toBe(true);
  });

  it("goes on without a card that is deleted meanwhile, and gives the others back", async () => {
    const list = await mount();
    const gone = card(list, "2");
    button(list).click();
    part(gone, "delete").click();
    part(gone, "delete-agree").click();
    await vi.waitFor(() => expect(cards(list)).toHaveLength(2));
    await settled();
    expect(onPaper()).toEqual([HEADING, ["Report 1", "drawn 8"], ["Report 3", "drawn 8"]]);
    expect(part(gone, "surface")).not.toBeNull();
    expect(document.title).toMatch(/^Widgets /);
    say("afterprint");
    await settled();
    expect(isBack(list)).toBe(true);
    expect(field(card(list, "3"))).not.toBeNull();
  });

  it("draws what a refresh brings meanwhile, and names a card whose viewer lost access", async () => {
    const list = await mount();
    button(list).click();
    routes["POST 1/refresh/"] = () => read(11);
    routes["POST 3/refresh/"] = () => refused(403);
    await Promise.all([card(list, "1").refresh(), card(list, "3").refresh()]);
    await settled();
    expect(onPaper()).toEqual([
      HEADING,
      ["Report 1", "drawn 11"],
      ["Report 2", "drawn 8"],
      ["Report 3", "You may not see this widget."],
    ]);
    say("afterprint");
    await settled();
    expect(isBack(list)).toBe(true);
    expect(drawn(part(card(list, "1"), "surface"), "count").textContent).toBe("11");
    expect(part(card(list, "3"), "surface").childElementCount).toBe(0);
  });

  it.each([
    ["leaves the page", (list: AgUiWidgets) => list.remove()],
    ["shows another", (list: AgUiWidgets) => list.setAttribute("data-widgets-url", "/other/")],
  ])("is over once the list %s", async (_, change) => {
    let tries = 0;
    routes["GET 3/"] = () => {
      tries += 1;
      return refused(503);
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const list = place();
    await vi.waitFor(() => expect(part(card(list, "3"), "retry").hidden).toBe(false));
    button(list).click();
    say("beforeprint");
    // The card that failed is tried again by itself meanwhile.
    await vi.advanceTimersByTimeAsync(3000);
    expect(tries).toBe(2);
    expect(onPaper()[3]).toEqual(["Report 3", "Could not load the widget."]);
    change(list);
    await vi.advanceTimersByTimeAsync(0);
    expect(isBack(list)).toBe(true);
  });

  it("prints one card alone from its own button, and nothing beside a print under way", async () => {
    const list = await mount();
    part(card(list, "2"), "print").click();
    button(list).click();
    expect(dialogs).toBe(1);
    expect(onPaper()).toEqual([["Report 2", "drawn 8"]]);
    say("afterprint");
    await settled();
    button(list).click();
    await card(list, "2").print();
    expect(dialogs).toBe(2);
    expect(onPaper()).toHaveLength(4);
  });
});

describe("a widget that is not there when the list is printed", () => {
  it("is named with why, when it could not be loaded, one that is tried again too", async () => {
    routes["GET 1/"] = () => refused(404);
    routes["GET 3/"] = () => refused(503);
    const list = await mount();
    button(list).click();
    expect(dialogs).toBe(1);
    expect(onPaper()).toEqual([
      HEADING,
      ["Report 1", "This widget could not be found."],
      ["Report 2", "drawn 8"],
      ["Report 3", "Could not load the widget."],
    ]);
  });

  it("is waited for, with its first read and its images, and printed", async () => {
    const [one, first] = [later(() => detail("1")), later(() => read(8))];
    routes["GET 1/"] = one.route;
    routes["POST 2/refresh/"] = first.route;
    routes["GET 2/"] = () => detail("2", {}, COMPONENTS, null);
    const list = place();
    await vi.waitFor(() => expect(cards(list)).toHaveLength(3));
    // In the task its cards came in, before any of them has asked for its widget.
    button(list).click();
    await vi.waitFor(() => expect(field(card(list, "2"))).not.toBeNull());
    await vi.waitFor(() => expect(field(card(list, "3"))).not.toBeNull());
    await settled();
    expect(dialogs).toBe(0);
    first.come();
    await settled();
    expect(dialogs).toBe(0);
    one.come();
    await vi.waitFor(() => expect(dialogs).toBe(1));
    expect(onPaper()).toEqual([
      HEADING,
      ["Report 1", "drawn 8"],
      ["Report 2", "drawn 8"],
      ["Report 3", "drawn 8"],
    ]);
  });

  it("is waited for three seconds with the images, and then named as not ready", async () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
    vi.spyOn(HTMLImageElement.prototype, "decode").mockReturnValue(new Promise(() => {}));
    const slow = later(() => detail("1", {}, [...COMPONENTS, PHOTO]));
    routes["GET 1/"] = slow.route;
    routes["GET 2/"] = () => new Promise(() => {});
    routes["GET 3/"] = () => detail("3", {}, COMPONENTS, null);
    routes["POST 3/refresh/"] = () => new Promise(() => {});
    const list = place();
    await vi.waitFor(() => expect(field(card(list, "3"))).not.toBeNull());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    button(list).click();
    await vi.advanceTimersByTimeAsync(2000);
    slow.come();
    // Its image takes what is left of the three seconds, and no more.
    await vi.advanceTimersByTimeAsync(999);
    expect(dialogs).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(dialogs).toBe(1);
    expect(onPaper()).toEqual([
      HEADING,
      ["Report 1", "drawn 8"],
      ["Report 2", NOT_READY],
      ["Report 3", NOT_READY, "drawn "],
    ]);
  });

  it("is left out when it is deleted while others are waited for", async () => {
    const slow = later(() => detail("3"));
    routes["GET 3/"] = slow.route;
    const list = place();
    await vi.waitFor(() => expect(field(card(list, "1"))).not.toBeNull());
    button(list).click();
    ids = ["2", "3"];
    await list.reload();
    slow.come();
    await vi.waitFor(() => expect(dialogs).toBe(1));
    expect(onPaper()).toEqual([HEADING, ["Report 2", "drawn 8"], ["Report 3", "drawn 8"]]);
    say("afterprint");
    await settled();
    expect(isBack(list)).toBe(true);
  });

  it("holds nothing back with its images once it is deleted", async () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
    vi.spyOn(HTMLImageElement.prototype, "decode").mockReturnValue(new Promise(() => {}));
    routes["GET 1/"] = () => detail("1", {}, [...COMPONENTS, PHOTO]);
    const list = await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    button(list).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(dialogs).toBe(0);
    ids = ["2", "3"];
    await list.reload();
    await vi.advanceTimersByTimeAsync(0);
    expect(dialogs).toBe(1);
    expect(onPaper()).toHaveLength(3);
  });

  it("says that data is missing where the first of it was never read, unless a line says so already", async () => {
    const empty = (id: string) => () => detail(id, {}, COMPONENTS, null);
    // The first is told to wait, the second may not be read, the third fails, the fourth has no such data.
    ids = ["1", "2", "3", "4", "5"];
    routes["GET 1/"] = empty("1");
    routes["POST 1/refresh/"] = () =>
      new Response("{}", { status: 429, headers: { "Retry-After": "60" } });
    routes["GET 2/"] = empty("2");
    routes["POST 2/refresh/"] = () => ({ paths: [{ path: "/count", status: "refused" }] });
    routes["GET 3/"] = empty("3");
    routes["POST 3/refresh/"] = () => refused(500);
    routes["GET 4/"] = empty("4");
    routes["POST 4/refresh/"] = () => ({ paths: [{ path: "/count", status: "failed" }] });
    // Read, and it is nothing: there is no more to come.
    routes["GET 5/"] = empty("5");
    routes["POST 5/refresh/"] = () => ({ paths: [{ path: "/count", status: "ok", value: null }] });
    const list = place();
    await vi.waitFor(() => {
      expect(cards(list)).toHaveLength(5);
      expect(part(card(list, "4"), "unread").hidden).toBe(false);
      expect(field(card(list, "5"))).not.toBeNull();
      expect(part(card(list, "1"), "status").textContent).toContain("60 seconds");
      expect(part(card(list, "2"), "withheld").hidden).toBe(false);
      expect(part(card(list, "3"), "status").textContent).toContain("Could not refresh");
    });
    button(list).click();
    expect(dialogs).toBe(1);
    expect(onPaper()).toEqual([
      HEADING,
      ["Report 1", "Some of this data could not be read.", "drawn "],
      ["Report 2", "Some of this data is not shown: you may not read it.", "drawn "],
      ["Report 3", "Could not refresh. This is the data read before.", "drawn "],
      ["Report 4", "Some of this data could not be read.", "drawn "],
      ["Report 5", "drawn "],
    ]);
  });

  it("is waited for while its first data is asked for again, but not for newer data", async () => {
    routes["GET 1/"] = () => detail("1", {}, COMPONENTS, null);
    routes["POST 1/refresh/"] = () => refused(500);
    const list = place();
    await vi.waitFor(() =>
      expect(part(card(list, "1"), "status").textContent).toContain("Could not refresh"),
    );
    const again = later(() => read(8));
    routes["POST 1/refresh/"] = again.route;
    part(card(list, "1"), "refresh").click();
    button(list).click();
    await settled();
    expect(dialogs).toBe(0);
    again.come();
    await vi.waitFor(() => expect(dialogs).toBe(1));
    expect(onPaper()[1]).toEqual(["Report 1", "drawn 8"]);
    say("afterprint");
    await settled();

    routes["POST 1/refresh/"] = () => new Promise(() => {});
    part(card(list, "1"), "refresh").click();
    button(list).click();
    expect(dialogs).toBe(2);
  });
});

describe("the text beside the widgets in Print all", () => {
  const TEXT = "data-print-all-text";
  /** The class of each thing on each paper that has something on it. */
  const kinds = () =>
    papers().flatMap(({ shadowRoot }) => {
      const each = [...(shadowRoot?.children ?? [])].map(({ classList }) => classList[0]);
      return each.length === 0 ? [] : [each.join(" ")];
    });

  /** The space above each thing on paper that begins a widget or the report, from the one before it. */
  const gaps = () => {
    const laid = papers().filter((paper) => paper.shadowRoot?.childElementCount);
    let foot = 0;
    return laid.map(({ shadowRoot }) => {
      const all = [...(shadowRoot?.children ?? [])].map((each) => each.getBoundingClientRect());
      const above = Math.round((all[0] as DOMRect).top - foot);
      foot = (all.at(-1) as DOMRect).bottom;
      return above;
    });
  };

  /** A card with old data and one path kept as saved, one that is gone, one whose data is withheld, a snapshot. */
  async function mixed(attributes: Record<string, string>): Promise<AgUiWidgets> {
    ids = ["1", "2", "3", "4"];
    const paths = [
      { path: "/count", binding: "bound" },
      { path: "/remark", binding: "frozen" },
    ];
    routes["GET 1/"] = () => refused(404);
    routes["GET 2/"] = () => detail("2", { paths }, COMPONENTS, 8);
    routes["GET 3/"] = () => detail("3", {}, COMPONENTS, 8);
    routes["POST 3/refresh/"] = () => ({ paths: [{ path: "/count", status: "refused" }] });
    routes["GET 4/"] = () =>
      detail("4", { mode: "snapshot", savedAt: "2026-11-30T16:30:00Z", savedBy: "Ana", paths: [] });
    const list = place(attributes);
    await vi.waitFor(() => {
      expect(cards(list)).toHaveLength(4);
      expect(part(card(list, "1"), "retry").hidden).toBe(false);
      expect(part(card(list, "3"), "withheld").hidden).toBe(false);
      expect(field(card(list, "4"))).not.toBeNull();
    });
    routes["POST 2/refresh/"] = () => refused(500);
    await card(list, "2").refresh();
    await settled();
    return list;
  }

  const ALL = [
    "report saved",
    "title failed",
    "title saved failed frozen surface",
    "title saved withheld surface",
    "title saved surface",
  ];

  it.each([
    ["false", ["surface", "surface", "surface"]],
    ["heading", ["report saved", "surface", "surface", "surface"]],
    ["false title", ["title surface", "title surface", "title surface"]],
    ["time", ["saved frozen surface", "saved surface", "saved surface"]],
    ["notes", ["title failed", "failed surface", "withheld surface", "surface"]],
    ["time  title", ["title saved frozen surface", "title saved surface", "title saved surface"]],
    [
      "heading more notes",
      ["report saved", "title failed", "failed surface", "withheld surface", "surface"],
    ],
    ["notes time title heading", ALL],
  ])("is what %j keeps, and the cards are back after it", async (value, wanted) => {
    const list = await mixed({ [TEXT]: value });
    button(list).click();
    expect(dialogs).toBe(1);
    expect(kinds()).toEqual(wanted);
    expect(document.title).toMatch(/^Widgets \d{4}-\d\d-\d\d$/);
    say("afterprint");
    await settled();
    expect(isBack(list)).toBe(true);
  });

  it.each([null, "", "true", "titles"])("is all there for %j", async (value) => {
    const list = await mixed(value === null ? {} : { [TEXT]: value });
    button(list).click();
    expect(kinds()).toEqual(ALL);
  });

  it("is no part of a card's own Print, which keeps its title, time and notes", async () => {
    const list = await mixed({ [TEXT]: "false" });
    part(card(list, "2"), "print").click();
    expect(kinds()).toEqual(["title saved failed frozen surface"]);
  });

  it("leaves no space for what it leaves out, and what is between the widgets as it was", async () => {
    const list = await mixed({ [TEXT]: "false" });
    await cdp().send("Emulation.setEmulatedMedia", { media: "print" });
    button(list).click();
    expect(gaps()).toEqual([0, 32, 32]);
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(
      Math.max(innerHeight, Math.ceil(papers().at(-1)?.getBoundingClientRect().bottom ?? 0)),
    );
    say("afterprint");
    await settled();
    list.removeAttribute(TEXT);
    button(list).click();
    expect(gaps()).toEqual([0, 32, 32, 32, 32]);
  });

  it("opens no dialog where no card has a widget by then and the notes are not kept", async () => {
    const late = later(() => refused(404));
    for (const id of ids) {
      routes[`GET ${id}/`] = late.route;
    }
    const list = place({ [TEXT]: "heading title time", "data-print-page-header": "false" });
    await vi.waitFor(() => expect(cards(list)).toHaveLength(3));
    button(list).click();
    late.come();
    await vi.waitFor(() => expect(part(card(list, "3"), "retry").hidden).toBe(false));
    await vi.waitFor(() => expect(papers()).toEqual([]));
    expect(dialogs).toBe(0);
    expect(isBack(list)).toBe(true);
  });

  it("is over once the last widget on paper is lost, and leaves out one that is lost before", async () => {
    ids = ["1", "2"];
    const list = await mount({ [TEXT]: "heading" });
    button(list).click();
    routes["POST 1/refresh/"] = () => refused(403);
    await card(list, "1").refresh();
    await settled();
    expect(kinds()).toEqual(["report saved", "surface"]);
    routes["POST 2/refresh/"] = () => refused(403);
    await card(list, "2").refresh();
    await settled();
    expect(isBack(list)).toBe(true);
  });

  it("leaves no space before what follows a widget that is lost while on paper", async () => {
    ids = ["1", "2"];
    const list = await mount({ [TEXT]: "false" });
    await cdp().send("Emulation.setEmulatedMedia", { media: "print" });
    button(list).click();
    routes["POST 1/refresh/"] = () => refused(403);
    await card(list, "1").refresh();
    await settled();
    expect(gaps()).toEqual([0]);
  });

  it("says nothing of data that is late where the notes are not kept", async () => {
    ids = ["1"];
    routes["GET 1/"] = () => detail("1", {}, COMPONENTS, null);
    routes["POST 1/refresh/"] = () => new Promise(() => {});
    const list = place({ [TEXT]: "title" });
    await vi.waitFor(() => expect(field(card(list, "1"))).not.toBeNull());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    button(list).click();
    await vi.advanceTimersByTimeAsync(3000);
    expect(dialogs).toBe(1);
    expect(onPaper()).toEqual([["Report 1", "drawn "]]);
  });
});

describe("data-print-page-header on a list", () => {
  const HEADER = "data-print-page-header";
  /** The rules for the page's margins there are now, as the browser reads them. */
  const pageRules = () => {
    const found: string[] = [];
    const look = (rules: CSSRuleList): void => {
      for (const rule of rules) {
        if (rule instanceof CSSPageRule) {
          found.push(rule.cssText);
        } else if (rule instanceof CSSGroupingRule) {
          look(rule.cssRules);
        }
      }
    };
    for (const sheet of document.adoptedStyleSheets) {
      look(sheet.cssRules);
    }
    return found;
  };

  it("is handed to its cards, those there and those to come, and taken back", async () => {
    const list = await mount({ [HEADER]: "date" });
    const held = () => cards(list).map((each) => each.getAttribute(HEADER));
    expect(held()).toEqual(["date", "date", "date"]);
    list.setAttribute(HEADER, "false");
    expect(held()).toEqual(["false", "false", "false"]);
    list.removeAttribute(HEADER);
    expect(held()).toEqual([null, null, null]);
  });

  it("holds for as long as a print does, of a card and of all of them, and only then", async () => {
    const list = await mount({ [HEADER]: "false" });
    for (const press of [button(list), part(card(list, "2"), "print")]) {
      press.click();
      expect(pageRules()).toEqual(["@page { margin: 0px !important; }"]);
      say("afterprint");
      await settled();
      expect(pageRules()).toEqual([]);
      expect(isBack(list)).toBe(true);
    }
  });

  it("is off the page while a refused dialog may still come, and after a key that ends the wait", async () => {
    const list = await mount({ [HEADER]: "page-number" });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    button(list).click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(pageRules()).toEqual([]);
    say("beforeprint");
    expect(pageRules()).toHaveLength(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(pageRules()).toEqual([]);
    expect(isBack(list)).toBe(true);
  });

  it("adds nothing where it says neither false nor a name, whatever the text is", async () => {
    const list = await mount({ [HEADER]: "none url" });
    button(list).click();
    expect(document.adoptedStyleSheets).toHaveLength(1);
    expect(pageRules()).toEqual([]);
  });

  it("does all of it only where the browser repeats the space on each page", async () => {
    const list = await mount({ [HEADER]: "date" });
    button(list).click();
    const [ever, added, ...more] = [...(document.adoptedStyleSheets[0]?.cssRules ?? [])];
    expect(more).toEqual([]);
    expect(ever?.cssText).not.toMatch(/@page|decoration-break: clone/);
    const [guard, ...beside] = (added as CSSLayerBlockRule).cssRules;
    expect(beside).toEqual([]);
    expect((guard as CSSSupportsRule).conditionText).toBe("(box-decoration-break: clone)");
  });

  it("writes the day as a string that no locale's words can end", async () => {
    const day = 'le "24" \\ d\u00e9c.\n} } body { display: none';
    const list = await mount({ [HEADER]: "date" });
    vi.stubGlobal("Intl", {
      DateTimeFormat: class {
        readonly format = () => day;
      },
    });
    button(list).click();
    const [rule, ...more] = pageRules();
    expect(more).toEqual([]);
    const content = /@bottom-left \{ content: ("(?:[^"\\]|\\.)*");/.exec(rule ?? "")?.[1] ?? "";
    const probe = document.createElement("div");
    probe.style.setProperty("content", content);
    expect(probe.style.content).toBe(content);
    expect(
      content.replace(/\\([0-9a-f]+) |\\(.)/g, (_, hex, same) =>
        hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : same,
      ),
    ).toBe(`"${day}"`);
  });
});

describe("the Print all button", () => {
  it("is there as soon as the cards are, before any of them is loaded", async () => {
    for (const id of ids) {
      routes[`GET ${id}/`] = () => new Promise(() => {});
    }
    const list = place();
    await vi.waitFor(() => expect(cards(list)).toHaveLength(3));
    expect(button(list).offsetWidth).toBeGreaterThan(0);
  });

  it("is there while a card has a widget, or one on its way, and the focus goes on when it goes", async () => {
    routes["GET 1/"] = () => refused(404);
    routes["GET 2/"] = () => refused(404);
    const list = place();
    expect(button(list).offsetWidth).toBe(0);
    await vi.waitFor(() => expect(cards(list)).toHaveLength(3));
    expect(button(list).offsetWidth).toBeGreaterThan(0);
    await vi.waitFor(() => expect(field(card(list, "3"))).not.toBeNull());
    expect(button(list).offsetWidth).toBeGreaterThan(0);
    button(list).focus();
    await list.reload();
    expect(list.shadowRoot?.activeElement).toBe(button(list));
    routes["POST 3/refresh/"] = () => refused(403);
    await card(list, "3").refresh();
    expect(button(list).offsetWidth).toBe(0);
    expect(list.shadowRoot?.activeElement).toBe(part(list, "widgets-messages"));
  });

  it("is taken off by an attribute of its own, and a card's Print by the card's", async () => {
    const list = await mount({ "data-print-all-button": "false" });
    const shown = () => [button(list), part(card(list, "1"), "print")].map((each) => !each.hidden);
    expect(shown()).toEqual([false, true]);
    list.removeAttribute("data-print-all-button");
    list.setAttribute("data-print-button", "false");
    expect(shown()).toEqual([true, false]);
  });

  it("is not there where the browser cannot print", async () => {
    vi.stubGlobal("print", undefined);
    const list = await mount();
    expect(button(list).offsetWidth).toBe(0);
  });

  it("says its text and the report's in the host's words, for the pinned ones too", async () => {
    const list = await mount({ pinned: "" });
    expect(button(list).textContent).toBe("Print all");
    button(list).click();
    expect(onPaper()[0]).toEqual(["Pinned widgets"]);
    say("afterprint");
    await settled();
    list.strings = { printAll: "Imprimir tudo", reportPinned: "Afixados" };
    expect(button(list).textContent).toBe("Imprimir tudo");
    button(list).click();
    expect(onPaper()[0]).toEqual(["Afixados"]);
    expect(document.title).toMatch(/^Afixados \d/);
  });

  it.each(["light", "dark"])("stands above the cards in a list 320px wide (%s)", async (theme) => {
    document.documentElement.style.colorScheme = theme;
    await page.viewport(360, 800);
    const list = await mount();
    list.style.width = "320px";
    const [own, whole, first] = [button(list), list, cards(list)[0] as AgUiWidget].map((each) =>
      each.getBoundingClientRect(),
    ) as [DOMRect, DOMRect, DOMRect];
    expect(own.right).toBeCloseTo(whole.right, 0);
    expect(own.left).toBeGreaterThan(whole.left);
    expect(own.height).toBeLessThan(40);
    expect(own.bottom).toBeLessThan(first.top);
    await page.viewport(1280, 800);
  });
});
