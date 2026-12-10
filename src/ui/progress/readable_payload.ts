import type { ArgumentDisplay, ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import type { UiStrings } from "../ui_strings.js";
import { argumentChoiceTitle } from "./argument_choice_title.js";
import { prettifyToolName } from "./prettify_tool_name.js";

/** What a value drew as, stamped on its cell so the shadow CSS can mute the words it chose. */
type ValueKind = "text" | "boolean" | "empty" | "count";

/** A non-integer in `locale` with at most two fraction digits and no grouping; any other number as sent. */
function formatNumber(value: number, locale: string | undefined): string {
  if (Number.isInteger(value) || !Number.isFinite(value)) {
    return String(value);
  }
  try {
    const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false });
    const drawn = format.format(value);
    return drawn === format.format(-0) ? format.format(0) : drawn;
  } catch {
    return String(value);
  }
}

/** The words and kind one value draws as: a scalar as itself, anything nested as a count. */
function describeValue(
  value: unknown,
  strings: UiStrings,
  locale: string | undefined,
): { text: string; kind: ValueKind } {
  if (value === null || value === undefined || value === "") {
    return { text: strings.toolPayloadEmpty, kind: "empty" };
  }
  if (typeof value === "boolean") {
    return { text: value ? strings.toolPayloadYes : strings.toolPayloadNo, kind: "boolean" };
  }
  if (Array.isArray(value)) {
    return {
      text: strings.toolPayloadItems.replace("{count}", String(value.length)),
      kind: "count",
    };
  }
  if (typeof value === "object") {
    const fields = Object.keys(value).length;
    return { text: strings.toolPayloadFields.replace("{count}", String(fields)), kind: "count" };
  }
  if (typeof value === "number") {
    return { text: formatNumber(value, locale), kind: "text" };
  }
  return { text: String(value), kind: "text" };
}

/** What a caller knows about the payload's keys beyond the payload itself. */
export interface PayloadDisplay {
  /** Per-key titles, formats, enum labels and hidden flags; only an arguments region has them. */
  readonly arguments?: ArgumentDisplays;
  /** The `Intl` locale dates and non-integers draw in; the browser's own when absent. */
  readonly locale?: string;
}

/** The `Intl` options a JSON Schema `format` draws with; a date-only value is a UTC calendar day. */
const DATE_FORMATS: ReadonlyMap<string, Intl.DateTimeFormatOptions> = new Map([
  ["date", { dateStyle: "medium", timeZone: "UTC" }],
  ["date-time", { dateStyle: "medium", timeStyle: "short" }],
]);

/** A string in a date `format` drawn through `Intl`, or null for any value that is not one. */
function formatDate(value: unknown, format: string, locale: string | undefined): string | null {
  const options = DATE_FORMATS.get(format);
  if (options === undefined || typeof value !== "string") {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return null;
  }
}

/** The words a value draws as under its argument's display, or null to draw it as RENDER does. */
function describeArgument(
  value: unknown,
  display: ArgumentDisplay,
  locale: string | undefined,
): string | null {
  const label = argumentChoiceTitle(display, value);
  if (label !== undefined) {
    return label;
  }
  return display.format === undefined ? null : formatDate(value, display.format, locale);
}

/**
 * Draw a tool payload as a label/value list a person can read, or return null
 * when it is not a record with at least one key, so the caller keeps its text.
 *
 * A non-integer number draws through `Intl` in `display.locale`, at most two
 * fraction digits; an integer draws as sent. Only the top level is listed: a nested object or array is summarised as a
 * count, since a tree of lists inside a card is the wall of JSON again in
 * another shape. Keys are labelled by the rule {@link prettifyToolName} applies
 * to a tool's name. Every word lands as a text node, so a key or value that
 * looks like markup is shown as written and never parsed.
 *
 * With `display.arguments`, a key's title replaces its prettified label, an
 * enum constant draws as its label, a `date` or `date-time` string draws
 * through `Intl`, and a hidden key is left out (the raw view keeps it), so a
 * payload whose every key is hidden draws as an empty list, not as raw text.
 */
export function renderReadablePayload(
  value: unknown,
  strings: UiStrings,
  display: PayloadDisplay = {},
): HTMLElement | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const entries = Object.entries(value);
  if (entries.length === 0) {
    return null;
  }
  const list = document.createElement("dl");
  list.className = "tool-call-fields";
  list.setAttribute("part", "tool-card-fields");
  for (const [key, entry] of entries) {
    const argument = display.arguments?.get(key) ?? {};
    if (argument.hidden === true) {
      continue;
    }
    const row = document.createElement("div");
    row.className = "tool-call-field";
    row.setAttribute("part", "tool-card-field");
    row.setAttribute("data-key", key);

    const label = document.createElement("dt");
    label.className = "tool-call-field-label";
    label.setAttribute("part", "tool-card-field-label");
    label.textContent = argument.title ?? prettifyToolName(key);

    const drawn = describeArgument(entry, argument, display.locale);
    const { text, kind } =
      drawn === null
        ? describeValue(entry, strings, display.locale)
        : { text: drawn, kind: "text" as const };
    const cell = document.createElement("dd");
    cell.className = "tool-call-field-value";
    cell.setAttribute("part", "tool-card-field-value");
    cell.setAttribute("data-kind", kind);
    cell.textContent = text;

    row.append(label, cell);
    list.append(row);
  }
  return list;
}
