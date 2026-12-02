import { describe, expect, it } from "vitest";
import { fillSummaryTemplate } from "../src/ui/progress/fill_summary_template.js";

describe("fillSummaryTemplate", () => {
  it("fills every placeholder from the top-level scalar arguments", () => {
    expect(
      fillSummaryTemplate("Search orders for {query} in {status}", {
        query: "acme",
        status: "open",
      }),
    ).toBe("Search orders for acme in open");
    expect(fillSummaryTemplate("Fetch {limit} rows, live {live}", { limit: 5, live: false })).toBe(
      "Fetch 5 rows, live false",
    );
  });

  it("returns a template with no placeholder as it is", () => {
    expect(fillSummaryTemplate("Ping", {})).toBe("Ping");
  });

  it("is unfillable when an argument is missing, empty or not a scalar", () => {
    const template = "Tag {record}";
    expect(fillSummaryTemplate(template, {})).toBeNull();
    expect(fillSummaryTemplate(template, { record: "" })).toBeNull();
    expect(fillSummaryTemplate(template, { record: "   " })).toBeNull();
    expect(fillSummaryTemplate(template, { record: null })).toBeNull();
    expect(fillSummaryTemplate(template, { record: ["a"] })).toBeNull();
    expect(fillSummaryTemplate(template, { record: { id: 1 } })).toBeNull();
    expect(fillSummaryTemplate(template, { record: Number.NaN })).toBeNull();
  });

  it("is unfillable as a whole when only some placeholders fill", () => {
    expect(fillSummaryTemplate("Search orders for {query} in {status}", { query: "a" })).toBeNull();
  });

  it("never reads a placeholder off the prototype", () => {
    expect(fillSummaryTemplate("Call {constructor}", {})).toBeNull();
    expect(fillSummaryTemplate("Call {toString}", {})).toBeNull();
  });

  it("does not reach into a nested argument by a dotted name", () => {
    expect(fillSummaryTemplate("Open {order.id}", { order: { id: 3 } })).toBeNull();
  });

  it("is unfillable with a stray or doubled brace, so no literal brace reaches the label", () => {
    expect(fillSummaryTemplate("Open {id", { id: "1" })).toBeNull();
    expect(fillSummaryTemplate("Open id}", { id: "1" })).toBeNull();
    expect(fillSummaryTemplate("Open {{id}}", { id: "1" })).toBeNull();
  });

  it("keeps a value's own braces and dollar patterns as text", () => {
    expect(fillSummaryTemplate("Run {q}", { q: '{"a":1}' })).toBe('Run {"a":1}');
    expect(fillSummaryTemplate("Run {q}", { q: "$& $1 $$" })).toBe("Run $& $1 $$");
  });
});
