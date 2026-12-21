// The Chart component's surfaces in the demo: what the mock agent draws in the chat, and the
// saved widget of the widgets page. The amounts of the last month change at each read.

const MONTHS = [
  { month: "Jul", total: 820, paid: 760 },
  { month: "Aug", total: 640, paid: 610 },
  { month: "Sep", total: 1180, paid: 900 },
  { month: "Oct", total: 990, paid: 940 },
  { month: "Nov", total: 1420, paid: 1010 },
];

/** The invoices per month as the read numbered `reads` finds them. */
export function monthsAt(reads) {
  const total = 700 + ((reads * 260) % 900);
  return [...MONTHS, { month: "Dec", total, paid: Math.round(total * 0.6) }];
}

/** The Chart itself, bound to `/months`: every property an agent writes for one. */
export const MONTHS_CHART = {
  id: "months",
  component: "Chart",
  kind: "line",
  title: "Invoiced per month, EUR",
  rows: { "@path": "/months" },
  category: "month",
  series: [
    { label: "Invoiced", field: "total" },
    { label: "Paid", field: "paid" },
  ],
};

/** The operations of the chart the mock agent draws, under the catalog the page posted. */
export function chartSurface(surfaceId, catalogId) {
  const components = [
    { id: "root", component: "Card", child: "body" },
    { id: "body", component: "Column", children: ["title", "months", "note"] },
    { id: "title", component: "Text", text: "How the year is going", variant: "body" },
    MONTHS_CHART,
    { id: "note", component: "Text", text: "Save it as a widget to have it read again.", variant: "caption" },
  ];
  return [
    { version: "1.0", createSurface: { surfaceId, catalogId } },
    { version: "1.0", updateComponents: { surfaceId, components } },
    { version: "1.0", updateDataModel: { surfaceId, path: "/", value: { months: monthsAt(0) } } },
  ];
}

/** The saved widget's components: the same chart, one of other rows, and one nobody here may read. */
export const WIDGET_COMPONENTS = [
  { id: "root", component: "Column", children: ["months", "split", "budget", "read"] },
  MONTHS_CHART,
  { id: "split", component: "Row", children: ["open", "share"] },
  {
    id: "open",
    component: "Chart",
    title: "Still open, by customer",
    rows: { "@path": "/customers" },
    category: "name",
    series: [{ label: "Open", field: "open" }],
  },
  {
    id: "share",
    component: "Chart",
    kind: "pie",
    title: "Share of what is open",
    rows: { "@path": "/customers" },
    category: "name",
    series: [{ label: "Open", field: "open" }],
  },
  {
    id: "budget",
    component: "Chart",
    title: "Budget per month",
    rows: { "@path": "/budget" },
    category: "month",
    series: [{ label: "Budget", field: "amount" }],
  },
  { id: "read", component: "Text", variant: "caption", text: { "@path": "/read" } },
];

/** What each path of the saved widget reads; `/budget` is refused. */
export function widgetOutcomes(reads) {
  const customers = ["Almada", "Brook", "Corvo"].map((name, index) => ({
    name,
    open: 90 + (((reads + 1) * (index + 2) * 85) % 400),
  }));
  return [
    { path: "/months", status: "ok", value: monthsAt(reads) },
    { path: "/customers", status: "ok", value: customers },
    { path: "/budget", status: "refused" },
    { path: "/read", status: "ok", value: `Read ${reads === 1 ? "once" : `${reads} times`} by the server` },
  ];
}
