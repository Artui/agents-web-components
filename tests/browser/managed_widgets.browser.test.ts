import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type AgUiWidget, type AgUiWidgets, defineWidgets, WIDGETS_TAG } from "../../src/widget.js";
import recorded from "../fixtures/widget_sharing.json";
import { inkContrast } from "../helpers/ink_contrast.js";

/**
 * Who manages a widget, on its card: where the line stands, and a page's own logo in its place. The list and
 * the widget are what a released django-ag-ui answered, in which 8 is managed.
 */

const BASE = "/agent/widgets/";
const RECORDED = recorded.answers.listManaged.body.widgets;
const FETCHED = recorded.answers.fetchManaged.body;
const LONG = `Northwind Traders International ${"Customersuccess".repeat(6)} for Europe, the Middle East and Africa`;

let rows: readonly Record<string, unknown>[];
let by: string;

const part = (element: Element, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
const card = (list: AgUiWidgets, id: string) =>
  part(list, "widgets").querySelector(`[widget-id="${id}"]`) as AgUiWidget;
const box = (element: Element) => element.getBoundingClientRect();

/** A logo that links to more, as a page writes it. */
function own(id: string): HTMLElement {
  const mark = document.createElement("span");
  mark.slot = `managed-mark-${id}`;
  mark.innerHTML =
    '<a href="#who" aria-label="Made by Northwind"><svg width="90" height="20"></svg></a>';
  return mark;
}
/** What a mark draws: the page's own elements, or the words where it gives none. */
const drawn = (mark: HTMLElement): readonly (Node | string | null)[] =>
  (mark.querySelector("slot") as HTMLSlotElement)
    .assignedNodes({ flatten: true })
    .map((node) => (node instanceof Text ? node.data : node));
const link = (mark: HTMLElement) => mark.firstElementChild as HTMLElement;

async function mount(width: number, ...marks: HTMLElement[]): Promise<AgUiWidgets> {
  const list = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  list.setAttribute("data-widgets-url", BASE);
  list.catalog = { catalogId: FETCHED.catalogId, components: {}, renderers: {} };
  list.style.width = `${width}px`;
  list.style.display = "block";
  list.append(...marks);
  document.body.append(list);
  await vi.waitFor(() => expect(part(card(list, "8"), "title").textContent).toBe(FETCHED.title));
  return list;
}

beforeEach(() => {
  defineWidgets();
  rows = RECORDED.filter(({ id }) => id === "8" || id === "3");
  by = "Northwind";
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const id = url.slice(BASE.length).split("/")[0];
    const { managed, ...widget } = FETCHED;
    const body =
      init?.method === "POST"
        ? { paths: [{ path: "/invoices", status: "ok", value: "Two" }] }
        : id === ""
          ? { widgets: rows }
          : { ...widget, id, ...(id === "8" ? { managed: { ...managed, by } } : {}) };
    return new Response(JSON.stringify(body));
  });
});

afterEach(() => {
  document.body.replaceChildren();
  document.body.removeAttribute("style");
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
});

describe("who manages a widget, on its card", () => {
  it("is under the title, nearer to it than what the widget draws is, and on no other card", async () => {
    const list = await mount(375);
    const [header, mark, surface] = ["header", "managed-mark", "surface"].map((name) =>
      part(card(list, "8"), name),
    ) as [HTMLElement, HTMLElement, HTMLElement];
    expect(drawn(mark)).toEqual(["Managed by Northwind"]);
    const above = box(mark).top - box(header).bottom;
    expect(above).toBeGreaterThanOrEqual(0);
    expect(above).toBeLessThan(box(surface).top - box(mark).bottom);
    expect(part(card(list, "3"), "managed-mark")).toBeNull();
  });

  it("wraps a very long name inside a card of a phone's width", async () => {
    by = LONG;
    const list = await mount(375);
    const at = card(list, "8");
    const mark = part(at, "managed-mark");
    await vi.waitFor(() => expect(drawn(mark)).toEqual([`Managed by ${LONG}`]));
    expect(box(mark).right).toBeLessThanOrEqual(box(at).right);
    expect(mark.scrollWidth).toBeLessThanOrEqual(mark.clientWidth);
    expect(at.scrollWidth).toBeLessThanOrEqual(at.clientWidth);
    expect(box(mark).bottom).toBeLessThanOrEqual(box(part(at, "surface")).top);
  });

  it("is not on the paper, and is back under the title after it", async () => {
    const papers: string[] = [];
    vi.stubGlobal("print", () => {
      window.dispatchEvent(new Event("beforeprint"));
      papers.push(document.querySelector("ag-ui-print")?.shadowRoot?.textContent ?? "");
      window.dispatchEvent(new Event("afterprint"));
    });
    const list = await mount(375);
    const mark = part(card(list, "8"), "managed-mark");
    part(card(list, "8"), "print").click();
    await vi.waitFor(() => expect(papers).toHaveLength(1));
    await vi.waitFor(() => expect(document.querySelector("ag-ui-print")).toBeNull());
    expect(papers[0]).toContain(FETCHED.title);
    expect(papers[0]).not.toContain("Northwind");
    expect(mark.checkVisibility()).toBe(true);
  });

  it.each(["light", "dark"])("is readable in %s", async (theme) => {
    document.documentElement.style.colorScheme = theme;
    document.body.style.background = "Canvas";
    const list = await mount(375);
    expect(inkContrast(part(card(list, "8"), "managed-mark"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("a page's own logo for who manages a widget of <ag-ui-widgets>", () => {
  it("stands in place of the words, on the card of its widget alone", async () => {
    const [eight, three] = [own("8"), own("3")];
    const list = await mount(375, eight, three);
    await vi.waitFor(() => expect(eight.checkVisibility()).toBe(true));
    const at = card(list, "8");
    expect(drawn(part(at, "managed-mark"))).toEqual([eight]);
    expect(box(eight).left).toBe(box(part(at, "title")).left);
    expect(box(eight).top).toBeGreaterThanOrEqual(box(part(at, "header")).bottom);
    expect(three.checkVisibility()).toBe(false);
    eight.remove();
    await vi.waitFor(() =>
      expect(drawn(part(at, "managed-mark"))).toEqual(["Managed by Northwind"]),
    );
  });

  it("keeps the focus in it while the list is read again", async () => {
    const mark = own("8");
    const list = await mount(375, mark);
    await vi.waitFor(() => expect(mark.checkVisibility()).toBe(true));
    link(mark).focus();
    for (const next of [[...rows].reverse(), rows]) {
      rows = next;
      await list.reload();
      await new Promise(requestAnimationFrame);
      expect(document.activeElement).toBe(link(mark));
      expect(mark.checkVisibility()).toBe(true);
    }
  });

  it("hands the focus to the next card when its own goes", async () => {
    const mark = own("8");
    const list = await mount(375, mark);
    await vi.waitFor(() => expect(mark.checkVisibility()).toBe(true));
    link(mark).focus();
    expect(document.activeElement).toBe(link(mark));
    rows = rows.filter(({ id }) => id !== "8");
    await list.reload();
    const active = list.shadowRoot?.activeElement;
    expect(active?.getAttribute("widget-id")).toBe("3");
    expect(active?.shadowRoot?.activeElement?.getAttribute("part")).toBe("widget");
  });
});
