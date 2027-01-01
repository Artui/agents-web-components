import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiWidget, AgUiWidgets, WidgetExport } from "../src/widget.js";
import { defineWidgets, WIDGET_TAG, WIDGETS_TAG } from "../src/widget.js";
import recorded from "./fixtures/widgets.json";
import {
  CUSTOMERS,
  CUSTOMERS_TABLE,
  EXPORT_CATALOG,
  EXPORT_URL,
  exportRefresh,
  exportWidget,
  MONTHS,
  MONTHS_CHART,
} from "./helpers/export_widget.js";

type Json = Record<string, unknown>;

const DATA = { months: MONTHS, customers: CUSTOMERS };
const BOTH = [MONTHS_CHART, CUSTOMERS_TABLE];
const NOW = new Date("2026-12-01T10:00:00Z");

let detail: Json;
let refresh: { status: number; body: Json };
let files: { name: string; text: string }[];
let exported: WidgetExport[];

const find = (element: HTMLElement, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
const settle = () => vi.advanceTimersByTimeAsync(0);
const cardOf = (list: AgUiWidgets) => find(list, "widgets").firstElementChild as AgUiWidget;
const formats = (card: AgUiWidget) =>
  [...find(card, "export-formats").querySelectorAll("button")].map((each) => each.textContent);
const choices = (card: AgUiWidget) =>
  [...(find(card, "export-item") as HTMLSelectElement).options].map((each) => each.text);
const keep = {
  id: "keep",
  label: "Keep",
  handler: (each: WidgetExport) => void exported.push(each),
};

function choose(card: AgUiWidget, at: number): void {
  const select = find(card, "export-item") as HTMLSelectElement;
  select.selectedIndex = at;
  select.dispatchEvent(new Event("change"));
}

function press(card: AgUiWidget, label: string): void {
  const all = [...find(card, "export-formats").querySelectorAll("button")];
  all.find((each) => each.textContent === label)?.click();
}

async function mount<T extends AgUiWidget | AgUiWidgets>(
  tag: string,
  set: (element: T) => void = () => {},
): Promise<T> {
  // happy-dom cannot tell a new element of a focus in another one's shadow.
  (document.activeElement?.shadowRoot?.activeElement as HTMLElement | null)?.blur();
  const element = document.createElement(tag) as T;
  element.setAttribute("data-widgets-url", EXPORT_URL);
  element.setAttribute("widget-id", "1");
  element.catalog = EXPORT_CATALOG;
  set(element);
  document.body.append(element);
  await settle();
  return element;
}

const one = (set?: (element: AgUiWidget) => void) => mount<AgUiWidget>(WIDGET_TAG, set);

/** One drawn widget with its question open. */
async function open(set?: (element: AgUiWidget) => void): Promise<AgUiWidget> {
  const card = await one(set);
  find(card, "export").click();
  return card;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  defineWidgets();
  detail = exportWidget(BOTH, DATA);
  refresh = { status: 200, body: exportRefresh(DATA) };
  files = [];
  exported = [];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === EXPORT_URL) {
      const row = { ...recorded.detail.body, savedAt: "2026-12-01T09:00:00Z", savedBy: null };
      return new Response(JSON.stringify({ widgets: [row] }));
    }
    const { status, body } = url.endsWith("refresh/") ? refresh : { status: 200, body: detail };
    return new Response(JSON.stringify(body), { status });
  });
  const blobs: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return `blob:${blobs.length}`;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const name = this.download;
    void blobs
      .at(-1)
      ?.text()
      .then((text) => files.push({ name, text: text.replace("\ufeff", "") }));
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("exporting a widget", () => {
  it.each([WIDGET_TAG, WIDGETS_TAG])(
    "gives an exporter set on <%s> the columns and raw rows of the item that was chosen",
    async (tag) => {
      const element = await mount<AgUiWidget & AgUiWidgets>(tag, (each) => {
        each.exporters = [keep];
      });
      const card = tag === WIDGET_TAG ? element : cardOf(element);
      expect(element.exporters).toEqual([keep]);
      find(card, "export").click();
      expect(choices(card)).toEqual(["1. Per month", "2. Customers"]);
      choose(card, 1);
      press(card, "Keep");
      expect(exported).toEqual([
        {
          id: "1",
          title: "Open invoices",
          data: {
            title: "Customers",
            columns: [
              { key: "name", label: "Name" },
              { key: "owed", label: "Owed" },
            ],
            // As the server sent them: nothing is prefixed, and text stays text.
            rows: [
              { name: "Brook", owed: "-12.50" },
              { name: "=1+1", owed: 7 },
            ],
          },
          readAt: NOW,
          withheld: false,
          unread: false,
        },
      ]);
      expect(JSON.stringify(exported)).not.toContain("secret");
    },
  );

  it("gives a chart's category and series, and no other field of its records", async () => {
    const card = await open((each) => {
      each.exporters = [keep];
    });
    press(card, "Keep");
    expect(exported[0]?.data).toEqual({
      title: "Per month",
      columns: [
        { key: "month", label: "month" },
        { key: "total", label: "Total" },
        { key: "paid", label: "paid" },
      ],
      rows: [
        { month: "Jan", total: 120, paid: 80 },
        { month: "Feb", total: -310 },
      ],
    });
  });

  it("gives no field that a row only inherits, though a column has its name", async () => {
    const columns = ["name", "constructor"].map((key) => ({ key, label: key }));
    detail = exportWidget([{ ...CUSTOMERS_TABLE, columns }], DATA);
    const card = await open((each) => {
      each.exporters = [keep];
    });
    press(card, "Keep");
    // By its keys: an equality of objects does not tell a field that holds nothing from none.
    expect(exported[0]?.data.rows.map(Object.keys)).toEqual([["name"], ["name"]]);
  });

  it("writes CSV and TSV of its own", async () => {
    const card = await open();
    expect(formats(card)).toEqual(["CSV", "TSV"]);
    press(card, "CSV");
    await settle();
    find(card, "export").click();
    choose(card, 1);
    press(card, "TSV");
    await settle();
    expect(files).toEqual([
      {
        name: "Open invoices - Per month.csv",
        text: "month,Total,paid\r\nJan,120,80\r\nFeb,-310,\r\n",
      },
      {
        name: "Open invoices - Customers.tsv",
        text: "Name\tOwed\r\nBrook\t-12.50\r\n'=1+1\t7\r\n",
      },
    ]);
    expect(find(card, "export-status").textContent).toBe("Exported.");
    // Each address goes in the end, and not before the browser has had time to take the file.
    await vi.advanceTimersByTimeAsync(59_000);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toEqual([["blob:1"], ["blob:2"]]);
  });

  it("asks which only where there are several, and names one that has no title by its columns", async () => {
    const { title: _, ...untitled } = MONTHS_CHART;
    detail = exportWidget([untitled], { months: MONTHS });
    refresh.body = exportRefresh({ months: MONTHS });
    const single = await open();
    expect(find(single, "export-choice").hidden).toBe(true);
    press(single, "CSV");
    await settle();
    expect(files[0]?.name).toBe("Open invoices.csv");
    detail = exportWidget([untitled, { ...untitled, id: "again" }], { months: MONTHS });
    const twice = await open();
    expect(find(twice, "export-choice").hidden).toBe(false);
    expect(choices(twice)).toEqual(["1. month, Total, paid", "2. month, Total, paid"]);
  });

  it("puts a host's exporter in the place of a built-in one of its id, and the others after them", async () => {
    const csv = { ...keep, id: "csv", label: "CSV (;)" };
    const card = await open((each) => {
      each.exporters = [{ ...keep, label: "Excel" }, csv];
    });
    expect(formats(card)).toEqual(["CSV (;)", "TSV", "Excel"]);
    card.exporters = [];
    card.strings = { exportCsv: "Ficheiro CSV" };
    expect(formats(card)).toEqual(["Ficheiro CSV", "TSV"]);
  });
});

