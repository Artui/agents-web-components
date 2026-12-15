import { WIDGET_INCLUDES } from "../../constants.js";
import type { WidgetInclude } from "./widget_reference.js";

/** `value` as one of the things a reference includes, or `both` when it is none of them. */
export function includeOf(value: string | null): WidgetInclude {
  return WIDGET_INCLUDES.find((include) => include === value) ?? "both";
}
