import type { ArgumentDisplay, ArgumentDisplays } from "../../tools/parse_argument_displays.js";
import { nameState } from "../name_state.js";
import { labelKeys } from "../progress/label_keys.js";
import type { UiStrings } from "../ui_strings.js";
import { escapeUnseen } from "./escape_unseen.js";

/** What a field now holds, or null when it holds nothing its argument can take. */
type FieldRead = { readonly value: unknown } | null;

/** One argument's control, the kind stamped on its row, and how to read it back. */
interface Field {
  readonly kind: "text" | "number" | "checkbox" | "select" | "date";
  readonly control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  readonly read: () => FieldRead;
}

/** A field in a form, with its label and what it showed before anyone touched it. */
interface Entry {
  readonly field: Field;
  readonly label: string;
  readonly shown: string;
}

/** What the form read: the edited arguments, or the first field that refused. */
export type ApprovalFieldsRead =
  | { readonly args: Record<string, unknown> }
  | { readonly invalid: string; readonly control: HTMLElement };

/** A form over a call's arguments, built by {@link buildApprovalFields}. */
export interface ApprovalFields {
  readonly root: HTMLElement;
  /** Focus the first field. */
  readonly focus: () => void;
  /** The arguments as the fields now say, in the call's key order; marks a refusing field invalid. */
  readonly read: () => ApprovalFieldsRead;
  /** The same arguments, unmarked; what a refusing field cannot read is as it came. */
  readonly now: () => Record<string, unknown>;
  /** How many of the call's arguments are hidden, and so have no field. */
  readonly notShown: number;
  /** The field of `key` if the person has changed it, for a form built over this one to keep. */
  readonly edited: (key: string) => Entry | undefined;
}

