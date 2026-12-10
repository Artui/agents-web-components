import { describe, expect, it } from "vitest";
import { parseResultDisplay, type ResultDisplay } from "../src/tools/parse_result_display.js";
import { renderResultRows } from "../src/ui/progress/result_rows.js";
import { ToolCallCard } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const INVOICES: ResultDisplay = {
  rows: "items",
  fields: {
    id: { role: "handle" },
    number: { role: "label" },
    due_at: { role: "content", kind: "moment" },
  },
};

const draw = (value: unknown, display: ResultDisplay = INVOICES) =>
  renderResultRows(value, display, DEFAULT_UI_STRINGS);

const titles = (region: HTMLElement | null) =>
  [...(region?.querySelectorAll(".tool-call-row") ?? [])].map(
    (row) => row.querySelector(".tool-call-row-title")?.textContent ?? null,
  );

const keys = (row: Element | null | undefined) =>
  [...(row?.querySelectorAll(".tool-call-field") ?? [])].map((f) => f.getAttribute("data-key"));

describe("renderResultRows", () => {
  it("titles each row by its label, hides handles, and puts kinded fields first", () => {
    const region = draw({
      items: [
        { id: 7, note: "n", due_at: "2026-03-01T09:30:00Z", number: "INV-1" },
        { id: 8, note: "m", due_at: "2026-04-01T09:30:00Z", number: "INV-2" },
      ],
    });
    expect(titles(region)).toEqual(["INV-1", "INV-2"]);
    const first = region?.querySelector(".tool-call-row");
    expect(keys(first)).toEqual(["due_at", "note"]);
    expect(first?.querySelector('[data-key="due_at"]')?.getAttribute("data-kind")).toBe("moment");
    expect(first?.querySelector('[data-key="note"]')?.hasAttribute("data-kind")).toBe(false);
    expect(region?.textContent).not.toContain("7");
    expect(region?.textContent).toContain("2026-03-01T09:30:00Z");
  });

  it("draws the payload's other keys as the readable list after the rows", () => {
    const region = draw({ items: [{ number: "INV-1" }], page: 2, hasNext: true });
    const tail = region?.lastElementChild;
    expect(tail?.classList.contains("tool-call-fields")).toBe(true);
    expect(keys(tail)).toEqual(["page", "hasNext"]);
  });

  it("draws a single row when the display names no rows key", () => {
    const region = draw({ id: 1, number: "INV-9", note: "x" }, { fields: INVOICES.fields });
    expect(titles(region)).toEqual(["INV-9"]);
    expect(keys(region?.querySelector(".tool-call-row"))).toEqual(["note"]);
  });

  it("leaves a row untitled when its label is missing, empty or null", () => {
    expect(titles(draw({ items: [{ note: "a" }, { number: "" }, { number: null }] }))).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("draws a row of only a label and handles as its title alone", () => {
    const row = draw({ items: [{ id: 1, number: "INV-1" }] })?.querySelector(".tool-call-row");
    expect(row?.querySelector(".tool-call-fields")).toBeNull();
  });

  it("titles by the first label field only", () => {
    const display: ResultDisplay = {
      fields: { a: { role: "label" }, b: { role: "label" } },
    };
    const region = draw({ a: "first", b: "second" }, display);
    expect(titles(region)).toEqual(["first"]);
    expect(keys(region?.querySelector(".tool-call-row"))).toEqual(["b"]);
  });

  it("never reads a role off the field map's prototype", () => {
    const region = draw({ constructor: "c", toString: "t" }, { fields: { x: { role: "label" } } });
    expect(keys(region?.querySelector(".tool-call-row"))).toEqual(["constructor", "toString"]);
  });

  it.each([
    ["a payload that is not a record", [1, 2]],
    ["a rows key that is not a list", { items: 3 }],
    ["an empty list", { items: [] }],
    ["a row that is not a record", { items: [{ number: "a" }, "b"] }],
  ])("declines %s", (_name, value) => {
    expect(draw(value)).toBeNull();
  });
});

describe("parseResultDisplay", () => {
  it("keeps rows and each well-formed field", () => {
    expect(
      parseResultDisplay({
        rows: "items",
        fields: { a: { role: "label" }, b: { role: "content", kind: "moment" }, c: 3, d: {} },
      }),
    ).toEqual({
      rows: "items",
      fields: { a: { role: "label" }, b: { role: "content", kind: "moment" } },
    });
  });

  it("drops a kind that is not a string", () => {
    expect(parseResultDisplay({ fields: { a: { role: "label", kind: 1 } } })).toEqual({
      fields: { a: { role: "label" } },
    });
  });

  it.each([
    ["not a record", "x"],
    ["fields not a record", { fields: [] }],
    ["rows not a string", { rows: 1, fields: { a: { role: "label" } } }],
    ["no usable field", { fields: { a: 1 } }],
  ])("is undefined when %s", (_name, value) => {
    expect(parseResultDisplay(value)).toBeUndefined();
  });
});

describe("ToolCallCard with resultDisplay", () => {
  it("asks for the display when the call settles, not when the card is drawn", () => {
    let display: ResultDisplay | undefined;
    const card = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
      resultDisplay: () => display,
    });
    display = INVOICES;
    card.settle("done", JSON.stringify({ items: [{ id: 1, number: "INV-1" }] }));
    expect(card.element.querySelector(".tool-call-row-title")?.textContent).toBe("INV-1");
  });

  it("falls back to the readable list when the payload is not the described shape", () => {
    const card = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
      resultDisplay: () => INVOICES,
    });
    card.settle("done", JSON.stringify({ count: 3 }));
    expect(card.element.querySelector(".tool-call-rows")).toBeNull();
    expect(card.element.querySelector(".tool-call-result .tool-call-field")).not.toBeNull();
  });
});
