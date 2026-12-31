/**
 * This page's own A2UI components: a gauge, and a table that offers its rows for export,
 * for the agent beside the basic ones. The catalog id is the page's, so a change that breaks a stored surface
 * would take a new one.
 */
export const HOST_CATALOG = {
  catalogId: "https://demo.example/a2ui/v1/catalog.json",
  components: {
    Gauge: {
      description: "A bar filled to a value out of a maximum, such as disk space or a quota.",
      properties: {
        label: { $ref: "DynamicString", description: "What is measured." },
        value: { $ref: "DynamicNumber", description: "The value now." },
        max: { type: "number", default: 100, description: "The full value." },
        action: { $ref: "Action", description: "Run when the gauge is clicked." },
      },
      required: ["label", "value"],
    },
    Table: {
      description: "A table of a list of records, for figures worth reading one by one.",
      properties: {
        title: { $ref: "DynamicString", description: "What the table shows." },
        rows: { $ref: "DataBinding", description: "The records: a list of objects in the data." },
        columns: {
          type: "array",
          items: {
            type: "object",
            properties: { key: { type: "string" }, label: { type: "string" } },
            required: ["key", "label"],
          },
          description: "The field each column shows, and its heading.",
        },
      },
      required: ["rows", "columns"],
    },
  },
  renderers: { Gauge: renderGauge, Table: renderTable },
};

/**
 * That catalog with the Chart component the package has, `chartComponent()`, which each page takes
 * from the file it loads: this module is also read by the mock server, which loads neither.
 */
export function withChart({ components, renderers }) {
  return {
    ...HOST_CATALOG,
    components: { ...HOST_CATALOG.components, ...components },
    renderers: { ...HOST_CATALOG.renderers, ...renderers },
  };
}

/** The gauge lives in the chat's shadow root, so it is styled inline, from the chat's tokens. */
function renderGauge(component, scope) {
  const max = typeof component.max === "number" && component.max > 0 ? component.max : 100;
  const button = document.createElement("button");
  button.type = "button";
  // Where the bubble of a press reads the label from, when the action has no message.
  button.setAttribute("data-a2ui-control", "");
  // The chat takes no action while it is busy, nor a widget one it cannot run.
  scope.gate(component.action, (allowed) => {
    button.disabled = !scope.live || !allowed;
  });
  button.style.cssText =
    "display: grid; gap: 6px; width: 100%; box-sizing: border-box; padding: 10px 12px; text-align: start;" +
    "font: inherit; color: inherit; background: none; border: 1px solid var(--ag-ui-border, #8884); border-radius: 8px;";
  const row = document.createElement("span");
  row.style.cssText = "display: flex; justify-content: space-between; gap: 12px;";
  const label = document.createElement("span");
  const figure = document.createElement("span");
  row.append(label, figure);
  const track = document.createElement("span");
  track.style.cssText = "display: block; height: 8px; border-radius: 4px; background: #8883; overflow: hidden;";
  const fill = document.createElement("span");
  fill.style.cssText = "display: block; height: 100%; background: var(--ag-ui-accent, #4f46e5);";
  track.append(fill);
  button.append(row, track);
  // A watched property stays current as the data model changes.
  scope.watch(component.label, (value) => {
    label.textContent = String(value ?? "");
  });
  scope.watch(component.value, (value) => {
    const now = Number(value) || 0;
    figure.textContent = `${now} / ${max}`;
    fill.style.width = `${Math.min(100, Math.max(0, (now / max) * 100))}%`;
  });
  button.addEventListener("click", () => scope.act(component.action, component));
  return button;
}

/** The table, styled inline as the gauge is. What it offers for export is what it shows. */
function renderTable({ title, rows, columns }, scope) {
  const shown = Array.isArray(columns) ? columns : [];
  // Its own box to scroll in: a table is as wide as its columns need.
  const box = document.createElement("div");
  box.style.cssText = "max-width: 100%; overflow-x: auto;";
  const table = document.createElement("table");
  table.style.cssText = "border-collapse: collapse; font-size: 0.9em;";
  box.append(table);
  const line = (tag, texts) => {
    const row = document.createElement("tr");
    for (const text of texts) {
      const cell = document.createElement(tag);
      cell.textContent = String(text ?? "");
      cell.style.cssText = "padding: 4px 8px; border: 1px solid #8884; text-align: start; white-space: pre-line;";
      row.append(cell);
    }
    return row;
  };
  const records = (value) => (Array.isArray(value) ? value.filter((row) => row !== null) : []);
  scope.watch({ title, rows }, (value) => {
    const caption = document.createElement("caption");
    caption.textContent = String(value.title ?? "");
    caption.style.cssText = "padding-bottom: 4px; text-align: start; font-weight: 600;";
    table.replaceChildren(
      caption,
      line("th", shown.map(({ label }) => label)),
      ...records(value.rows).map((row) => line("td", shown.map(({ key }) => row[key]))),
    );
  });
  // Read when somebody exports, so it is what the data model holds by then.
  scope.offer(() => ({
    title: String(scope.resolve(title) ?? ""),
    columns: shown,
    rows: records(scope.resolve(rows)),
  }));
  return box;
}
