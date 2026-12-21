import type { Context } from "@ag-ui/core";
import { describe, expect, it } from "vitest";
import { A2UI_CATALOG } from "../src/a2ui/a2ui_catalog.js";
import type { A2uiHostCatalog } from "../src/a2ui/a2ui_host_catalog.js";
import type { A2uiError } from "../src/a2ui/core/a2ui_error.js";
import { DataModel } from "../src/a2ui/core/data_model.js";
import { Surface } from "../src/a2ui/core/surface.js";
import { hostCatalog } from "../src/a2ui/host_catalog.js";
import {
  type A2uiHost,
  type ChartComponentStrings,
  chartComponent,
  registerA2ui,
} from "../src/a2ui.js";
import fixture from "./fixtures/a2ui_chart.json" with { type: "json" };
import definition from "./fixtures/a2ui_chart_catalog.json" with { type: "json" };
import { CHART_CATALOG } from "./helpers/a2ui_chart.js";

type Json = Record<string, unknown>;

const MONTHS = [
  { month: "Jan", total: 120, paid: 80 },
  { month: "Feb", total: 310, paid: 240 },
];
const CHART = {
  rows: { "@path": "/months" },
  category: "month",
  series: [
    { label: "Total", field: "total" },
    { label: "Paid", field: "paid" },
  ],
};
const EMPTY = "This chart has no data to show.";
const UNDRAWABLE = "This data cannot be drawn as a chart.";

function surface(
  change: Json = {},
  data: Json = { months: MONTHS },
  strings?: Partial<ChartComponentStrings>,
) {
  const errors: A2uiError[] = [];
  const model = new DataModel(structuredClone(data));
  const drawn = new Surface(
    {
      surfaceId: "s1",
      catalogId: "x",
      components: chartComponent(strings).renderers,
      functions: {},
      live: true,
      onAction: () => {},
      onError: (error) => errors.push(error),
    },
    model,
  );
  drawn.define([{ id: "root", component: "Chart", ...CHART, ...change }]);
  const chart = drawn.draw().firstElementChild as HTMLElement;
  return { chart, model, errors };
}

const texts = (chart: HTMLElement, selector: string) =>
  [...chart.querySelectorAll(selector)].map((each) => each.textContent);
const notice = (chart: HTMLElement) => texts(chart, '[part="a2ui-notice"]');

