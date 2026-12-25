import type { ArgumentDisplay, ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import { fillUiString } from "../fill_ui_string.js";
import { argumentChoiceTitle } from "./argument_choice_title.js";
import type { PayloadStrings } from "./payload_strings.js";
import { prettifyToolName } from "./prettify_tool_name.js";

/** What a value drew as, stamped on its cell so the shadow CSS can mute the words it chose. */
type ValueKind = "text" | "boolean" | "empty" | "count" | "group" | "list";

/** How deep fields are opened, the payload's own being the first level; displays are read as deep. */
const MAX_LEVELS = 3;

/** How many lists inside lists are opened; a list stays at its own level. */
const MAX_LISTS = 3;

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

/** The decimal point `locale` writes between Western digits, or a full stop for one `Intl` refuses. */
function decimalSign(locale: string | undefined): string {
  try {
    return new Intl.NumberFormat(locale, { numberingSystem: "latn" })
      .formatToParts(1.5)
      .reduce((sign, part) => (part.type === "decimal" ? part.value : sign), ".");
  } catch {
    return ".";
  }
}

/** A number unrounded, as JavaScript writes it: any `Intl` digit limit would round some value. */
function writeExactNumber(value: number, locale: string | undefined): string {
  const digits = String(value);
  return Number.isInteger(value) ? digits : digits.replace(".", decimalSign(locale));
}

/**
 * The words for a value with nothing in it, or null for one that holds something; `exact` tells them
 * apart. Where nested values are counted and not `exact`, an empty list or object is a count too.
 */
function describeEmpty(value: unknown, { strings, exact, expand }: Drawing): string | null {
  if (value === null || value === undefined) {
    return strings.toolPayloadEmpty;
  }
  if (value === "") {
    return exact ? strings.toolPayloadEmptyText : strings.toolPayloadEmpty;
  }
  if (!isNested(value) || Object.keys(value).length > 0 || !(exact || expand)) {
    return null;
  }
  if (!exact) {
    return strings.toolPayloadEmpty;
  }
  return Array.isArray(value) ? strings.toolPayloadEmptyList : strings.toolPayloadEmptyObject;
}

/** The words and kind one value draws as: a scalar as itself, anything nested as a count of what it holds. */
function describeValue(value: unknown, drawing: Drawing): { text: string; kind: ValueKind } {
  const { strings, locale, written } = drawing;
  const empty = describeEmpty(value, drawing);
  if (empty !== null) {
    return { text: empty, kind: "empty" };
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
  if (isNested(value)) {
    const fields = Object.keys(value).length;
    return { text: strings.toolPayloadFields.replace("{count}", String(fields)), kind: "count" };
  }
  if (typeof value === "number") {
    const format = drawing.exact ? writeExactNumber : formatNumber;
    return { text: format(value, locale), kind: "text" };
  }
  return { text: written(String(value)), kind: "text" };
}

/** What a caller knows about the payload's keys beyond the payload itself. */
export interface PayloadDisplay {
  /** Per-key titles, formats, enum labels and hidden flags; only an arguments region has them. */
  readonly arguments?: ArgumentDisplays;
  /** The `Intl` locale dates and non-integers draw in; the browser's own when absent. */
  readonly locale?: string;
  /**
   * How a nested value draws: `count` (the default) as how much it holds,
   * `expand` as the labelled group or list itself.
   */
  readonly nested?: "count" | "expand";
  /**
   * For a card that asks about a call: a number is not rounded, a `date-time` argument has its
   * seconds, and an empty string, list and object each read as their own words, not as null does.
   */
  readonly exact?: boolean;
}

/** What every value of one payload is drawn with. */
interface Drawing {
  readonly strings: PayloadStrings;
  readonly locale: string | undefined;
  readonly expand: boolean;
  readonly exact: boolean;
  /** How a key or a string of the payload is written out. */
  readonly written: (text: string) => string;
}

/** Where a value sits: the level of the row it belongs to, and the lists around it in that row. */
interface Place {
  readonly level: number;
  readonly lists: number;
}

type Fields = Record<string, unknown>;

/** True for an object or an array, which a card opens or counts rather than writes out. */
function isNested(value: unknown): value is object {
  return value !== null && typeof value === "object";
}

/** An element with a class; its caller names the part, a literal so that a search finds it. */
function piece<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  return element;
}

/**
 * For each date `format` of JSON Schema, the whole string it formats, the day
 * captured, and its `Intl` options, with those an `exact` drawing adds. A date-only
 * value is a UTC calendar day.
 */
const DATE_FORMATS: ReadonlyMap<
  string,
  {
    readonly shape: RegExp;
    readonly options: Intl.DateTimeFormatOptions;
    readonly exact?: Intl.DateTimeFormatOptions;
  }
> = new Map([
  ["date", { shape: /^(\d{4}-\d{2}-\d{2})$/, options: { dateStyle: "medium", timeZone: "UTC" } }],
  [
    "date-time",
    {
      // Hours stop at 23, and the offset may be absent, as some servers send it.
      shape:
        /^(\d{4}-\d{2}-\d{2})[Tt ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:[Zz]|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/,
      options: { dateStyle: "medium", timeStyle: "short" },
      exact: { timeStyle: "medium" },
    },
  ],
]);

/** True for a `YYYY-MM-DD` day the calendar has; `Date` reads 31 February as a day in March. */
function isRealDay(day: string): boolean {
  const start = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(start.getTime()) && start.toISOString().startsWith(day);
}

/** A string in a date `format` drawn through `Intl`, or null for any value that is not one. */
function formatDate(value: unknown, format: string, { locale, exact }: Drawing): string | null {
  const date = DATE_FORMATS.get(format);
  if (date === undefined || typeof value !== "string") {
    return null;
  }
  const day = date.shape.exec(value)?.[1];
  if (day === undefined || !isRealDay(day)) {
    return null;
  }
  try {
    const options = exact ? { ...date.options, ...date.exact } : date.options;
    return new Intl.DateTimeFormat(locale, options).format(new Date(value));
  } catch {
    return null;
  }
}

/** The words a value draws as under its argument's display, or null to draw it as RENDER does. */
function describeArgument(
  value: unknown,
  display: ArgumentDisplay,
  drawing: Drawing,
): string | null {
  const label = argumentChoiceTitle(display, value);
  if (label !== undefined) {
    return label;
  }
  return display.format === undefined ? null : formatDate(value, display.format, drawing);
}

/**
 * A list's elements, or null for one drawn as a count: past the depth limits,
 * or with every element hidden. Plain values are a bulleted list; once any
 * element is nested, each is numbered under a heading ("1 of 3").
 */
function drawItems(
  values: readonly unknown[],
  display: ArgumentDisplay,
  place: Place,
  drawing: Drawing,
): HTMLElement | null {
  const tooDeep =
    place.level >= MAX_LEVELS && values.every((v) => isNested(v) && !Array.isArray(v));
  if (tooDeep || place.lists >= MAX_LISTS || display.hidden === true) {
    return null;
  }
  const inside = { level: place.level, lists: place.lists + 1 };
  const numbered = values.some(isNested);
  const list = piece(numbered ? "ol" : "ul", "tool-call-field-items");
  list.setAttribute("part", "tool-card-field-items");
  for (const [index, value] of values.entries()) {
    const item = piece("li", "tool-call-field-item");
    item.setAttribute("part", "tool-card-field-item");
    list.append(item);
    if (!numbered) {
      fillCell(item, value, display, inside, drawing);
      continue;
    }
    const heading = piece("div", "tool-call-field-item-label");
    heading.setAttribute("part", "tool-card-field-item-label");
    const ordinal = fillUiString(drawing.strings.toolPayloadItemOf, {
      index: index + 1,
      count: values.length,
    });
    heading.textContent = display.title === undefined ? ordinal : `${display.title} (${ordinal})`;
    const cell = piece("div", "tool-call-field-value");
    cell.setAttribute("part", "tool-card-field-value");
    fillCell(cell, value, display, inside, drawing);
    item.append(heading, cell);
  }
  return list;
}

/** An object's fields as a group, or null for one drawn as a count: too deep, or every field hidden. */
function drawGroup(
  value: object,
  displays: ArgumentDisplays | undefined,
  place: Place,
  drawing: Drawing,
): HTMLElement | null {
  if (place.level >= MAX_LEVELS) {
    return null;
  }
  const rows = drawRows(value as Fields, displays, place.level + 1, drawing);
  if (rows.length === 0) {
    return null;
  }
  const group = piece("dl", "tool-call-fields tool-call-field-group");
  group.setAttribute("part", "tool-card-field-group");
  group.append(...rows);
  return group;
}

/** Draw one value into its cell and stamp the kind; true when it took the cell's own block. */
function fillCell(
  cell: HTMLElement,
  value: unknown,
  display: ArgumentDisplay,
  place: Place,
  drawing: Drawing,
): boolean {
  if (drawing.expand && isNested(value) && Object.keys(value).length > 0) {
    const isList = Array.isArray(value);
    const block = isList
      ? drawItems(value, display.items ?? {}, place, drawing)
      : drawGroup(value, display.properties, place, drawing);
    if (block !== null) {
      cell.setAttribute("data-kind", (isList ? "list" : "group") satisfies ValueKind);
      cell.append(block);
      return !(block instanceof HTMLUListElement);
    }
  }
  const drawn = describeArgument(value, display, drawing);
  const { text, kind } =
    drawn === null ? describeValue(value, drawing) : { text: drawn, kind: "text" as const };
  cell.setAttribute("data-kind", kind);
  if (kind !== "text") {
    // The kind as a part too: `::part()` takes no attribute selector.
    const own = cell.getAttribute("part");
    cell.setAttribute("part", `${own} ${own}-${kind}`);
  }
  cell.textContent = text;
  return false;
}

/**
 * Each key's label: its title, else its prettified name. A label made from a key that is blank or
 * that another row also has gives way to the key as JSON writes it. A title stays as it is.
 */
function labelKeys(
  keys: readonly string[],
  displays: ArgumentDisplays | undefined,
  written: Drawing["written"],
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  const untitled = new Set<string>();
  for (const key of keys) {
    const title = displays?.get(key)?.title;
    if (title === undefined) {
      untitled.add(key);
    }
    labels.set(key, title ?? prettifyToolName(written(key)));
  }
  // Again after a change: another key can be spelled like the JSON one now reads.
  let changed = true;
  while (changed) {
    changed = false;
    const seen = new Set<string>();
    const shared = new Set<string>();
    for (const label of labels.values()) {
      (seen.has(label) ? shared : seen).add(label);
    }
    for (const key of untitled) {
      const label = labels.get(key) as string;
      if (label.trim() === "" || shared.has(label)) {
        labels.set(key, written(JSON.stringify(key)));
        untitled.delete(key);
        changed = true;
      }
    }
  }
  return labels;
}

/** One row per shown key of a record, at ``level``. */
function drawRows(
  value: Fields,
  displays: ArgumentDisplays | undefined,
  level: number,
  drawing: Drawing,
): HTMLElement[] {
  const rows: HTMLElement[] = [];
  const shown = Object.keys(value).filter((key) => displays?.get(key)?.hidden !== true);
  for (const [key, text] of labelKeys(shown, displays, drawing.written)) {
    const argument = displays?.get(key) ?? {};
    const entry = value[key];
    const row = piece("div", "tool-call-field");
    row.setAttribute("part", "tool-card-field");
    row.setAttribute("data-key", key);

    const label = piece("dt", "tool-call-field-label");
    label.setAttribute("part", "tool-card-field-label");
    label.textContent = text;

    const cell = piece("dd", "tool-call-field-value");
    cell.setAttribute("part", "tool-card-field-value");
    if (fillCell(cell, entry, argument, { level, lists: 0 }, drawing)) {
      row.classList.add("tool-call-field--nested");
    }

    row.append(label, cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Draw a tool payload as a label/value list a person can read, or return null
 * when it is not a record with at least one key, so the caller keeps its text.
 *
 * A non-integer number draws through `Intl` in `display.locale`, at most two
 * fraction digits, unless `display.exact` leaves it unrounded; an integer draws as
 * sent. Keys are labelled by the rule {@link prettifyToolName} applies to a tool's
 * name; where that leaves a label blank, or the same as another in its object, the
 * key is written as JSON writes it. Every word lands as a text node, so a key or value that looks like markup
 * is shown as written and never parsed.
 *
 * A nested object or array draws as a count, unless `display.nested` is
 * `expand`: then an object is a labelled group, a list of plain values a list,
 * a list of anything else numbered, and an empty one the empty marker (under
 * `display.exact`, its own words), to three levels of fields and three lists
 * deep, with the count below them.
 *
 * With `display.arguments`, a key's title replaces its prettified label, an
 * enum constant draws as its label, a string that is wholly a real `date` or
 * `date-time` draws through `Intl`, and a hidden key is left out (the raw view keeps it), so a
 * payload whose every key is hidden draws as an empty list, not as raw text. A
 * nested value with nothing left to show draws as its count.
 *
 * `written` rewrites each key before it is labelled, a key written as JSON, and each
 * string value, for a caller that spells out characters a person cannot see.
 */
export function renderReadablePayload(
  value: unknown,
  strings: PayloadStrings,
  display: PayloadDisplay = {},
  written: (text: string) => string = (text) => text,
): HTMLElement | null {
  if (!isNested(value) || Array.isArray(value) || Object.keys(value).length === 0) {
    return null;
  }
  const list = piece("dl", "tool-call-fields");
  list.setAttribute("part", "tool-card-fields");
  list.append(
    ...drawRows(value as Fields, display.arguments, 1, {
      strings,
      locale: display.locale,
      expand: display.nested === "expand",
      exact: display.exact === true,
      written,
    }),
  );
  return list;
}
