import { renderChart } from "../../ui/charts/chart_block.js";
import { chartSpecFrom } from "../../ui/charts/chart_spec_from.js";
import type { A2uiComponentSchema } from "../a2ui_component_schema.js";
import type { A2uiHostCatalog } from "../a2ui_host_catalog.js";
import type { ComponentRenderer } from "../core/component_renderer.js";
import { isObject } from "../core/is_object.js";
import { notice } from "../core/notice.js";

/** What the Chart component says where it draws no chart; `chartComponent` takes others. */
export interface ChartComponentStrings {
  /** There are no rows: the list is empty, or the viewer's data has none at that path. */
  readonly empty: string;
  /** There are rows and no chart in them: a field is missing, or holds no number. */
  readonly undrawable: string;
}

const DEFAULT_STRINGS: ChartComponentStrings = {
  empty: "This chart has no data to show.",
  undrawable: "This data cannot be drawn as a chart.",
};

const CHART: A2uiComponentSchema = {
  description: "A chart of a list of records, for numbers worth comparing or following over time.",
  properties: {
    kind: {
      type: "string",
      enum: ["bar", "line", "pie", "scatter", "stacked"],
      default: "bar",
      description: "A pie draws the first series alone, one slice per record.",
    },
    title: { $ref: "DynamicString" },
    rows: {
      $ref: "DataBinding",
      description: "The records: a list of objects in the data, in the order to draw them.",
    },
    category: { type: "string", description: "The field that labels a record." },
    series: {
      type: "array",
      items: {
        type: "object",
        properties: { label: { type: "string" }, field: { type: "string" } },
        required: ["field"],
      },
      description:
        'One per value to draw: its name, and the field that holds it. Every record needs a plain number there; text, "$12.50" or "12.50", is not drawn.',
    },
    weight: { type: "number" },
  },
  required: ["rows", "category", "series"],
};

/**
 * The Chart component, for a host to add to its own catalog: it is in none until
 * then. Spread what this returns into the catalog given to `registerA2ui` and to a
 * widget, `{ catalogId, ...chartComponent() }`, or each half beside the host's own.
 *
 * It draws with the same renderer as the chat's charts, from one bound list, so a
 * label and its value are read together. Values are never converted: rows that
 * hold anything but numbers are said to be undrawable, not drawn as 0.
 */
export function chartComponent(
  strings: Partial<ChartComponentStrings> = {},
): Omit<A2uiHostCatalog, "catalogId"> {
  const words = { ...DEFAULT_STRINGS, ...strings };
  const draw: ComponentRenderer = ({ kind, title, rows, category, series }, scope) => {
    const element = document.createElement("div");
    // An @accessibility label lands here, and a plain div takes none.
    element.setAttribute("role", "group");
    scope.watch({ kind, title, rows, category, series }, (value) => {
      const resolved = value as Readonly<Record<string, unknown>>;
      const drawn = drawnFrom(resolved);
      element.replaceChildren(
        ...(drawn instanceof Element ? [drawn] : [...heading(resolved), notice(words[drawn])]),
      );
    });
    return element;
  };
  return { components: { Chart: CHART }, renderers: { Chart: draw } };
}

/** The chart these properties make, or which line stands in its place. */
function drawnFrom({
  kind,
  title,
  rows,
  category,
  series,
}: Readonly<Record<string, unknown>>): HTMLElement | keyof ChartComponentStrings {
  const records = rows ?? [];
  if (!Array.isArray(records)) {
    return "undrawable";
  }
  if (records.length === 0) {
    return "empty";
  }
  const spec = chartSpecFrom({
    kind,
    title,
    labels: records.map((record) => {
      const label = fieldOf(record, category);
      return typeof label === "number" ? String(label) : label; // A year is a label too.
    }),
    series: Array.isArray(series)
      ? series.map((entry) => ({
          label: fieldOf(entry, "label") || fieldOf(entry, "field"),
          points: records.map((record) => fieldOf(record, fieldOf(entry, "field"))),
        }))
      : [],
  });
  return (spec && renderChart(spec)) ?? "undrawable";
}

/** The title over the line, as over a chart: a card of several has to say which one is missing. */
function heading({ title }: Readonly<Record<string, unknown>>): HTMLElement[] {
  if (typeof title !== "string" || title === "") {
    return [];
  }
  const element = document.createElement("div");
  element.className = "chart-title";
  element.setAttribute("part", "chart-title");
  element.textContent = title;
  return [element];
}

function fieldOf(record: unknown, field: unknown): unknown {
  return isObject(record) && typeof field === "string" ? record[field] : undefined;
}