const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** True for a `YYYY-MM-DD` string naming a real day, the only value a date input keeps as given. */
function isCalendarDay(value: string): boolean {
  if (!CALENDAR_DAY.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function input(type: string): HTMLInputElement {
  const control = document.createElement("input");
  control.type = type;
  return control;
}

/** A text field, a text area for a string with a line break; a null value shows empty. */
function textField(value: string | null): Field {
  const multiline = value?.includes("\n") === true;
  const control = multiline ? document.createElement("textarea") : input("text");
  control.value = value ?? "";
  return { kind: "text", control, read: () => ({ value: control.value }) };
}

/** What a control shows, compared before and after to tell an edited field from one left alone. */
function stateOf(control: Field["control"]): string {
  return control instanceof HTMLInputElement && control.type === "checkbox"
    ? String(control.checked)
    : control.value;
}

/** Mark whether `control` refuses what it holds, for a screen reader and by a part for a page's CSS. */
function markInvalid(control: Field["control"], invalid: boolean): void {
  if (invalid) {
    control.setAttribute("aria-invalid", "true");
  } else {
    control.removeAttribute("aria-invalid");
  }
  nameState(control, "approval-field-input-invalid", invalid);
}

/** A number field; empty or unreadable text refuses rather than sending zero. */
function numberField(value: number): Field {
  const control = input("number");
  control.step = "any";
  control.value = String(value);
  return {
    kind: "number",
    control,
    read: () => {
      const text = control.value.trim();
      const parsed = Number(text);
      return text === "" || !Number.isFinite(parsed) ? null : { value: parsed };
    },
  };
}

function checkboxField(value: boolean): Field {
  const control = input("checkbox");
  control.checked = value;
  return { kind: "checkbox", control, read: () => ({ value: control.checked }) };
}

/** A date field over a calendar day; emptied, it refuses, since the call had a day. */
function dateField(value: string): Field {
  const control = input("date");
  control.value = value;
  return {
    kind: "date",
    control,
    read: () => (control.value === "" ? null : { value: control.value }),
  };
}

/**
 * A select over an argument's choices, each drawn as its title and read back
 * as its constant. A null value not among them gets a first, empty choice that
 * reads back null.
 */
function selectField(
  choices: NonNullable<ArgumentDisplay["choices"]>,
  value: unknown,
  strings: UiStrings,
): Field {
  const control = document.createElement("select");
  const consts: unknown[] = [];
  const add = (text: string, constant: unknown): void => {
    const option = document.createElement("option");
    option.value = String(consts.length);
    option.textContent = text;
    consts.push(constant);
    control.append(option);
  };
  if (!choices.some((choice) => choice.const === value)) {
    add(strings.toolPayloadEmpty, null);
  }
  for (const choice of choices) {
    add(choice.title ?? String(choice.const), choice.const);
  }
  control.selectedIndex = consts.indexOf(value);
  return { kind: "select", control, read: () => ({ value: consts[control.selectedIndex] }) };
}

/**
 * The field one argument edits in, or null for one no field holds: a nested
 * value, and a null where the display describes an object or a list, since a
 * text field would send typed text in its place.
 */
function fieldFor(value: unknown, display: ArgumentDisplay, strings: UiStrings): Field | null {
  if (value !== null && typeof value === "object") {
    return null;
  }
  const { choices } = display;
  if (choices !== undefined && (value === null || choices.some((c) => c.const === value))) {
    return selectField(choices, value, strings);
  }
  if (value === null && (display.properties !== undefined || display.items !== undefined)) {
    return null;
  }
  if (typeof value === "boolean") {
    return checkboxField(value);
  }
  if (typeof value === "number") {
    return numberField(value);
  }
  if (typeof value === "string" && display.format === "date" && isCalendarDay(value)) {
    return dateField(value);
  }
  return textField(typeof value === "string" ? value : null);
}

/**
 * Build a form over a call's flat arguments from their projection, or return
 * null when a shown argument is nested, or null and described as nested, or
 * none is shown, so the caller keeps the JSON field.
 *
 * The control follows the value, since the projection carries no type: a
 * boolean is a checkbox, a number a number field, a constant among the
 * argument's choices a select over their titles, a calendar day under a `date`
 * format a date field, anything else text. A hidden argument gets no field, and
 * a field left alone, reads back as it came. Every label and choice lands as a text node.
 *
 * Over a `previous` form, a field the person changed moves here with its control, under
 * the new label. Ask that form to build only what builds without it, or it loses controls.
 */
export function buildApprovalFields(
  args: Record<string, unknown>,
  displays: ArgumentDisplays | undefined,
  strings: UiStrings,
  previous?: ApprovalFields,
): ApprovalFields | null {
  if (displays === undefined) {
    return null;
  }
  const root = document.createElement("div");
  root.className = "approval-fields";
  root.setAttribute("part", "approval-fields");
  const fields = new Map<string, Entry>();
  const keys = Object.keys(args).filter((key) => displays.get(key)?.hidden !== true);
  for (const [key, label] of labelKeys(keys, displays, escapeUnseen)) {
    const value = args[key];
    const display = displays.get(key) ?? {};
    const kept = previous?.edited(key);
    const field = kept?.field ?? fieldFor(value, display, strings);
    if (field === null) {
      return null;
    }
    const row = document.createElement("label");
    row.className = "approval-field";
    row.setAttribute("part", `approval-field approval-field-kind-${field.kind}`);
    row.setAttribute("data-key", key);
    row.setAttribute("data-kind", field.kind);
    const text = document.createElement("span");
    text.className = "approval-field-label";
    text.setAttribute("part", "approval-field-label");
    text.textContent = label;
    field.control.classList.add("approval-field-input");
    // Added rather than set: a control kept from `previous` may be named invalid.
    nameState(field.control, "approval-field-input", true);
    row.append(text, field.control);
    root.append(row);
    fields.set(key, { field, label, shown: kept?.shown ?? stateOf(field.control) });
  }
  const [first] = fields.values();
  if (first === undefined) {
    return null;
  }
  const now = (): Record<string, unknown> => {
    const out = Object.entries(args).map(([key, value]): [string, unknown] => {
      const entry = fields.get(key);
      // A field left alone sends its value as it came: an engine may have
      // normalised the text it shows (line breaks), and that is not an edit.
      const read =
        entry === undefined || stateOf(entry.field.control) === entry.shown
          ? null
          : entry.field.read();
      return [key, read === null ? value : read.value];
    });
    // Built from entries, so an own "__proto__" key stays a key rather than a prototype.
    return Object.fromEntries(out);
  };
  return {
    root,
    now,
    notShown: Object.keys(args).length - keys.length,
    focus: () => first.field.control.focus(),
    edited: (key) => {
      const entry = fields.get(key);
      return entry !== undefined && stateOf(entry.field.control) !== entry.shown
        ? entry
        : undefined;
    },
    read: () => {
      for (const { field } of fields.values()) {
        markInvalid(field.control, false);
      }
      for (const { field, label, shown } of fields.values()) {
        if (stateOf(field.control) !== shown && field.read() === null) {
          markInvalid(field.control, true);
          return { invalid: label, control: field.control };
        }
      }
      return { args: now() };
    },
  };
}