describe("the Export button", () => {
  it("is there by default, and an attribute turns it off, on the list too", async () => {
    const card = await one();
    const button = find(card, "export");
    expect([button.hidden, button.textContent]).toEqual([false, "Export"]);
    button.click();
    card.setAttribute("data-export-button", "false");
    expect(button.hidden).toBe(true);
    expect(find(card, "export-question").hidden).toBe(true);
    card.setAttribute("data-export-button", "");
    expect(button.hidden).toBe(false);
    const list = await mount<AgUiWidgets>(WIDGETS_TAG);
    expect(find(cardOf(list), "export").hidden).toBe(false);
    list.setAttribute("data-export-button", "false");
    expect(find(cardOf(list), "export").hidden).toBe(true);
    expect(cardOf(list).getAttribute("exportparts")).toContain("export-status");
  });

  it.each<[string, Json[], Json]>([
    ["no component offers any data", [{ id: "note", component: "Note" }], DATA],
    ["what is offered has no rows", BOTH, { months: [], customers: [] }],
    ["the rows are missing", BOTH, {}],
    ["no row has a value for a column", [MONTHS_CHART], { months: [{ id: 1 }, null, 3] }],
    [
      "a chart has no columns",
      [{ id: "c", component: "Chart", rows: { "@path": "/months" } }],
      DATA,
    ],
  ])("is not there where %s", async (_, components, data) => {
    detail = exportWidget(components, data);
    refresh.body = exportRefresh(data);
    const card = await one();
    expect(find(card, "title").textContent).toBe("Open invoices");
    expect(find(card, "export").hidden).toBe(true);
    find(card, "export").click();
    expect(find(card, "export-question").hidden).toBe(true);
  });

  it("comes and goes with the data", async () => {
    const card = await one();
    find(card, "export").click();
    choose(card, 1);
    refresh.body = exportRefresh(DATA, { months: "refused" });
    await card.refresh();
    expect(choices(card)).toEqual(["1. Customers"]);
    refresh.body = exportRefresh(DATA, { months: "refused", customers: "refused" });
    await card.refresh();
    expect(find(card, "export").hidden).toBe(true);
    expect(find(card, "export-question").hidden).toBe(true);
    refresh.body = exportRefresh(DATA);
    await card.refresh();
    expect(find(card, "export").hidden).toBe(false);
    expect(find(card, "export-question").hidden).toBe(true);
  });

  it("adds nothing for a component whose data cannot be read, and says why once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    detail = exportWidget([{ ...CUSTOMERS_TABLE, columns: "none" }, MONTHS_CHART], DATA);
    const card = await open();
    expect(find(card, "export-choice").hidden).toBe(true);
    await card.refresh();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toBe("ag-ui-widget: a component's data could not be read");
  });
});

