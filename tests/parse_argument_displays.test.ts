import { describe, expect, it } from "vitest";
import { parseArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import fixture from "./fixtures/tool_arguments.json";

const LABELS = [
  { const: "open", title: "Awaiting reply" },
  { const: "done", title: "Closed" },
];

describe("parseArgumentDisplays", () => {
  it("reads django-spec-agents' recorded arguments projection", () => {
    // Recorded by scripts/record_tool_arguments_fixture.py from build_tool_catalog.
    const parsed = parseArgumentDisplays(fixture.catalog[0]?.arguments);
    expect(parsed === undefined ? undefined : Object.fromEntries(parsed)).toEqual({
      due_date: { format: "date" },
      status: { choices: LABELS },
      customer_ref: { title: "Customer" },
      trace_id: { hidden: true },
      reminder_at: { format: "date-time" },
      follow_up: { choices: LABELS },
    });
  });

  it("reads the same keys off a client tool's parameters.properties", () => {
    const parsed = parseArgumentDisplays(fixture.schemas.file_ticket.properties);
    expect(parsed?.get("customer_ref")).toEqual({ title: "Customer" });
    expect(parsed?.get("trace_id")).toEqual({ hidden: true });
    expect(parsed?.get("reminder_at")).toEqual({ format: "date-time" });
    expect(parsed?.has("query")).toBe(false);
  });

  it("yields undefined for anything but a record, and for a record that says nothing", () => {
    for (const data of [undefined, null, "x", 3, [], [{ title: "A" }], {}, { a: {} }]) {
      expect(parseArgumentDisplays(data)).toBeUndefined();
    }
  });

  it("costs a malformed key only that key, and a malformed property only that property", () => {
    const parsed = parseArgumentDisplays({
      bad: 3,
      list: ["title"],
      nulled: null,
      typed: { title: 5, format: ["date"], "x-hidden": "yes", oneOf: "open" },
      objectChoices: { oneOf: {} },
      numericTitle: { oneOf: [{ const: 1, title: 7 }] },
      partial: {
        title: "Kept",
        oneOf: [{ title: "no const" }, 7, null, { const: null, title: "None" }, { const: 2 }],
      },
    });
    expect(parsed === undefined ? undefined : Object.fromEntries(parsed)).toEqual({
      numericTitle: { choices: [{ const: 1 }] },
      partial: { title: "Kept", choices: [{ const: null, title: "None" }, { const: 2 }] },
    });
  });

  it("finds nothing an object inherits", () => {
    expect(parseArgumentDisplays({ a: { title: "A" } })?.get("constructor")).toBeUndefined();
  });
});
