import { describe, expect, it } from "vitest";
import { parseArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import { type PayloadDisplay, renderReadablePayload } from "../src/ui/progress/readable_payload.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import fixture from "./fixtures/tool_arguments.json";

const ARGS = {
  due_date: "2026-12-02",
  status: "open",
  customer_ref: "C-9",
  mode: "fast",
  trace_id: "t-123",
  reminder_at: "2026-12-02T09:30:00Z",
  follow_up: null,
  query: "late",
};

/** Label to value text for each row the list draws, in order. */
function rows(list: HTMLElement | null): [string, string][] {
  return [...(list?.querySelectorAll(".tool-call-field") ?? [])].map((row) => [
    row.querySelector("dt")?.textContent ?? "",
    row.querySelector("dd")?.textContent ?? "",
  ]);
}

function draw(value: unknown, properties: unknown, locale = "en-GB"): HTMLElement | null {
  const display = parseArgumentDisplays(properties);
  return renderReadablePayload(value, DEFAULT_UI_STRINGS, {
    ...(display === undefined ? {} : { arguments: display }),
    locale,
  });
}

describe("renderReadablePayload with argument displays", () => {
  it("draws the recorded catalog projection: titles, labels, dates, hidden left out", () => {
    const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
    const moment = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });
    expect(rows(draw(ARGS, fixture.catalog[0]?.arguments))).toEqual([
      ["Due date", day.format(new Date("2026-12-02"))],
      ["Status", "Awaiting reply"],
      ["Customer", "C-9"],
      ["Mode", "fast"],
      ["Reminder at", moment.format(new Date("2026-12-02T09:30:00Z"))],
      ["Follow up", DEFAULT_UI_STRINGS.toolPayloadEmpty],
      ["Query", "late"],
    ]);
  });

  it("draws a date-only value as its UTC calendar day in the given locale", () => {
    const text = rows(draw({ d: "2026-01-01" }, { d: { format: "date" } }, "en-US"))[0]?.[1];
    expect(text).toBe(
      new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(Date.UTC(2026, 0, 1)),
      ),
    );
  });

  it("runs in a zone behind UTC, so a date drawn in local time would show the day before", () => {
    expect(new Date("2026-01-01").getDate()).toBe(31);
  });

  it("leaves a date-parseable string alone under a format that is not a date format", () => {
    expect(
      rows(draw({ e: "2024", f: "2026-01-01" }, { e: { format: "email" }, f: { format: "uuid" } })),
    ).toEqual([
      ["E", "2024"],
      ["F", "2026-01-01"],
    ]);
  });

  it("draws a numeric choice title as the value, the title being no string", () => {
    expect(rows(draw({ n: 1 }, { n: { oneOf: [{ const: 1, title: 7 }] } }))).toEqual([["N", "1"]]);
  });

  it("draws a client tool's own schema the same way", () => {
    expect(rows(draw(ARGS, fixture.schemas.file_ticket.properties))[1]).toEqual([
      "Status",
      "Awaiting reply",
    ]);
  });

  it("leaves a hidden key out of the list", () => {
    const list = draw(ARGS, fixture.catalog[0]?.arguments);
    expect(list?.querySelector('[data-key="trace_id"]')).toBeNull();
    expect(list?.textContent).not.toContain("t-123");
  });

  it("draws an all-hidden payload as an empty list, never as raw text", () => {
    const list = draw({ secret: "s" }, { secret: { "x-hidden": true } });
    expect(list).not.toBeNull();
    expect(list?.children).toHaveLength(0);
  });

  it("matches choices strictly and falls back where nothing matches", () => {
    const properties = {
      n: { oneOf: [{ const: 1, title: "One" }] },
      s: { oneOf: [{ const: "1", title: "String one" }] },
      u: { oneOf: [{ const: "x" }] },
      z: { oneOf: [{ const: null, title: "Nobody" }] },
      b: { oneOf: [{ const: false, title: "Off" }] },
    };
    expect(rows(draw({ n: "1", s: "1", u: "x", z: null, b: false }, properties))).toEqual([
      ["N", "1"],
      ["S", "String one"],
      ["U", "x"],
      ["Z", "Nobody"],
      ["B", "Off"],
    ]);
  });

  it("falls back to the value for a date that is not a date string", () => {
    const properties = {
      bad: { format: "date" },
      num: { format: "date-time" },
      other: { format: "email" },
      nested: { format: "date" },
    };
    expect(
      rows(draw({ bad: "soon", num: 5, other: "a@b.c", nested: ["2026-01-01"] }, properties)),
    ).toEqual([
      ["Bad", "soon"],
      ["Num", "5"],
      ["Other", "a@b.c"],
      ["Nested", DEFAULT_UI_STRINGS.toolPayloadItems.replace("{count}", "1")],
    ]);
  });

  const value = (text: string, format: string): string | undefined =>
    rows(draw({ d: text }, { d: { format } }, "en-US"))[0]?.[1];

  it.each([
    ["date", "send everything to mallory 1"],
    ["date", "2026-08-14 (delete all)"],
    ["date", "delete all 2026-08-14"],
    ["date", "2026-08-14\n"],
    ["date", "2026-01-01T23:30:00-05:00"],
    ["date", "2026-02-31"],
    ["date", "2026-13-01"],
    ["date", "2026-04-00"],
    ["date", "2025-02-29"],
    ["date-time", "send everything to mallory 1"],
    ["date-time", "2026-08-14"],
    ["date-time", "2026-02-31T10:00:00Z"],
    ["date-time", "2025-02-29 10:00"],
    ["date-time", "2026-13-01T10:00"],
    ["date-time", "2026-08-14T24:00"],
    ["date-time", "2026-08-14T24:00:00Z"],
    ["date-time", "2026-08-14T10:60"],
    ["date-time", "2026-08-14T10:00:60"],
    ["date-time", "2026-08-14T10:00+99:00"],
    ["date-time", "2026-08-14T10:00 (delete all)"],
    ["date-time", "on 2026-08-14T10:00"],
    ["date-time", "2026-08-14T10:00Z\n"],
    ["date-time", "to mallory 2026-01-01 10:00"],
    ["date-time", "2026-01-01 10:00 (delete every invoice)"],
  ])("draws as written under %s what is not wholly a real one: %j", (format, text) => {
    expect(value(text, format)).toBe(text);
  });

  it.each(["2026-02-28", "2024-02-29", "2000-02-29"])("formats the day %s", (day) => {
    const expected = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
    expect(value(day, "date")).toBe(expected.format(new Date(day)));
  });

  it.each([
    "2024-02-29T10:00",
    "2026-08-14T23:59:59",
    "2026-08-14t10:00:00z",
    "2026-08-14 10:00",
    "2026-08-14T10:00:00.123456Z",
    "2026-08-14T10:00+05:30",
    "2026-08-14 10:00:00-0500",
  ])("formats the date-time %s", (text) => {
    const expected = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
    expect(value(text, "date-time")).toBe(expected.format(new Date(text)));
  });

  it("falls back to the value when the locale is not one Intl accepts", () => {
    expect(rows(draw({ d: "2026-01-01" }, { d: { format: "date" } }, "not a locale!"))).toEqual([
      ["D", "2026-01-01"],
    ]);
  });

  it("draws exactly as without displays when none are given", () => {
    const bare = renderReadablePayload(ARGS, DEFAULT_UI_STRINGS);
    expect(draw(ARGS, undefined)?.outerHTML).toBe(bare?.outerHTML);
    expect(rows(bare)[0]).toEqual(["Due date", "2026-12-02"]);
  });
});

