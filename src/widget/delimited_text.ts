import type { OfferedData } from "../a2ui/core/offered_data.js";

/** Text a spreadsheet may run as a formula: some of them pass over what is blank before the sign. */
const FORMULA = /^(?:[\t\r\n]|[\s\p{Cc}]*[=+\-@＝＋－＠])/u;

/** A signed number as text, with its separators, exponent, currency or percent sign, which runs nothing. */
const NUMBER = /^[+-] ?\p{Sc}? ?\d[\d.,\u00a0\u202f ]*(?:e[+-]?\d+)?[\p{Sc}%]?$/iu;

/**
 * Rows under a header, each value between `separator`s and each row ended as RFC 4180
 * has it, with a byte order mark first, so that Excel reads accents.
 *
 * The text comes from an agent or from other people's data, so text that a spreadsheet
 * could run is put behind an apostrophe. A number is left alone, one sent as text too.
 */
export function delimitedText({ columns, rows }: OfferedData, separator: string): string {
  const lines = [
    columns.map(({ label }) => label),
    ...rows.map((row) => columns.map(({ key }) => row[key])),
  ];
  return `\ufeff${lines.map((line) => `${line.map(cell).join(separator)}\r\n`).join("")}`;
}

function cell(value: unknown): string {
  if (typeof value !== "string") {
    return quoted(
      typeof value === "object" ? (value && JSON.stringify(value)) || "" : String(value ?? ""),
    );
  }
  return quoted(FORMULA.test(value) && !NUMBER.test(value) ? `'${value}` : value);
}

/** Quoted for a semicolon too: there an Excel that takes it for the separator could split a cell. */
function quoted(text: string): string {
  return /[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