describe("an export that is not complete", () => {
  const LINE = "This export is not complete.";
  it.each<[string, Record<string, string>, [boolean, boolean], string]>([
    [
      "withheld",
      { months: "refused" },
      [true, false],
      `${LINE} Some of this data is not shown: you may not read it.`,
    ],
    [
      "not read",
      { months: "failed" },
      [false, true],
      `${LINE} Some of this data could not be read.`,
    ],
  ])(
    "says that data was %s, to the person, the exporter and in the file's name",
    async (...row) => {
      const [, change, [withheld, unread], line] = row;
      refresh.body = exportRefresh(DATA, change);
      const card = await open((each) => {
        each.exporters = [keep];
      });
      const said = find(card, "export-incomplete");
      expect([said.hidden, said.textContent]).toEqual([false, line]);
      press(card, "Keep");
      expect(exported[0]).toMatchObject({ withheld, unread });
      find(card, "export").click();
      press(card, "CSV");
      await settle();
      expect(files[0]?.name).toBe("Open invoices - Customers (incomplete).csv");
    },
  );

  it("says nothing of the kind where all of it was read", async () => {
    const card = await open();
    expect(find(card, "export-incomplete").hidden).toBe(true);
  });

  it("counts what was emptied before this page read it, and says when none of it was read here", async () => {
    // The server's floor holds the first refresh back, and one path came empty.
    detail = exportWidget(
      BOTH,
      { customers: CUSTOMERS },
      {
        paths: ["months", "customers"].map((key) => ({ path: `/${key}`, binding: "bound" })),
      },
    );
    refresh = { status: 429, body: {} };
    const card = await open((each) => {
      each.exporters = [keep];
    });
    expect(find(card, "export-incomplete").textContent).toContain("could not be read");
    press(card, "Keep");
    expect(exported[0]).toMatchObject({ readAt: null, withheld: false, unread: true });
  });

  it("does not call data unread where it was withheld and no path was read", async () => {
    const budget = { budget: null };
    detail = exportWidget(
      [MONTHS_CHART],
      { months: MONTHS, ...budget },
      { paths: [{ path: "/budget", binding: "bound" }] },
    );
    refresh.body = exportRefresh(budget, { budget: "refused" });
    const card = await open((each) => {
      each.exporters = [keep];
    });
    press(card, "Keep");
    expect(exported[0]).toMatchObject({ readAt: null, withheld: true, unread: false });
  });

  it("does not call a path unread that was read and came to nothing", async () => {
    const data = { ...DATA, budget: null };
    detail = exportWidget(BOTH, data);
    refresh.body = exportRefresh(data);
    const card = await open((each) => {
      each.exporters = [keep];
    });
    expect(find(card, "export-incomplete").hidden).toBe(true);
    press(card, "Keep");
    expect(exported[0]).toMatchObject({ readAt: NOW, withheld: false, unread: false });
  });

  it("dates a snapshot by when it was saved", async () => {
    const saved = { mode: "snapshot", paths: [], savedBy: "Ana" };
    detail = exportWidget(BOTH, DATA, { ...saved, savedAt: "2026-11-30T16:30:00Z" });
    const set = (each: AgUiWidget) => {
      each.exporters = [keep];
    };
    press(await open(set), "Keep");
    detail = exportWidget(BOTH, DATA, { ...saved, savedAt: "last week" });
    press(await open(set), "Keep");
    expect(exported.map(({ readAt, unread }) => [readAt, unread])).toEqual([
      [new Date("2026-11-30T16:30:00Z"), false],
      [null, false],
    ]);
  });
});

