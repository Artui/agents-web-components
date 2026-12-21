/**
 * How a Chart sits among the components around it. What is drawn inside it has
 * the rules of any chart, CHART_STYLES, which the chat's own sheet already holds
 * and the widget's sheet adds: a surface in the chat must not bring them again.
 */
export const CHART_COMPONENT_STYLES: string = `
/* As wide as a chart gets whatever the alignment around it, and never wider than its column. */
[part~="a2ui-chart"] {
  width: 100%;
  max-width: var(--_chart-max-width);
  overflow-wrap: anywhere;
}
/* Side by side while each has the width its labels need, under each other from there on.
   Alone in its rule, as the buttons' one is: a browser without :has() drops it. */
[part~="a2ui-row"]:has(> [part~="a2ui-chart"]) { flex-wrap: wrap; }
[part~="a2ui-row"] > [part~="a2ui-chart"] { flex: 1 1 220px; }
`;
