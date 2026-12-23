import { describe, expect, it } from "vitest";
import type { OfferedData } from "../src/a2ui/core/offered_data.js";
import { delimitedText } from "../src/widget/delimited_text.js";

/** One value on its own in a CSV cell, with what is around it taken off. */
const cell = (value: unknown, separator = ",") => {
  const data: OfferedData = {
    title: "",
    columns: [{ key: "v", label: "V" }],
    rows: [{ v: value }],
  };
  const text = delimitedText(data, separator);
  expect(text.startsWith("\ufeffV\r\n")).toBe(true);
  expect(text.endsWith("\r\n")).toBe(true);
  return text.slice("\ufeffV\r\n".length, -"\r\n".length);
};

describe("delimitedText", () => {
  it("writes the columns in their order, an empty cell for a key a row lacks, and no other field", () => {
    const data: OfferedData = {
      title: "Months",
      columns: [
        { key: "total", label: "Total" },
        { key: "month", label: "Mês" },
      ],
      rows: [{ month: "Março", total: 5, id: "secret" }, { month: "Abril" }, {}],
    };
    expect(delimitedText(data, ",")).toBe("\ufeffTotal,Mês\r\n5,Março\r\n,Abril\r\n,\r\n");
    expect(delimitedText(data, "\t")).toBe("\ufeffTotal\tMês\r\n5\tMarço\r\n\tAbril\r\n\t\r\n");
  });

  it.each([
    ["a comma", "Brook, Sons", '"Brook, Sons"'],
    ["a tab", "a\tb", '"a\tb"'],
    ["a semicolon, which some spreadsheets split at", "a;b", '"a;b"'],
    ["quotes, doubled", 'the "big" one', '"the ""big"" one"'],
    ["a line break", "one\ntwo", '"one\ntwo"'],
    ["a carriage return", "one\rtwo", '"one\rtwo"'],
    ["nothing of the kind", "São João 'x'", "São João 'x'"],
  ])("quotes text with %s", (_, text, written) => {
    expect([cell(text), cell(text, "\t")]).toEqual([written, written]);
  });

  it.each([
    "=1+1",
    "+cmd",
    "-1+2",
    "-2+3+cmd|' /C calc'!A0",
    "@SUM(A1)",
    " =1+1",
    "\u0000=1+1",
    "＝1+1",
    "-",
    "-5-5",
    "-A1",
    "+1*2",
  ])("puts text a spreadsheet could run behind an apostrophe: %j", (text) => {
    expect(cell(text)).toBe(`'${text}`);
  });

  it("does so inside the quotes, for text that begins with a tab or a line break too, and in a header", () => {
    expect(cell('=HYPERLINK("x","y")')).toBe('"\'=HYPERLINK(""x"",""y"")"');
    expect(cell("\t1")).toBe('"\'\t1"');
    expect(cell("\r1")).toBe('"\'\r1"');
    expect(cell("\n1")).toBe('"\'\n1"');
    const data = { title: "", columns: [{ key: "a", label: "=A1" }], rows: [] };
    expect(delimitedText(data, ",")).toBe("\ufeff'=A1\r\n");
  });

  it.each<[unknown, string]>([
    [-5, "-5"],
    [-0.25, "-0.25"],
    [1e21, "1e+21"],
    ["-5", "-5"],
    ["+5", "+5"],
    ["-12.50", "-12.50"],
    ["-1.5e-7", "-1.5e-7"],
    ["-1,234.50", '"-1,234.50"'],
    ["-1 234,50 €", '"-1 234,50 €"'],
    ["-$12.50", "-$12.50"],
    ["-3%", "-3%"],
  ])("leaves a number alone, sent as one or as text: %j", (value, written) => {
    expect(cell(value)).toBe(written);
  });

  it.each<[unknown, string]>([
    [null, ""],
    [undefined, ""],
    [0, "0"],
    [false, "false"],
    ["", ""],
    [{ a: 1 }, '"{""a"":1}"'],
    [["=1"], '"[""=1""]"'],
  ])("writes %j as text", (value, written) => {
    expect(
      cell(value)
        .replace(/^\[/, '"[')
        .replace(/([^"])\]$/, '$1]"'),
    ).toBe(written);
  });
});
