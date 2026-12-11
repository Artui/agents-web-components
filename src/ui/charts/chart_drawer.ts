import { type ChartSpec, renderChart } from "./chart_block.js";

/** The chat's chart drawing, once loaded. */
export interface ChartDrawer {
  readonly draw: (spec: ChartSpec) => HTMLDivElement | null;
}

/**
 * The chart renderer `<ag-ui-chat>` loads once charts are enabled: the one
 * module its chunk starts from. Its rules stay in the built-in sheet, because
 * a host may draw a chart with the root export from its own renderer.
 */
export function chartDrawer(): ChartDrawer {
  return { draw: renderChart };
}
