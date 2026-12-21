import { describe, expect, it } from "vitest";
import { A2UI_STYLES } from "../src/a2ui/a2ui_styles.js";
import { CORE_STYLES } from "../src/a2ui/core/core_styles.js";
import { CHART_COMPONENT_STYLES } from "../src/a2ui/display/chart_component_styles.js";
import { DISPLAY_STYLES } from "../src/a2ui/display/display_styles.js";
import { INPUT_STYLES } from "../src/a2ui/inputs/input_styles.js";
import { CHART_STYLES } from "../src/ui/charts/chart_styles.js";
import { composeStyles } from "../src/ui/styles.js";
import { WIDGET_STYLES } from "../src/widget/widget_styles.js";

describe("A2UI_STYLES", () => {
  it("joins the core, display, chart component and input styles in that order", () => {
    expect(A2UI_STYLES).toBe(
      [CORE_STYLES, DISPLAY_STYLES, CHART_COMPONENT_STYLES, INPUT_STYLES].join("\n"),
    );
  });

  it("leaves the rules inside a chart to the element's sheet, each of which has them once", () => {
    const copies = (sheet: string) => sheet.split(CHART_STYLES).length - 1;
    expect([A2UI_STYLES, composeStyles(), WIDGET_STYLES].map(copies)).toEqual([0, 1, 1]);
  });

  it("reads no public token, only the private aliases", () => {
    expect(A2UI_STYLES).not.toMatch(/var\(--ag-ui-/);
  });
});
