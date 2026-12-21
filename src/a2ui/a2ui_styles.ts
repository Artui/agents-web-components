import { CORE_STYLES } from "./core/core_styles.js";
import { CHART_COMPONENT_STYLES } from "./display/chart_component_styles.js";
import { DISPLAY_STYLES } from "./display/display_styles.js";
import { INPUT_STYLES } from "./inputs/input_styles.js";

/**
 * Every a2ui rule, in cascade order. Each surface node carries it in a
 * `<style>` of its own: this entry is loaded beside the element, not inside
 * it, so it cannot join the element's sheet, and `extraStyles` is the host's.
 *
 * Not in it: the rules inside a chart (`CHART_STYLES`), which a chat's sheet has
 * and the widget's adds beside this one.
 */
export const A2UI_STYLES: string = [
  CORE_STYLES,
  DISPLAY_STYLES,
  CHART_COMPONENT_STYLES,
  INPUT_STYLES,
].join("\n");