describe("what an export leaves", () => {
  it.each<[string, () => unknown]>([
    [
      "throws",
      () => {
        throw new Error("no library");
      },
    ],
    ["rejects", () => Promise.reject(new Error("no server"))],
  ])(
    "says on the card that an exporter failed when it %s, and goes on working",
    async (_, fail) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const card = await open((each) => {
        each.exporters = [{ id: "bad", label: "Bad", handler: fail as () => void }];
      });
      press(card, "Bad");
      await settle();
      const status = find(card, "export-status");
      expect(status.textContent).toBe("Could not export this.");
      expect(status.hasAttribute("data-failed")).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
      refresh.body = exportRefresh({ ...DATA, months: [{ month: "Mar", total: 1, paid: 1 }] });
      await card.refresh();
      find(card, "export").click();
      expect(status.textContent).toBe("");
      press(card, "CSV");
      await settle();
      expect(files[0]?.text).toContain("Mar,1,1");
      expect([status.textContent, status.hasAttribute("data-failed")]).toEqual([
        "Exported.",
        false,
      ]);
    },
  );

  it("says nothing of one its person cancelled", async () => {
    const cancelled = () => Promise.reject(new DOMException("closed", "AbortError"));
    const card = await open((each) => {
      each.exporters = [{ id: "pick", label: "Pick", handler: cancelled }];
    });
    press(card, "Pick");
    expect(find(card, "export-status").textContent).toBe("Exporting...");
    const spinner = () => find(card, "export-status").querySelector('[part="spinner"]');
    expect(spinner()).not.toBeNull();
    await settle();
    expect(find(card, "export-status").textContent).toBe("");
  });

  it("says what came of the last one alone, and nothing on another widget", async () => {
    const ends: (() => void)[] = [];
    const slow = () => new Promise<void>((resolve) => ends.push(resolve));
    const card = await open((each) => {
      each.exporters = [{ id: "slow", label: "Slow", handler: slow }];
    });
    const status = () => find(card, "export-status").textContent;
    press(card, "Slow");
    find(card, "export").click();
    press(card, "Slow");
    ends[0]?.();
    await settle();
    expect(status()).toBe("Exporting...");
    card.setAttribute("widget-id", "2");
    expect(status()).toBe("");
    ends[1]?.();
    await settle();
    expect(status()).toBe("");
  });

  it("reads the data when it is pressed, and fails where there is none any more", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let rows: Json[] | null = [{ name: "Early" }];
    const card = await open((each) => {
      each.exporters = [keep];
      each.catalog = {
        ...EXPORT_CATALOG,
        renderers: {
          Table: (_, scope) => {
            scope.offer(
              () => rows && { title: "", columns: [{ key: "name", label: "Name" }], rows },
            );
            return document.createElement("div");
          },
        },
        components: { Table: { properties: {} } },
      };
      detail = exportWidget([CUSTOMERS_TABLE], { customers: CUSTOMERS });
      refresh.body = exportRefresh({ customers: CUSTOMERS });
    });
    rows = [{ name: "Late" }];
    press(card, "Keep");
    expect(exported[0]?.data.rows).toEqual([{ name: "Late" }]);
    find(card, "export").click();
    rows = null;
    press(card, "Keep");
    await settle();
    expect(exported).toHaveLength(1);
    expect(find(card, "export-status").textContent).toBe("Could not export this.");
  });

  it("shows the button once a component offers its data late, with no refresh", async () => {
    let offer = (): void => {};
    const card = await one((each) => {
      each.catalog = {
        ...EXPORT_CATALOG,
        renderers: {
          Table: (_, scope) => {
            offer = () =>
              scope.offer(() => ({
                title: "Late",
                columns: [{ key: "a", label: "A" }],
                rows: [{ a: 1 }],
              }));
            return document.createElement("div");
          },
        },
        components: { Table: { properties: {} } },
      };
      detail = exportWidget([CUSTOMERS_TABLE], { customers: CUSTOMERS });
      refresh.body = exportRefresh({ customers: CUSTOMERS });
    });
    expect(find(card, "export").hidden).toBe(true);
    offer();
    offer();
    await settle();
    expect(find(card, "export").hidden).toBe(false);
  });
});
