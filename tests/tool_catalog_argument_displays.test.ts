import { describe, expect, it } from "vitest";
import { ToolCatalog, type ToolCatalogHost } from "../src/tools/tool_catalog.js";
import fixture from "./fixtures/tool_arguments.json";
import recordedTools from "./fixtures/tools.json";

/** A catalog over a bare element: no built-in tools, and `data-tools-url` answered by `body`. */
function catalog(body: unknown): ToolCatalog {
  const element = document.createElement("div");
  const host = {
    element,
    surfaceUrl: () => "/tools/",
    routeMap: () => [],
    getPageMap: () => null,
    pageWithheld: () => false,
    askUser: () => false,
    request: () => Promise.resolve(new Response(JSON.stringify(body))),
    catalogLoaded: () => {},
  } as unknown as ToolCatalogHost;
  return new ToolCatalog(host);
}

describe("ToolCatalog.argumentDisplays", () => {
  it("serves the server catalog's arguments projection", async () => {
    const tools = catalog(fixture.catalog);
    expect(tools.argumentDisplays("file_ticket")).toBeUndefined();
    await tools.fetchCatalog();
    expect(tools.argumentDisplays("file_ticket")?.get("trace_id")).toEqual({ hidden: true });
    expect(tools.argumentDisplays("ping")).toBeUndefined();
    expect(tools.argumentDisplays("unknown")).toBeUndefined();
  });

  it("reads a client tool's own parameters first, as its label does", async () => {
    const tools = catalog(fixture.catalog);
    await tools.fetchCatalog();
    tools.register({
      name: "file_ticket",
      description: "File a ticket in the page.",
      parameters: { type: "object", properties: { status: { title: "State" } } },
      handler: () => "ok",
    });
    expect(Object.fromEntries(tools.argumentDisplays("file_ticket") ?? [])).toEqual({
      status: { title: "State" },
    });
  });

  it("falls back to the catalog for a client tool whose schema says nothing", async () => {
    const tools = catalog(fixture.catalog);
    await tools.fetchCatalog();
    tools.register({
      name: "file_ticket",
      description: "File a ticket in the page.",
      parameters: { type: "object", properties: { status: { type: "string" } } },
      handler: () => "ok",
    });
    expect(tools.argumentDisplays("file_ticket")?.get("customer_ref")).toEqual({
      title: "Customer",
    });
  });
});

describe("ToolCatalog.resultDisplay", () => {
  it("serves the recorded catalog's result roles once fetched", async () => {
    const tools = catalog(recordedTools.answers.catalog.body);
    expect(tools.resultDisplay("list_invoices")).toBeUndefined();
    await tools.fetchCatalog();
    expect(tools.resultDisplay("list_invoices")?.rows).toBe("items");
    expect(tools.resultDisplay("list_open_orders")).toBeUndefined();
  });
});
