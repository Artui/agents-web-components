import { describe, expect, it } from "vitest";
import { parseToolCatalog } from "../src/tools/parse_tool_catalog.js";
import fixture from "./fixtures/summary_template.json";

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