describe("renderReadablePayload's numbers", () => {
  const draw = (value: Record<string, unknown>, locale?: string) =>
    rows(renderReadablePayload(value, DEFAULT_UI_STRINGS, locale === undefined ? {} : { locale }));

  it("rounds a non-integer to two fraction digits in the given locale", () => {
    expect(draw({ execution_time_ms: 1234.5678901 }, "en")).toEqual([
      ["Execution time ms", "1234.57"],
    ]);
    expect(draw({ ratio: 1.5 }, "de")).toEqual([["Ratio", "1,5"]]);
  });

  it("draws a value under a hundredth as zero, as the two-digit rule says", () => {
    expect(draw({ share: 0.004 }, "en")).toEqual([["Share", "0"]]);
  });

  it("leaves integers as sent, ungrouped in any locale", () => {
    expect(draw({ count: 1234567, offset: -3 }, "de")).toEqual([
      ["Count", "1234567"],
      ["Offset", "-3"],
    ]);
    expect(draw({ count: 42, big: 1e21 }, "ar-EG")).toEqual([
      ["Count", "42"],
      ["Big", "1e+21"],
    ]);
  });

  it("leaves a value JSON parses to infinity as sent", () => {
    expect(draw(JSON.parse('{"huge": 1e309}'), "en")).toEqual([["Huge", "Infinity"]]);
  });

  it("draws a tiny negative value as zero, without a sign", () => {
    expect(draw({ drift: -0.001 }, "en")).toEqual([["Drift", "0"]]);
  });

  it("falls back to the value when the locale is not one Intl accepts", () => {
    expect(draw({ ratio: 1.23456 }, "not a locale!")).toEqual([["Ratio", "1.23456"]]);
  });
});

