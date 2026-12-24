import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
  type WidgetExport,
} from "../../src/widget.js";
import {
  CUSTOMERS,
  CUSTOMERS_TABLE,
  EXPORT_CATALOG,
  EXPORT_URL,
  exportRefresh,
  exportWidget,
  MONTHS,
  MONTHS_CHART,
} from "../helpers/export_widget.js";

/**
 * The Export button and its question in a real engine: what is laid out on a narrow
 * card, where the focus goes, and that nothing the page can hear carries the data.
 */
const DATA = { months: MONTHS, customers: CUSTOMERS, budget: 900 };
const LONG = "Supercalifragilisticexpialidociousextraordinarilyunbreakable";

let title: string;
let refresh: unknown;
let exported: WidgetExport[];
const keep = {
  id: "keep",
  label: "Keep",
  handler: (each: WidgetExport) => void exported.push(each),
};

const part = (element: HTMLElement, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
const formats = (card: HTMLElement) => [
  ...part(card, "export-formats").querySelectorAll<HTMLButtonElement>("button"),
];
const press = (card: HTMLElement, label: string) =>
  formats(card)
    .find((each) => each.textContent === label)
    ?.click();
const held = (card: HTMLElement) => card.shadowRoot?.activeElement;

async function mount<T extends AgUiWidget | AgUiWidgets>(tag: string, width = 320): Promise<T> {
  const element = document.createElement(tag) as T;
  element.setAttribute("data-widgets-url", EXPORT_URL);
  element.setAttribute("widget-id", "1");
  element.setAttribute("chat-about", "");
  element.style.width = `${width}px`;
  element.catalog = EXPORT_CATALOG;
  element.exporters = [keep];
  document.body.append(element);
  await vi.waitFor(() => {
    const card = tag === WIDGET_TAG ? element : cardOf(element);
    expect(part(card, "export").checkVisibility()).toBe(true);
  });
  return element;
}

const cardOf = (list: HTMLElement) => part(list, "widgets").firstElementChild as AgUiWidget;

beforeEach(() => {
  defineWidgets();
  title = "Open invoices";
  refresh = exportRefresh(DATA);
  exported = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const detail = exportWidget(
      [{ ...MONTHS_CHART, title: `${title} per month` }, CUSTOMERS_TABLE],
      DATA,
      { title },
    );
    if (url === EXPORT_URL) {
      const row = { ...detail, savedAt: "2026-12-01T09:00:00Z", savedBy: null };
      return new Response(JSON.stringify({ widgets: [row] }));
    }
    return new Response(JSON.stringify(url.endsWith("refresh/") ? refresh : detail));
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the question of an export", () => {
  it.each(["light", "dark"])("fits a card of 320px, with long names, in %s", async (scheme) => {
    document.documentElement.style.colorScheme = scheme;
    title = LONG;
    refresh = exportRefresh(DATA, { budget: "refused" });
    const card = await mount<AgUiWidget>(WIDGET_TAG);
    await vi.waitFor(() => expect(part(card, "withheld").hidden).toBe(false));
    card.exporters = [keep, { ...keep, id: "long", label: LONG }];
    part(card, "export").click();
    const question = part(card, "export-question");
    const box = question.getBoundingClientRect();
    expect(box.right).toBeLessThanOrEqual(card.getBoundingClientRect().right);
    const inside = [...question.querySelectorAll("p, label, select, button")];
    expect(inside.filter((each) => !each.checkVisibility())).toEqual([]);
    expect(formats(card)).toHaveLength(4);
    for (const each of inside) {
      const its = each.getBoundingClientRect();
      expect(its.left, each.className).toBeGreaterThanOrEqual(box.left);
      expect(its.right, each.className).toBeLessThanOrEqual(box.right);
    }
    const select = getComputedStyle(part(card, "export-item"));
    expect(select.color).toBe(getComputedStyle(card).color);
    expect(select.backgroundColor).not.toBe(select.color);
    document.documentElement.style.colorScheme = "";
  });

  it("stands under the row its button is in, and so does what came of it", async () => {
    const card = await mount<AgUiWidget>(WIDGET_TAG);
    const next = (row: string) => {
      const shown = [...part(card, "widget").children].filter(
        (each) => each.checkVisibility() && each.textContent !== "",
      );
      return shown[shown.indexOf(part(card, row)) + 1]?.getAttribute("part");
    };
    part(card, "export").click();
    expect(next("footer")).toBe("export-question");
    const [csv] = formats(card);
    csv?.focus();
    card.setAttribute("data-header-buttons", "pin export");
    expect(next("header")).toBe("export-question");
    expect(held(card)).toBe(csv);
    press(card, "Keep");
    await vi.waitFor(() => expect(next("header")).toBe("export-status"));
    card.removeAttribute("data-header-buttons");
    expect(next("footer")).toBe("export-status");
    const row = [...part(card, "footer").children].map((each) => each.getAttribute("part"));
    expect(row).toEqual(["refresh", "print", "export", "chat-about"]);
  });

  it("takes the focus, gives it back, and leaves an Escape to nobody else", async () => {
    const card = await mount<AgUiWidget>(WIDGET_TAG);
    const button = part(card, "export");
    const question = part(card, "export-question");
    const keys = vi.fn();
    document.body.addEventListener("keydown", keys);
    for (const leave of [
      () => userEvent.keyboard("{Escape}"),
      () => userEvent.click(part(card, "export-cancel")),
      () => userEvent.click(button),
    ]) {
      await userEvent.click(button);
      expect(held(card)).toBe(question);
      expect(button.getAttribute("aria-expanded")).toBe("true");
      await leave();
      expect(question.checkVisibility()).toBe(false);
      expect(held(card)).toBe(button);
      expect(button.getAttribute("aria-expanded")).toBe("false");
    }
    expect(keys).not.toHaveBeenCalled();
    document.body.removeEventListener("keydown", keys);
    await userEvent.click(button);
    await userEvent.tab();
    expect(held(card)).toBe(part(card, "export-item"));
    expect(exported).toEqual([]);
  });

  it("keeps what was chosen and the focus through a refresh, until there is nothing to export", async () => {
    const card = await mount<AgUiWidget>(WIDGET_TAG);
    part(card, "export").click();
    await userEvent.selectOptions(part(card, "export-item"), "2. Customers");
    const [csv] = formats(card);
    csv?.focus();
    await card.refresh();
    expect(held(card)).toBe(csv);
    expect((part(card, "export-item") as HTMLSelectElement).selectedIndex).toBe(1);
    refresh = exportRefresh(DATA, { months: "refused", customers: "refused" });
    await card.refresh();
    expect(part(card, "export-question").checkVisibility()).toBe(false);
    expect(held(card)).toBe(part(card, "widget"));

    refresh = exportRefresh(DATA);
    await card.refresh();
    part(card, "export").focus();
    card.setAttribute("data-export-button", "false");
    expect(held(card)).toBe(part(card, "widget"));
  });
});

describe("what the page hears of an export", () => {
  it("is no event with the widget's data", async () => {
    const heard: string[] = [];
    const dispatch = EventTarget.prototype.dispatchEvent;
    vi.spyOn(EventTarget.prototype, "dispatchEvent").mockImplementation(function (
      this: EventTarget,
      event,
    ) {
      heard.push(`${event.type} ${JSON.stringify((event as CustomEvent).detail ?? null)}`);
      return dispatch.call(this, event);
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const list = await mount<AgUiWidgets>(WIDGETS_TAG);
    const bad = () => Promise.reject(new Error("Brook"));
    list.exporters = [keep, { id: "bad", label: "Bad", handler: bad }];
    const card = cardOf(list);
    for (const label of ["CSV", "TSV", "Keep", "Bad"]) {
      part(card, "export").click();
      await userEvent.selectOptions(part(card, "export-item"), "2. Customers");
      press(card, label);
      const said = label === "Bad" ? "Could not export this." : "Exported.";
      await vi.waitFor(() => expect(part(card, "export-status").textContent).toBe(said));
    }
    await card.refresh();
    expect(JSON.stringify(exported)).toContain("Brook");
    const own = heard.filter((each) => each.startsWith("ag-ui-widget"));
    expect(new Set(own.map((each) => each.split(" ")[0]))).toEqual(
      new Set(["ag-ui-widget-loaded", "ag-ui-widget-refreshed", "ag-ui-widgets-loaded"]),
    );
    expect(heard.filter((each) => /Brook|-310|Customers|per month/.test(each))).toEqual([]);
  });
});
