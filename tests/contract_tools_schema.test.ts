import { describe, expect, it } from "vitest";
import schema from "../docs/contract/tools.schema.json";
import { parseToolCatalog } from "../src/tools/parse_tool_catalog.js";
import recorded from "./fixtures/tools.json";
import { validatorFor, withRequired } from "./helpers/contract_schema.js";

const answers = recorded.answers as Record<string, { status: number; body: unknown }>;
const catalog = (answers["catalog"] as { body: Record<string, unknown>[] }).body;

describe("tools.schema.json against the recorded django-ag-ui bodies", () => {
  it("names every recorded answer, so a newly recorded body cannot go unchecked", () => {
    expect(Object.keys(answers).sort()).toEqual(["catalog", "unauthenticated"]);
  });

  it("validates the catalog", () => {
    expect(validatorFor(schema)("catalog", catalog)).toBeNull();
  });

  it("validates the refusal", () => {
    expect(
      validatorFor(schema)("error", (answers["unauthenticated"] as { body: unknown }).body),
    ).toBeNull();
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

  it("reads the refusal as an empty catalog", () => {
    expect(parseToolCatalog((answers["unauthenticated"] as { body: unknown }).body)).toEqual({});
  });
});
