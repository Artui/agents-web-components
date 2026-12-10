import { describe, expect, it } from "vitest";
import { parseToolCatalog } from "../src/tools/parse_tool_catalog.js";
import fixture from "./fixtures/summary_template.json";
import argumentsFixture from "./fixtures/tool_arguments.json";
import recordedTools from "./fixtures/tools.json";

describe("parseToolCatalog", () => {
  it("keeps the whole entry, description included", () => {
    // The entry a server sends is the entry a caller gets back. A parser that
    // narrowed it to the summary made `description` unreachable by anything —
    // a documented wire field with nowhere to arrive.
    expect(
      parseToolCatalog([
        { name: "query_model", summary: "Query records", description: "Run an ORM query." },
        { name: "ping", summary: "Ping" },
      ]),
    ).toEqual({
      query_model: {
        name: "query_model",
        summary: "Query records",
        description: "Run an ORM query.",
      },
      ping: { name: "ping", summary: "Ping" },
    });
  });

  it("drops a description that isn't a string", () => {
    // Same tolerance the name and summary get: a malformed optional field
    // costs that field, not the entry.
    expect(parseToolCatalog([{ name: "ping", summary: "Ping", description: 7 }])).toEqual({
      ping: { name: "ping", summary: "Ping" },
    });
  });

  it("keeps a recorded summary_template as summaryTemplate", () => {
    // django-spec-agents' own catalog, recorded by scripts/record_summary_template_fixture.py.
    const parsed = parseToolCatalog(fixture.catalog);
    expect(parsed["search_orders"]?.summaryTemplate).toBe("Search orders for {query} in {status}");
    expect(parsed["search_orders"]?.summary).toBe("Search orders");
    expect(parsed["ping"]).toEqual({
      name: "ping",
      summary: "Ping",
      description: "Check the server is up.",
    });
  });

  it("drops a summary_template that isn't a string", () => {
    expect(parseToolCatalog([{ name: "ping", summary: "Ping", summary_template: 7 }])).toEqual({
      ping: { name: "ping", summary: "Ping" },
    });
  });

  it("keeps a recorded arguments projection, and no key for an entry without one", () => {
    // Recorded by scripts/record_tool_arguments_fixture.py from build_tool_catalog.
    const parsed = parseToolCatalog(argumentsFixture.catalog);
    expect(parsed["file_ticket"]?.arguments?.get("customer_ref")).toEqual({ title: "Customer" });
    expect(parsed["ping"]).toEqual({
      name: "ping",
      summary: "Ping",
      description: "Check the server is up.",
    });
  });

  it("costs malformed arguments the field, never the entry's label", () => {
    for (const malformed of ["x", [], { k: 3 }, { k: { title: 5 } }, { k: { oneOf: {} } }, null]) {
      expect(
        parseToolCatalog([
          { name: "t", summary: "Tag", summary_template: "Tag {r}", arguments: malformed },
        ]),
      ).toEqual({ t: { name: "t", summary: "Tag", summaryTemplate: "Tag {r}" } });
    }
  });

  it("keeps every entry's label when one entry's oneOf is an object", () => {
    const parsed = parseToolCatalog([
      { name: "a", summary: "Alpha", arguments: { k: { oneOf: {} } } },
      { name: "b", summary: "Beta", arguments: { k: { title: "Kay" } } },
    ]);
    expect(Object.keys(parsed)).toEqual(["a", "b"]);
    expect(parsed["a"]).toEqual({ name: "a", summary: "Alpha" });
    expect(parsed["b"]?.summary).toBe("Beta");
    expect(parsed["b"]?.arguments?.get("k")).toEqual({ title: "Kay" });
  });

  it("returns an empty map for a non-array payload", () => {
    expect(parseToolCatalog({ tools: [] })).toEqual({});
    expect(parseToolCatalog(null)).toEqual({});
  });

  it("skips malformed entries", () => {
    expect(
      parseToolCatalog([
        null,
        42,
        { name: "a" }, // missing summary
        { summary: "b" }, // missing name
        { name: 1, summary: "c" }, // non-string name
        { name: "d", summary: 2 }, // non-string summary
        { name: "ok", summary: "Good" },
      ]),
    ).toEqual({ ok: { name: "ok", summary: "Good" } });
  });
});

describe("parseToolCatalog reads a spec entry's result roles", () => {
  it("keeps the recorded result of a marked list spec", () => {
    const parsed = parseToolCatalog(recordedTools.answers.catalog.body);
    expect(parsed["list_invoices"]?.result).toEqual({
      rows: "items",
      fields: {
        id: { role: "handle" },
        number: { role: "label" },
        due_at: { role: "content", kind: "moment" },
      },
    });
    expect(parsed["list_open_orders"]).not.toHaveProperty("result");
  });
});