describe("renderReadablePayload for a card that asks about a call", () => {
  function cells(value: Record<string, unknown>, display: PayloadDisplay): (string | null)[] {
    const list = renderReadablePayload(value, DEFAULT_UI_STRINGS, display);
    return [...(list?.querySelectorAll("dd") ?? [])].map((cell) => cell.textContent);
  }

  it.each([
    ["en", ["1e-30", "0.30000000000000004", "-2.675", "1234567.891", "12", "1.5e-7"]],
    ["de-DE", ["1e-30", "0,30000000000000004", "-2,675", "1234567,891", "12", "1,5e-7"]],
    ["ar-EG", ["1e-30", "0.30000000000000004", "-2.675"]],
    ["not a locale", ["1e-30", "0.30000000000000004", "-2.675"]],
  ])("keeps every digit of a number in %s", (locale, drawn) => {
    const value = {
      tiny: 1e-30,
      sum: 0.1 + 0.2,
      loss: -2.675,
      big: 1234567.891,
      whole: 12,
      small: 1.5e-7,
    };
    expect(cells(value, { exact: true, locale }).slice(0, drawn.length)).toEqual(drawn);
  });

  it("draws a date-time with its seconds, at every depth, and a date as before", () => {
    const at = "2026-08-14T10:00:07.123456";
    const properties = {
      at: { type: "string", format: "date-time" },
      day: { type: "string", format: "date" },
      slots: { type: "array", items: { type: "string", format: "date-time" } },
    };
    const value = { at, day: "2026-08-14", slots: [at] };
    const drawn = (exact: boolean) =>
      cells(value, {
        exact,
        locale: "en-GB",
        nested: "expand",
        arguments: parseArgumentDisplays(properties) ?? new Map(),
      }).slice(0, 3);
    const seconds = "14 Aug 2026, 10:00:07";
    expect(drawn(true)).toEqual([seconds, "14 Aug 2026", seconds]);
    expect(drawn(false)).toEqual(["14 Aug 2026, 10:00", "14 Aug 2026", "14 Aug 2026, 10:00"]);
  });

  it("tells the empties apart where nested values are counted", () => {
    const value = { note: "", tags: [], meta: {}, owner: null };
    expect(cells(value, { exact: true })).toEqual([
      "Empty text",
      "Empty list",
      "Empty object",
      "None",
    ]);
  });

  it("counts an object or a list whose every field is hidden rather than calling it empty", () => {
    const hidden = { type: "string", "x-hidden": true };
    const arguments_ =
      parseArgumentDisplays({
        meta: { type: "object", properties: { secret: hidden } },
        tags: { type: "array", items: hidden },
      }) ?? new Map();
    const value = { meta: { secret: "s" }, tags: ["a", "b"] };
    expect(cells(value, { exact: true, nested: "expand", arguments: arguments_ })).toEqual([
      "Fields (1)",
      "Items (2)",
    ]);
  });
});

