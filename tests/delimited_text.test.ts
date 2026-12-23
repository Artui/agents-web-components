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

/**
 * The cells that a spreadsheet set to semicolons makes of a written file: a quote opens a
 * quoted part only where a cell begins, and anywhere else it is text.
 */
const splitAtSemicolons = (file: string) =>
  [...file.slice(1).matchAll(/(?:"((?:[^"]|"")*)(?:"|$))?([^;\r\n]*)(?:\r\n|[;\r\n]|$)/gy)].map(
    ([, quoted = "", rest = ""]) => quoted.replaceAll('""', '"') + rest,
  );

/** The cells among these that such a spreadsheet would run. */
const formulas = (cells: readonly string[]) =>
  cells.filter((each) => /^[\s\p{Cc}]*[=+\-@＝＋－＠]/u.test(each));

/** A file with this under its second column's header, where a comma is no separator to the reader. */
const second = (value: unknown, label = "B") =>
  delimitedText(
    {
      title: "",
      columns: [
        { key: "a", label: "A" },
        { key: "b", label },
      ],
      rows: [{ a: "first", b: value }],
    },
    ",",
  );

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

  it.each<[string, unknown]>([
    ["after a semicolon", "x;=1+1;y"],
    ["on a line of its own", "x\n=1+1\ny"],
    ["after a CRLF", "x\r\n=1+1"],
    ["after a carriage return", "x\r+1+1"],
    ["after blanks", "x; \t\u00a0=1+1"],
    ["after blanks and a control character", "x\n \u0000@SUM(A1)"],
    ["after a second semicolon", "x;;＝1+1"],
    ["after a second line break", "x\n\n=1+1"],
    ["after a semicolon and a line break", "x;\r\n-1+2"],
    ["after a semicolon, behind a quote", 'x;"=1+1";y'],
    ["after a line break, behind a quote", 'x\n"=1+1"'],
    ["in an object, written as JSON", { note: "x;=1+1;y" }],
    ["in a list, written as JSON", ["x;=1+1;y"]],
  ])("gives no formula a cell of its own where the file is split at semicolons, %s", (_, value) => {
    const cells = splitAtSemicolons(second(value));
    // The value was split, so there was a cell for it to make.
    expect(cells.length).toBeGreaterThan(3);
    expect(formulas(cells)).toEqual([]);
  });

  it("does so in a header too", () => {
    const cells = splitAtSemicolons(second("y", "Total;=1+1"));
    expect(cells).toContain("'=1+1\"");
    expect(formulas(cells)).toEqual([]);
  });

  it.each(["note;", "note\n", "note\r\n", "-1\n"])(
    "begins no cell with the quote that closes a text: %j",
    (end) => {
      const columns = ["a", "b"].map((key) => ({ key, label: key }));
      const rows = [
        { a: "x", b: end },
        { a: -5, b: "0+SUM(A1:A9);" },
      ];
      const cells = splitAtSemicolons(delimitedText({ title: "", columns, rows }, ","));
      // `-5,"` begins the whole line in one cell, whose quote ends any formula.
      expect(formulas(cells).filter((each) => !each.startsWith('-5,"'))).toEqual([]);
    },
  );

  // Such a spreadsheet has the whole line in one cell, which begins with the sign.
  it.each<[string, unknown, unknown, string]>([
    ["text", -5, "0+SUM(A1:A9)", '-5,"0+SUM(A1:A9)"'],
    ["text with quotes", "-5", '&A1&"', '-5,"&A1&"""'],
    ["a number", " +5", 10, ' +5,"10"'],
    ["nothing", -5, null, "-5,"],
    ["text, but not after a number with no sign", 5, "0+A1", "5,0+A1"],
  ])("quotes %s in a row that begins with a signed number", (_, first, then, written) => {
    const columns = ["a", "b"].map((key) => ({ key, label: key }));
    const rows = [{ a: first, b: then }];
    expect(delimitedText({ title: "", columns, rows }, ",")).toBe(`\ufeffa,b\r\n${written}\r\n`);
  });

  it.each([
    ["a CRLF, after its line feed alone", "x\r\n=1", '"x\r\n\'=1"'],
    ["a second CRLF, each line", "x\r\n\r\n=1", "\"x\r\n'\r\n'=1\""],
    ["a quote, before it", 'x;"=1', '"x;\'""=1"'],
    ["a text that begins with a line break, at both places", "\n=1", "\"'\n'=1\""],
    ["a line of a longer text that is a list", "To do:\n- this", '"To do:\n\'- this"'],
  ])("puts the apostrophe inside the text for %s", (_, text, written) => {
    expect(cell(text)).toBe(written);
  });

  it.each([
    "one; two",
    "a;b=c; 5-5",
    "first line\nsecond - third\r\nfourth: me@example.com",
    'he said; "no"\n"yes" = so',
  ])("leaves a text with semicolons and line breaks as it was: %j", (text) => {
    expect(cell(text)).toBe(`"${text.replaceAll('"', '""')}"`);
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
    [" -5.00", " -5.00"],
    ["-5 ", "-5 "],
    ["\u00a0+5\u00a0", "\u00a0+5\u00a0"],
    ["\t-5", '"\t-5"'],
    ["\r\n-5\n", '"\r\n-5\n\'"'],
    [" -1,234.50 ", '" -1,234.50 "'],
  ])("leaves a number alone, sent as one or as text: %j", (value, written) => {
    expect(cell(value)).toBe(written);
  });

  it.each([" - ", " -5 EUR ", " -5-5", "\u0000-5"])(
    "still puts an apostrophe before what is no number with blanks around it: %j",
    (text) => {
      expect(cell(text)).toBe(`'${text}`);
    },
  );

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
