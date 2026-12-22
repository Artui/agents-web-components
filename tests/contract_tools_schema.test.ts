import { describe, expect, it } from "vitest";
import schema from "../docs/contract/tools.schema.json";
import { parseToolCatalog } from "../src/tools/parse_tool_catalog.js";
import nested from "./fixtures/tool_arguments.json";
import recorded from "./fixtures/tools.json";
import { requiredKeys, validatorFor, without, withRequired } from "./helpers/contract_schema.js";

const PARSER_NEEDS = ["name", "summary"];
const answers = recorded.answers as Record<string, { status: number; body: unknown }>;
const catalog = (answers["catalog"] as { body: Record<string, unknown>[] }).body;

describe("tools.schema.json against the recorded django-ag-ui bodies", () => {
  it("requires exactly the keys the component's parser needs, and error on a refusal", () => {
    expect(requiredKeys(schema, "entry")).toEqual(PARSER_NEEDS);
    expect(requiredKeys(schema, "error")).toEqual(["error"]);
  });

  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(answers).sort()).toEqual(["catalog", "forbidden", "unauthenticated"]);
  });

  it("validates the catalog", () => {
    expect(validatorFor(schema)("catalog", catalog)).toBeNull();
  });

  it.each(["unauthenticated", "forbidden"])("validates the %s refusal", (key) => {
    expect(validatorFor(schema)("error", (answers[key] as { body: unknown }).body)).toBeNull();
  });

  it("records every optional key, so the schema checks each one", () => {
    expect(Object.keys(catalog[0] as object).sort()).toEqual(
      ["arguments", "description", "name", "summary", "summary_template"].sort(),
    );
  });

  it("fails the recorded catalog once a key only some entries carry is required", () => {
    const check = validatorFor(withRequired(schema, "entry", "summary_template"));
    expect(check("catalog", catalog)).not.toBeNull();
  });

  it("validates the recorded nested arguments, and checks a node at every depth", () => {
    const check = validatorFor(schema);
    expect(check("catalog", nested.catalog)).toBeNull();
    const field = { city: { title: 5 } };
    for (const argument of [
      { properties: field },
      { items: { properties: field } },
      { items: { items: { format: 5 } } },
    ]) {
      expect(check("argument", argument)).not.toBeNull();
    }
  });

  it("fails an entry without its summary", () => {
    const { summary: _summary, ...rest } = catalog[0] as Record<string, unknown>;
    expect(validatorFor(schema)("entry", rest)).not.toBeNull();
  });
});

describe("the component's parser accepts the recorded catalog", () => {
  it("keeps every entry, with its template, description and argument displays", () => {
    const parsed = parseToolCatalog(catalog);
    expect(Object.keys(parsed)).toEqual(catalog.map((entry) => entry["name"]));
    const ticket = parsed["file_ticket"];
    expect(ticket?.summaryTemplate).toBe("File a ticket for {customer_ref}");
    expect(ticket?.description).toBe("File a support ticket.");
    expect(ticket?.arguments?.get("customer_ref")).toEqual({ title: "Customer" });
    expect(ticket?.arguments?.get("due_date")).toEqual({ format: "date" });
    expect(ticket?.arguments?.get("trace_id")).toEqual({ hidden: true });
    expect(ticket?.arguments?.get("status")?.choices).toEqual([
      { const: "open", title: "Awaiting reply" },
      { const: "done", title: "Closed" },
    ]);
  });

  it.each(PARSER_NEEDS)("drops an entry that lacks %s, as the schema fails it", (key) => {
    const entry = without(catalog[0], key);
    expect(validatorFor(schema)("entry", entry)).not.toBeNull();
    expect(Object.keys(parseToolCatalog([entry, catalog[1]]))).toEqual(["list_open_orders"]);
  });

  it("reads the refusal as an empty catalog", () => {
    expect(parseToolCatalog((answers["unauthenticated"] as { body: unknown }).body)).toEqual({});
  });
});