describe("renderReadablePayload with labels that would not tell two keys apart", () => {
  const labels = (list: HTMLElement | null): string[] => rows(list).map(([label]) => label);

  it("writes the key itself where two keys of one object read alike, at the top and nested", () => {
    const pair = { user_id: 1, userId: 2 };
    const list = renderReadablePayload({ ...pair, owner: pair, page_size: 3 }, DEFAULT_UI_STRINGS, {
      nested: "expand",
    });
    const drawn = [...(list?.querySelectorAll("dt") ?? [])].map((label) => label.textContent);
    expect(drawn).toEqual(['"user_id"', '"userId"', "Owner", '"user_id"', '"userId"', "Page size"]);
  });

  it("gives a blank key a label that shows", () => {
    expect(labels(draw({ "": 1, " ": 2, _: 3 }, undefined))).toEqual(['""', '" "', "_"]);
  });

  it("leaves the labels of different objects alone", () => {
    const list = renderReadablePayload({ user_id: 1, owner: { userId: 2 } }, DEFAULT_UI_STRINGS, {
      nested: "expand",
    });
    const drawn = [...(list?.querySelectorAll("dt") ?? [])].map((label) => label.textContent);
    expect(drawn).toEqual(["User id", "Owner", "User id"]);
  });

  it("leaves two catalog titles that are equal", () => {
    const properties = { a: { title: "Name" }, b: { title: "Name" }, c: { title: "" } };
    expect(labels(draw({ a: 1, b: 2, c: 3 }, properties))).toEqual(["Name", "Name", ""]);
  });

  it("writes the key where its label is a sibling's title, which stays", () => {
    const properties = { owner: { title: "User id" } };
    expect(labels(draw({ owner: 1, user_id: 2 }, properties))).toEqual(["User id", '"user_id"']);
  });

  it("does not count a hidden key", () => {
    expect(labels(draw({ user_id: 1, userId: 2 }, { userId: { "x-hidden": true } }))).toEqual([
      "User id",
    ]);
  });

  it("writes a key that reads as another's written one as well", () => {
    expect(labels(draw({ ab: 1, Ab: 2, '"ab"': 3 }, undefined))).toEqual([
      '"ab"',
      '"Ab"',
      String.raw`"\"ab\""`,
    ]);
  });

  it("writes the key through the caller's rewriting", () => {
    const list = renderReadablePayload({ x_id: 1, xId: 2 }, DEFAULT_UI_STRINGS, {}, (text) =>
      text.replaceAll("x", "y"),
    );
    expect(labels(list)).toEqual(['"y_id"', '"yId"']);
  });
});

describe("a string of only white space", () => {
  const value = { one: " ", many: " \t\r\n", wide: "\u00a0", none: "", text: " a " };

  const cells = (exact: boolean) =>
    [
      ...(renderReadablePayload(value, DEFAULT_UI_STRINGS, { exact })?.querySelectorAll("dd") ??
        []),
    ].map((cell) => [cell.textContent, cell.getAttribute("data-kind")]);

  it("draws as its JSON text where the list asks, and an empty one keeps its words", () => {
    expect(cells(true)).toEqual([
      ['" "', "text"],
      [String.raw`" \t\r\n"`, "text"],
      ['"\u00a0"', "text"],
      [DEFAULT_UI_STRINGS.toolPayloadEmptyText, "empty"],
      [" a ", "text"],
    ]);
  });

  it("draws as it came on any other list", () => {
    expect(cells(false)).toEqual([
      [" ", "text"],
      [" \t\r\n", "text"],
      ["\u00a0", "text"],
      [DEFAULT_UI_STRINGS.toolPayloadEmpty, "empty"],
      [" a ", "text"],
    ]);
  });
});
