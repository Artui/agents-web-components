import type { OfferedData } from "../a2ui/core/offered_data.js";

/** The blanks and the sign that a formula begins with: some spreadsheets pass over what is blank. */
const SIGN = "[\\s\\p{Cc}]*[=+\\-@＝＋－＠]";

/** Text a spreadsheet may run as a formula. */
const FORMULA = new RegExp(`^(?:[\\t\\r\\n]|${SIGN})`, "u");

/**
 * A semicolon or line break inside a text, with what could be a formula behind it: an Excel
 * set to semicolons begins a cell there, and drops a quote that the cell begins with.
 */
const INNER_FORMULA = new RegExp(`(\\r\\n|[;\\r\\n])(?="?${SIGN})`, "gu");

/** A signed number as text, with its separators, exponent, currency or percent sign, which runs nothing. */
const NUMBER = /^[+-] ?\p{Sc}? ?\d[\d.,\u00a0\u202f ]*(?:e[+-]?\d+)?[\p{Sc}%]?$/iu;

/**
 * Rows under a header, each value between `separator`s and each row ended as RFC 4180
 * has it, with a byte order mark first, so that Excel reads accents.
 *
 * The text comes from an agent or from other people's data, so text that a spreadsheet
 * could run is put behind an apostrophe, at its start and after a semicolon or line break
 * inside it. A number is left alone, one sent as text too.
 */
export function delimitedText({ columns, rows }: OfferedData, separator: string): string {
  const lines = [
    columns.map(({ label }) => label),
    ...rows.map((row) => columns.map(({ key }) => row[key])),
  ];
  return `\ufeff${lines.map((line) => `${written(line).join(separator)}\r\n`).join("")}`;
}

/**
 * The cells of a line. An Excel set to semicolons has a line with none in one cell: where
 * that begins with a signed number, what follows is quoted, or it could complete a formula.
 */
function written(line: readonly unknown[]): string[] {
  // A split that ends a text would leave the quote that closes it to begin a cell.
  const texts = line.map((value) => textOf(value).replace(/[;\r\n]$/, "$&'"));
  const signed = /^\s*[+-]/.test(texts[0] as string);
  return texts.map((text, at) => quoted(text, signed && at > 0 && text !== ""));
}

/** A value as text that no spreadsheet runs. */
function textOf(value: unknown): string {
  if (typeof value !== "string") {
    return guarded(
      typeof value === "object" ? (value && JSON.stringify(value)) || "" : String(value ?? ""),
    );
  }
  if (NUMBER.test(value.trim())) {
    return value;
  }
  return guarded(FORMULA.test(value) ? `'${value}` : value);
}

/** With an apostrophe wherever a spreadsheet could begin a formula in the middle of the text. */
function guarded(text: string): string {
  return text.replace(INNER_FORMULA, "$1'");
}

/** Quoted for a semicolon too: there an Excel that takes it for the separator could split a cell. */
function quoted(text: string, always: boolean): string {
  return always || /[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
