import type { ResultDisplay } from "../../tools/parse_result_display.js";
import type { UiStrings } from "../ui_strings.js";
import { type PayloadDisplay, renderReadablePayload } from "./readable_payload.js";

/** The role a field names a row by; its value becomes the row's title. */
const LABEL_ROLE = "label";
/** The role of an opaque identifier: passed to other tools, never read out. */
const HANDLE_ROLE = "handle";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** The readable list's display for `locale`, empty when there is none. */
function inLocale(locale: string | undefined): PayloadDisplay {
  return locale === undefined ? {} : { locale };
}

/** One field's role and kind, read only off the map's own keys. */
function fieldOf(display: ResultDisplay, key: string): { role: string; kind?: string } | undefined {
  return Object.hasOwn(display.fields, key) ? display.fields[key] : undefined;
}

/** One row: its label as the title, then every other non-handle field, kinded ones first. */
function renderRow(
  row: Record<string, unknown>,
  display: ResultDisplay,
  strings: UiStrings,
  locale: string | undefined,
): HTMLDivElement {
  const element = document.createElement("div");
  element.className = "tool-call-row";
  element.setAttribute("part", "tool-card-row");
  const kinded: [string, unknown][] = [];
  const plain: [string, unknown][] = [];
  let title: string | null = null;
  for (const [key, value] of Object.entries(row)) {
    const field = fieldOf(display, key);
    if (field?.role === HANDLE_ROLE) {
      continue;
    }
    if (field?.role === LABEL_ROLE && title === null) {
      title = value === null || value === undefined ? "" : String(value);
      continue;
    }
    (field?.kind === undefined ? plain : kinded).push([key, value]);
  }
  if (title !== null && title !== "") {
    const heading = document.createElement("div");
    heading.className = "tool-call-row-title";
    heading.setAttribute("part", "tool-card-row-title");
    heading.textContent = title;
    element.append(heading);
  }
  const ordered = [...kinded, ...plain];
  const list = renderReadablePayload(Object.fromEntries(ordered), strings, inLocale(locale));
  if (list !== null) {
    // The list draws one child per entry, in order: no display means no key is skipped.
    ordered.forEach(([key], index) => {
      const kind = fieldOf(display, key)?.kind;
      if (kind !== undefined) {
        (list.children[index] as Element).setAttribute("data-kind", kind);
      }
    });
    element.append(list);
  }
  return element;
}

/**
 * Draw a tool result as titled rows from the catalog's `result` roles, or return
 * null when the payload is not the shape the roles describe, so the caller keeps
 * its readable list.
 *
 * Each object under `display.rows` (or the payload itself, when `rows` is absent)
 * is one row, titled by its label field; handles are left out; every other field
 * is a label/value pair as the readable list draws it, kinded ones first and
 * stamped `data-kind`. Roles drive layout only: a value is shown as sent. The
 * payload's other keys (a page's `page`, `hasNext`) follow as the readable list.
 */
export function renderResultRows(
  value: unknown,
  display: ResultDisplay,
  strings: UiStrings,
  locale?: string,
): HTMLElement | null {
  if (!isRecord(value)) {
    return null;
  }
  let rows: unknown[] = [value];
  let envelope: Record<string, unknown> = {};
  if (display.rows !== undefined) {
    const { [display.rows]: listed, ...rest } = value;
    if (!Array.isArray(listed)) {
      return null;
    }
    rows = listed;
    envelope = rest;
  }
  if (rows.length === 0 || !rows.every(isRecord)) {
    return null;
  }
  const region = document.createElement("div");
  region.className = "tool-call-rows";
  region.setAttribute("part", "tool-card-rows");
  for (const row of rows) {
    region.append(renderRow(row, display, strings, locale));
  }
  const rest = renderReadablePayload(envelope, strings, inLocale(locale));
  if (rest !== null) {
    region.append(rest);
  }
  return region;
}
