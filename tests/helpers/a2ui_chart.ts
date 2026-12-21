import { type A2uiHostCatalog, chartComponent } from "../../src/a2ui.js";
import definition from "../fixtures/a2ui_chart_catalog.json" with { type: "json" };

/** A host's catalog of the Chart component alone, under the id the recorder posts. */
export const CHART_CATALOG: A2uiHostCatalog = {
  catalogId: definition.catalogId,
  ...chartComponent(),
};
