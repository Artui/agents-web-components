import type { A2uiHostCatalog } from "../../src/a2ui.js";
import { chartComponent } from "../../src/widget.js";
import recorded from "../fixtures/widgets.json" with { type: "json" };

type Json = Record<string, unknown>;

export const EXPORT_URL = "/agent/widgets/";

/** Months as a tool sends them: with an id no chart shows, and one record short of a field. */
export const MONTHS: readonly Json[] = [
  { id: "secret-1", month: "Jan", year: 2026, total: 120, paid: 80 },
  { id: "secret-2", month: "Feb", year: 2026, total: -310 },
];

export const CUSTOMERS: readonly Json[] = [
  { id: "secret-3", name: "Brook", owed: "-12.50" },
  { id: "secret-4", name: "=1+1", owed: 7 },
];

export const MONTHS_CHART: Json = {
  id: "months",
  component: "Chart",
  title: "Per month",
  rows: { "@path": "/months" },
  category: "month",
  series: [{ label: "Total", field: "total" }, { field: "paid" }],
};

/** A table of the host's own, which offers what it shows. */
export const CUSTOMERS_TABLE: Json = {
  id: "customers",
  component: "Table",
  title: "Customers",
  columns: [
    { key: "name", label: "Name" },
    { key: "owed", label: "Owed" },
  ],
  rows: { "@path": "/customers" },
};

/** Components of a host's: a Table that offers its data, and a Note that has none to offer. */
export const EXPORT_CATALOG: A2uiHostCatalog = {
  catalogId: recorded.detail.body.catalogId,
  components: {
    ...chartComponent().components,
    Table: { properties: {} },
    Note: { properties: {} },
  },
  renderers: {
    ...chartComponent().renderers,
    Table: ({ title, columns, rows }, scope) => {
      const element = document.createElement("div");
      scope.watch(rows, (value) => {
        element.textContent = JSON.stringify(value);
      });
      scope.offer(() => {
        const records = scope.resolve(rows);
        return Array.isArray(records)
          ? { title: title as string, columns: columns as [], rows: records }
          : null;
      });
      return element;
    },
    Note: () => document.createElement("p"),
  },
};

/** The recorded live widget with these components drawn over this data, each of its paths bound. */
export function exportWidget(components: readonly Json[], data: Json, change: Json = {}): Json {
  const { catalogId } = EXPORT_CATALOG;
  const root = { id: "root", component: "Column", children: components.map(({ id }) => id) };
  return {
    ...recorded.detail.body,
    operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "invoices",
          catalogId,
          components: [root, ...components],
          dataModel: structuredClone(data),
        },
      },
    ],
    paths: Object.keys(data).map((key) => ({ path: `/${key}`, binding: "bound" })),
    minRefreshSeconds: 0,
    ...change,
  };
}

/** A refresh that read each of these, less what `change` says of a path. */
export function exportRefresh(data: Json, change: Record<string, string> = {}): Json {
  return {
    paths: Object.entries(data).map(([key, value]) =>
      change[key] === undefined
        ? { path: `/${key}`, status: "ok", value }
        : { path: `/${key}`, status: change[key] },
    ),
  };
}
