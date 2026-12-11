import type { LazyStyles } from "../styles.js";
import { type ChartSpec, renderChart } from "./chart_block.js";
import { CHART_STYLES } from "./chart_styles.js";

/** The chat's chart drawing, once loaded: the renderer and the sheet slot it fills. */
export interface ChartDrawer {
  readonly draw: (spec: ChartSpec) => HTMLDivElement | null;
  readonly styles: LazyStyles;
}

/**
 * The chart drawing `<ag-ui-chat>` loads once charts are enabled: the one
 * module its chunk starts from, so the renderer and its rules arrive together.
 */
export function chartDrawer(): ChartDrawer {
  return { draw: renderChart, styles: { charts: CHART_STYLES } };
}
