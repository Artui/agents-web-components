import { describe, expect, it } from "vitest";
import { parseArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import fixture from "./fixtures/tool_arguments.json";

const LABELS = [
  { const: "open", title: "Awaiting reply" },
  { const: "done", title: "Closed" },
];

/** A recorded catalog entry's `arguments`, by the tool's name. */
function recorded(name: string): unknown {
  return fixture.catalog.find((entry) => entry.name === name)?.arguments;
}

/** The parsed maps as plain objects, so a whole tree compares at once. */
function plain(value: unknown): unknown {
  if (value instanceof Map) {
    return Object.fromEntries([...value].map(([key, one]) => [key, plain(one)]));
  }
  if (Array.isArray(value) || value === null || typeof value !== "object") {
    return value;
  }
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, plain(one)]));
}

const ADDRESS = {
  city: { title: "Town" },
  valid_from: { format: "date" },
  geo_hash: { hidden: true },
};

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

  it("reads the nested nodes django-spec-agents records for a pydantic schema", () => {
    expect(plain(parseArgumentDisplays(recorded("place_order")))).toEqual({
      billing: { properties: ADDRESS },
      lines: {
        items: {
          properties: {
            sku: { title: "Product code" },
            ship_on: { format: "date" },
            ship_to: { properties: ADDRESS },
          },
        },
      },
      shipping: { title: "Deliver to", properties: ADDRESS },
      category: {
        properties: {
          name: { title: "Category name" },
          parent: { properties: { name: { title: "Category name" } } },
        },
      },
      reminders: { items: { format: "date" } },
      slots: { items: { items: { format: "date-time" } } },
    });
  });

  it("reads a service spec's nested choice labels", () => {
    expect(plain(parseArgumentDisplays(recorded("book_visit")))).toEqual({
      visit: {
        properties: {
          day: { format: "date" },
          priority: {
            choices: [
              { const: "p1", title: "Same day" },
              { const: "p2", title: "This week" },
            ],
          },
          trace: { hidden: true },
        },
      },
      guests: {
        items: {
          properties: {
            role: {
              choices: [
                { const: "adult", title: "Adult" },
                { const: "child", title: "Under 16" },
              ],
            },
          },
        },
      },
    });
  });

  it("reads the same nested keys off a client tool's own schema", () => {
    const parsed = parseArgumentDisplays({
      party: {
        type: "object",
        properties: { size: { type: "integer", title: "People" } },
        required: ["size"],
      },
      days: { type: "array", items: { type: "string", format: "date" } },
    });
    expect(plain(parsed)).toEqual({
      party: { properties: { size: { title: "People" } } },
      days: { items: { format: "date" } },
    });
  });

  it("costs a malformed nested key only that key", () => {
    const parsed = parseArgumentDisplays({
      listed: { title: "Listed", properties: ["city"], items: { format: "date" } },
      tuple: { title: "Tuple", items: [{ title: "First" }] },
      silent: { properties: { a: {}, b: 3 }, items: true },
      partial: {
        items: "string",
        properties: { bad: 7, typed: { title: 5 }, city: { title: "Town", items: null } },
      },
    });
    expect(plain(parsed)).toEqual({
      listed: { title: "Listed", items: { format: "date" } },
      tuple: { title: "Tuple" },
      partial: { properties: { city: { title: "Town" } } },
    });
  });

  it("reads a catalog from before nested nodes as it did", () => {
    const parsed = parseArgumentDisplays(recorded("file_ticket"));
    for (const display of parsed?.values() ?? []) {
      expect(display).not.toHaveProperty("properties");
      expect(display).not.toHaveProperty("items");
    }
    expect(parsed?.size).toBe(6);
  });

  it("ends on a schema that holds itself, whose displays do too", () => {
    const node: Record<string, unknown> = { title: "Node" };
    node["properties"] = { left: node, right: node, other: {} };
    const parsed = parseArgumentDisplays({ node })?.get("node");
    expect(parsed?.title).toBe("Node");
    expect([...(parsed?.properties?.keys() ?? [])]).toEqual(["left", "right"]);
    expect(parsed?.properties?.get("left")).toBe(parsed);
    expect(parsed?.properties?.get("right")).toBe(parsed);

    const list: Record<string, unknown> = { title: "List" };
    list["items"] = list;
    const read = parseArgumentDisplays({ list })?.get("list");
    expect(read?.items).toBe(read);
  });

  it("finds nothing in a schema that holds itself and says nothing", () => {
    const node: Record<string, unknown> = {};
    node["properties"] = { child: node };
    node["items"] = node;
    expect(parseArgumentDisplays({ node })).toBeUndefined();
  });

  it("reads every level of fields and of lists", () => {
    const leaf = { title: "Leaf", properties: { last: { title: "Last" } } };
    const schema = {
      a: { items: { items: { items: { items: { properties: { b: { items: leaf } } } } } } },
      c: { properties: { d: { properties: { e: { properties: { f: { title: "Fourth" } } } } } } },
    };
    expect(plain(parseArgumentDisplays(schema))).toEqual(schema);
  });

  it("reads a schema thousands of levels deep without running out of stack", () => {
    let schema: unknown = { title: "Last" };
    for (let level = 0; level < 20_000; level += 1) {
      schema = { properties: { next: schema } };
    }
    let found = parseArgumentDisplays({ next: schema })?.get("next");
    for (let level = 0; level < 20_000; level += 1) {
      found = found?.properties?.get("next");
    }
    expect(found).toEqual({ title: "Last" });
  });
});
