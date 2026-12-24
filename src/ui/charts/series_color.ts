// Read from the theme's palette rather than a fixed ramp. The private alias
// reads the host's --ag-ui-chart-N first (see token_styles), so a host's
// colour wins over any theme's, and a theme can still supply its own.
const SERIES_COLORS: readonly string[] = [
  "var(--_chart-1)",
  "var(--_chart-2)",
  "var(--_chart-3)",
  "var(--_chart-4)",
  "var(--_chart-5)",
  "var(--_chart-6)",
];

/** The colour for series `index`, wrapping when there are more series than colours. */
export function seriesColor(index: number): string {
  // Cast rather than a `??` fallback: the modulo guarantees a hit, so a
  // fallback would be a branch no test could ever reach.
  return SERIES_COLORS[index % SERIES_COLORS.length] as string;
}
