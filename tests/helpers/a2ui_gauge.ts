import type { A2uiHostCatalog, ComponentRenderer } from "../../src/a2ui.js";
import definition from "../fixtures/a2ui_host_catalog.json" with { type: "json" };

/** A host's renderer as a host writes one: through the scope alone. */
const renderGauge: ComponentRenderer = (component, scope) => {
  const button = document.createElement("button");
  button.disabled = !scope.live;
  const label = document.createElement("span");
  scope.watch(component["label"], (value) => {
    label.textContent = String(value ?? "");
  });
  const meter = document.createElement("meter");
  meter.max = typeof component["max"] === "number" ? component["max"] : 100;
  scope.watch(component["value"], (value) => {
    meter.value = Number(value) || 0;
  });
  button.append(label, meter);
  button.addEventListener("click", () => scope.act(component["action"], component));
  return button;
};

/** The host catalog the recorder posts, with a renderer for its one component. */
export const GAUGE_CATALOG: A2uiHostCatalog = { ...definition, renderers: { Gauge: renderGauge } };
