import type { UiStrings } from "../ui_strings.js";
import { prettifyToolName } from "./prettify_tool_name.js";

/** What a value drew as, stamped on its cell so the shadow CSS can mute the words it chose. */
type ValueKind = "text" | "boolean" | "empty" | "count";

/** The words and kind one value draws as: a scalar as itself, anything nested as a count. */
function describeValue(value: unknown, strings: UiStrings): { text: string; kind: ValueKind } {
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
  return { text: String(value), kind: "text" };
}

/**
 * Draw a tool payload as a label/value list a person can read, or return null
 * when it is not a record with at least one key, so the caller keeps its text.
 *
 * Only the top level is listed: a nested object or array is summarised as a
 * count, since a tree of lists inside a card is the wall of JSON again in
 * another shape. Keys are labelled by the rule {@link prettifyToolName} applies
 * to a tool's name. Every word lands as a text node, so a key or value that
 * looks like markup is shown as written and never parsed.
 */
export function renderReadablePayload(value: unknown, strings: UiStrings): HTMLElement | null {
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
    const row = document.createElement("div");
    row.className = "tool-call-field";
    row.setAttribute("part", "tool-card-field");
    row.setAttribute("data-key", key);

    const label = document.createElement("dt");
    label.className = "tool-call-field-label";
    label.setAttribute("part", "tool-card-field-label");
    label.textContent = prettifyToolName(key);

    const { text, kind } = describeValue(entry, strings);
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