describe("chartComponent", () => {
  it("draws one label per row and one series per named field", () => {
    const { chart, errors } = surface({ title: "Invoiced" });
    expect(texts(chart, "text")).toEqual(["0", "310", "Jan", "Feb"]);
    expect(texts(chart, ".chart-legend-item")).toEqual(["Total", "Paid"]);
    expect(texts(chart, '[part="chart-title"]')).toEqual(["Invoiced"]);
    expect(chart.querySelectorAll("rect")).toHaveLength(4);
    expect(notice(chart)).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("is a group with its own part, so an accessibility label has somewhere to land", () => {
    const { chart } = surface({ "@accessibility": { label: "Invoices, rising" } });
    expect(["part", "role", "aria-label"].map((name) => chart.getAttribute(name))).toEqual([
      "a2ui-chart",
      "group",
      "Invoices, rising",
    ]);
  });

  it.each([
    ["line", "polyline", 2],
    ["pie", "path", 2],
    ["scatter", "circle", 4],
    ["stacked", "rect", 4],
    ["radar", "rect", 4],
  ])("draws the kind %s", (kind, mark, count) => {
    expect(surface({ kind }).chart.querySelectorAll(mark)).toHaveLength(count);
  });

  it("follows its data: the rows, a bound title, and back from none", () => {
    const { chart, model } = surface(
      { title: { "@path": "/title" } },
      { months: MONTHS, title: "2025" },
    );
    model.set("/months", [{ month: "Mar", total: 900, paid: 1 }]);
    model.set("/title", "2026");
    expect(texts(chart, "text")).toEqual(["0", "900", "Mar"]);
    expect(texts(chart, '[part="chart-title"]')).toEqual(["2026"]);
    model.set("/months", []);
    expect(texts(chart, "div")).toEqual(["2026", EMPTY]);
    model.set("/months", MONTHS);
    expect(texts(chart, "text")).toEqual(["0", "310", "Jan", "Feb"]);
  });

  it("labels a row by a number too, such as a year, and a series without a name by its field", () => {
    const years = [
      { year: 2025, total: 1, paid: 1 },
      { year: 2026, total: 2, paid: 2 },
    ];
    const series = [{ field: "total" }, { label: "", field: "paid" }];
    const { chart } = surface({ category: "year", series }, { months: years });
    expect(texts(chart, "text")).toEqual(["0", "2", "2025", "2026"]);
    expect(texts(chart, ".chart-legend-item")).toEqual(["total", "paid"]);
  });

  it.each<[string, Json]>([
    ["a list with nothing in it", { months: [] }],
    ["a path that is not there", {}],
    ["a path that is null", { months: null }],
  ])("says there is no data for %s", (_, data) => {
    const { chart, errors } = surface({}, data);
    expect([chart.childElementCount, notice(chart)]).toEqual([1, [EMPTY]]);
    expect(errors).toEqual([]);
  });

  const row = { month: "Mar", total: 3, paid: 3 };
  it.each<[string, Json, unknown]>([
    ["rows that are no list", {}, { Jan: 1 }],
    ["a row that is no record", {}, [row, null]],
    ["a row that is a list", { category: "0", series: [{ field: "1" }] }, [["Jan", 3]]],
    ["a row without the category", {}, [row, { total: 1, paid: 1 }]],
    ["a category that is null", {}, [{ ...row, month: null }]],
    ["a category that is no field name", { category: 7 }, [{ ...row, 7: "Mar" }]],
    ["no category", { category: undefined }, [row]],
    ["a name every object has", { category: "constructor" }, [row]],
    ["a row without a value", {}, [row, { month: "Apr", total: 1 }]],
    ["a value that is null", {}, [{ ...row, paid: null }]],
    ["a formatted value", {}, [{ ...row, paid: "$12.345" }]],
    ["digits sent as text", {}, [{ ...row, paid: "12.50" }]],
    ["no series", { series: undefined }, [row]],
    ["an empty series list", { series: [] }, [row]],
    ["a series that is no object", { series: ["total"] }, [row]],
    ["a series without a field", { series: [{ label: "Total" }] }, [row]],
    ["more rows than a chart has room to label", {}, Array.from({ length: 2001 }, () => row)],
  ])("says it cannot draw %s, and draws nothing of it", (_, change, months) => {
    const { chart } = surface(change, { months });
    expect([chart.childElementCount, notice(chart)]).toEqual([1, [UNDRAWABLE]]);
  });

  it("keeps the title over the line, so a card of several charts says which one is missing", () => {
    const bound = { title: { "@path": "/title" } };
    const { chart, model } = surface(bound, { title: "Budget" });
    expect(texts(chart, "div")).toEqual(["Budget", EMPTY]);
    expect(chart.firstElementChild?.getAttribute("part")).toBe("chart-title");
    model.set("/title", "");
    expect(texts(chart, "div")).toEqual([EMPTY]);
    model.set("/title", 7);
    expect(texts(chart, "div")).toEqual([EMPTY]);
  });

  it("says either in the host's words, and keeps the English for the one not given", () => {
    const strings = { empty: "Sem dados." };
    expect(notice(surface({}, {}, strings).chart)).toEqual(["Sem dados."]);
    expect(notice(surface({ series: [] }, undefined, strings).chart)).toEqual([UNDRAWABLE]);
    const other = { undrawable: "Impossível." };
    expect(notice(surface({ series: [] }, undefined, other).chart)).toEqual(["Impossível."]);
  });
});

describe("the Chart component and the server", () => {
  function posted(catalog?: A2uiHostCatalog): string {
    const providers: (() => Context[])[] = [];
    const chat: A2uiHost = {
      registerActivityRenderer: () => {},
      registerContext: (provider) => {
        providers.push(provider);
        return () => {};
      },
      run: () => Promise.resolve(true),
    };
    registerA2ui(chat, catalog === undefined ? {} : { catalog });
    return providers[0]?.()[0]?.value ?? "";
  }

  it("is posted once a host adds it, as the catalog the server checked a chart against", () => {
    expect(chartComponent().components).toEqual(definition.components);
    expect(JSON.parse(posted(CHART_CATALOG))).toEqual(JSON.parse(fixture.catalog));
    expect(fixture.withoutRows).toContain("missing required prop 'rows'");
  });

  it("is in no catalog by default, where the server refuses it", () => {
    expect(posted()).not.toContain("Chart");
    expect(Object.keys(hostCatalog(undefined).renderers.get(A2UI_CATALOG.catalogId) ?? {})).toEqual(
      Object.keys(A2UI_CATALOG.components),
    );
    expect(fixture.underBasic).toContain("'Chart' is not in the catalog");
  });

  it("takes the characters docs/server-pushed-ui.md says it does", () => {
    const { catalogId } = CHART_CATALOG;
    const without = posted({ catalogId, components: {}, renderers: {} });
    expect([...posted()]).toHaveLength(12_143);
    expect([...posted(CHART_CATALOG)].length - [...without].length).toBe(884);
  });
});
