import { describe, expect, it } from "vitest";
import { parseArgumentDisplays } from "../src/tools/parse_argument_displays.js";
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

describe("fillSummaryTemplate with argument displays", () => {
  const displays = parseArgumentDisplays({
    status: {
      oneOf: [
        { const: "late", title: "Running late" },
        { const: "open", title: "Awaiting reply" },
        { const: "blank", title: "  " },
        { const: "bare" },
      ],
    },
    level: {
      oneOf: [
        { const: 1, title: "Low" },
        { const: true, title: "Enabled" },
      ],
    },
    query: { title: "Customer" },
  });
  const template = "Search {query} in {status}";

  it("fills a value matching a choice's constant with that choice's title", () => {
    expect(fillSummaryTemplate(template, { query: "acme", status: "late" }, displays)).toBe(
      "Search acme in Running late",
    );
  });

  it("fills a value no choice matches with the raw value", () => {
    expect(fillSummaryTemplate(template, { query: "acme", status: "gone" }, displays)).toBe(
      "Search acme in gone",
    );
  });

  it("fills with the raw value when the choice has no title or a blank one", () => {
    expect(fillSummaryTemplate(template, { query: "a", status: "bare" }, displays)).toBe(
      "Search a in bare",
    );
    expect(fillSummaryTemplate(template, { query: "a", status: "blank" }, displays)).toBe(
      "Search a in blank",
    );
  });

  it("fills as before for no displays, an argument without choices or a missing display", () => {
    const args = { query: "acme", status: "late" };
    expect(fillSummaryTemplate(template, args)).toBe("Search acme in late");
    expect(fillSummaryTemplate(template, args, new Map())).toBe("Search acme in late");
    expect(fillSummaryTemplate(template, args, displays)).toBe("Search acme in Running late");
    expect(fillSummaryTemplate("Find {query}", args, displays)).toBe("Find acme");
  });

  it("matches a constant by strict equality, so a string never matches a number", () => {
    expect(fillSummaryTemplate("Level {level}", { level: 1 }, displays)).toBe("Level Low");
    expect(fillSummaryTemplate("Level {level}", { level: "1" }, displays)).toBe("Level 1");
    expect(fillSummaryTemplate("Level {level}", { level: true }, displays)).toBe("Level Enabled");
    expect(fillSummaryTemplate("Level {level}", { level: "true" }, displays)).toBe("Level true");
  });

  it("does not make an unfillable argument fillable", () => {
    expect(fillSummaryTemplate(template, { query: "acme" }, displays)).toBeNull();
  });
});
