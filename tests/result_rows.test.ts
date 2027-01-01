import { describe, expect, it, vi } from "vitest";
import { parseResultDisplay, type ResultDisplay } from "../src/tools/parse_result_display.js";
import { renderResultRows } from "../src/ui/progress/result_rows.js";
import { ToolCallCard } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import produced from "./fixtures/tool_results.json";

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
    const region = draw(JSON.parse(produced.results.list_invoices));
    expect(titles(region)).toEqual(["INV-1", "INV-2"]);
    const first = region?.querySelector(".tool-call-row");
    expect(keys(first)).toEqual(["due_at", "note"]);
    expect(first?.querySelector('[data-key="due_at"]')?.getAttribute("data-kind")).toBe("moment");
    expect(first?.querySelector('[data-key="note"]')?.hasAttribute("data-kind")).toBe(false);
    expect(region?.textContent).not.toContain("41");
    expect(region?.textContent).toContain("01 Mar 2026 03:30");
  });

  it("moves a kinded field ahead of a plain one that was sent before it", () => {
    const { id, number, due_at, note } = JSON.parse(produced.results.list_invoices).items[0];
    const region = draw({ items: [{ note, due_at, number, id }] });
    expect(keys(region?.querySelector(".tool-call-row"))).toEqual(["due_at", "note"]);
  });

  it("draws the payload's other keys as the readable list after the rows", () => {
    const region = draw(JSON.parse(produced.results.list_invoices));
    const tail = region?.lastElementChild;
    expect(tail?.classList.contains("tool-call-fields")).toBe(true);
    expect(keys(tail)).toEqual(["page", "totalPages", "hasNext"]);
    expect([...(tail?.querySelectorAll("dt") ?? [])].map((label) => label.textContent)).toEqual([
      "Page",
      "Total pages",
      "Has next",
    ]);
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
    ["fields absent", { rows: "items" }],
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

describe("ToolCallCard.refreshResult", () => {
  const PAYLOAD = JSON.stringify({ items: [{ id: 1, number: "INV-1" }] });
  const titles = (card: ToolCallCard) =>
    [...card.element.querySelectorAll(".tool-call-row-title")].map((t) => t.textContent);
  const toggles = (card: ToolCallCard) =>
    card.element.querySelectorAll<HTMLButtonElement>(".tool-call-raw-toggle");

  function late(options: { formatPayload?: () => string | null } = {}) {
    let display: ResultDisplay | undefined;
    const card = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
      ...options,
      resultDisplay: () => display,
    });
    return { card, land: () => (display = INVOICES) };
  }

  it("redraws a settled result as rows once the display lands, with one View raw control", () => {
    const { card, land } = late();
    card.settle("done", PAYLOAD);
    expect(titles(card)).toEqual([]);
    land();
    card.refreshResult();
    expect(titles(card)).toEqual(["INV-1"]);
    expect(toggles(card)).toHaveLength(1);
    expect(card.element.querySelector(".tool-call-result")?.hasAttribute("data-formatted")).toBe(
      true,
    );
  });

  it("is a no-op before a settle, on a blank result, or while the display is unchanged", () => {
    const { card, land } = late();
    land();
    card.refreshResult();
    expect(card.element.querySelector(".tool-call-result")?.childNodes).toHaveLength(0);
    const blank = late();
    blank.card.settle("done", " ");
    blank.land();
    blank.card.refreshResult();
    expect(blank.card.element.querySelector(".tool-call-result")?.childNodes).toHaveLength(0);
    const same = late();
    same.card.settle("done", PAYLOAD);
    const drawn = same.card.element.querySelector(".tool-call-fields");
    same.card.refreshResult();
    expect(same.card.element.querySelector(".tool-call-fields")).toBe(drawn);
  });

  it("keeps the raw text a reader is viewing, its toggle returning to the rows", () => {
    const { card, land } = late();
    card.settle("done", PAYLOAD);
    toggles(card)[0]?.click();
    land();
    card.refreshResult();
    const [toggle] = toggles(card);
    expect(toggles(card)).toHaveLength(1);
    expect(toggle?.getAttribute("aria-pressed")).toBe("true");
    expect(card.element.querySelector(".tool-call-result")?.textContent).toContain('"id": 1');
    toggle?.click();
    expect(titles(card)).toEqual(["INV-1"]);
  });

  it("leaves a region the host's formatter drew to the host, never asking it again", () => {
    const formatPayload = vi.fn(() => "host");
    const { card, land } = late({ formatPayload });
    card.settle("done", PAYLOAD);
    land();
    card.refreshResult();
    expect(formatPayload).toHaveBeenCalledTimes(2);
    expect(card.element.querySelector(".tool-call-result")?.textContent).toBe("host");
  });

  it("redraws when the host's formatter declined the result", () => {
    const { card, land } = late({ formatPayload: () => null });
    card.settle("done", PAYLOAD);
    land();
    card.refreshResult();
    expect(titles(card)).toEqual(["INV-1"]);
  });

  it("drops the formatted marker when a later display redraws the result as raw text", () => {
    let display: ResultDisplay | undefined = { fields: {} };
    const card = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
      resultDisplay: () => display,
    });
    card.settle("done", "{}");
    const region = card.element.querySelector(".tool-call-result");
    expect(region?.hasAttribute("data-formatted")).toBe(true);
    display = INVOICES;
    card.refreshResult();
    expect(region?.textContent).toBe("{}");
    expect(region?.hasAttribute("data-formatted")).toBe(false);
  });

  it("redraws raw text as raw text, with no toggle to keep", () => {
    const { card, land } = late();
    card.settle("done", "not json");
    land();
    card.refreshResult();
    expect(card.element.querySelector(".tool-call-result")?.textContent).toBe("not json");
    expect(toggles(card)).toHaveLength(0);
  });
});

describe("a tool card's numbers in its locale", () => {
  const cell = (card: ToolCallCard, region: string, key: string) =>
    card.element.querySelector(`.tool-call-${region} [data-key="${key}"] dd`)?.textContent;

  it("rounds a result's non-integer in the card's locale, View raw keeping the exact value", () => {
    const card = new ToolCallCard("measure", { ratio: 0.125 }, undefined, DEFAULT_UI_STRINGS, {
      locale: "de",
    });
    card.settle("done", JSON.stringify({ execution_time_ms: 1234.5678901, runs: 3 }));
    expect(cell(card, "args", "ratio")).toBe("0,13");
    expect(cell(card, "result", "execution_time_ms")).toBe("1234,57");
    expect(cell(card, "result", "runs")).toBe("3");
    card.element
      .querySelector<HTMLButtonElement>(".tool-call-section--result .tool-call-raw-toggle")
      ?.click();
    expect(card.element.querySelector(".tool-call-result")?.textContent).toContain("1234.5678901");
  });

  it("draws rows and their envelope in the card's locale", () => {
    const card = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
      locale: "de",
      resultDisplay: () => INVOICES,
    });
    card.settle(
      "done",
      JSON.stringify({ items: [{ id: 1, number: "INV-1", total: 9.5 }], ratio: 0.5 }),
    );
    expect(card.element.querySelector('.tool-call-row [data-key="total"] dd')?.textContent).toBe(
      "9,5",
    );
    expect(
      card.element.querySelector('.tool-call-rows > dl [data-key="ratio"] dd')?.textContent,
    ).toBe("0,5");
  });
});

describe("nested values in a result", () => {
  const RESULT = {
    items: [{ number: "INV-1", customer: { city: "Lyon" } }],
    page: { size: 20 },
  };
  const texts = (root: ParentNode | null | undefined) =>
    [...(root?.querySelectorAll("dt") ?? [])].map((label) => label.textContent);

  it("draws a row's and the envelope's as counts unless told to expand them", () => {
    const counted = draw(RESULT);
    expect(texts(counted)).toEqual(["Customer", "Page"]);
    expect(counted?.textContent).toContain("Fields (1)");

    const opened = renderResultRows(RESULT, INVOICES, DEFAULT_UI_STRINGS, undefined, "expand");
    expect(texts(opened)).toEqual(["Customer", "City", "Page", "Size"]);
    expect(opened?.textContent).not.toContain("Fields (");
  });

  it("asks how to draw a card's result as it settles, its arguments expanded either way", () => {
    let nested: "count" | "expand" = "count";
    const settle = () => {
      const card = new ToolCallCard("t", { a: { b: 1 } }, undefined, DEFAULT_UI_STRINGS, {
        nestedResult: () => nested,
      });
      card.settle("done", '{"address":{"city":"Lyon"}}');
      expect(texts(card.element.querySelector(".tool-call-args"))).toEqual(["A", "B"]);
      return texts(card.element.querySelector(".tool-call-result"));
    };
    expect(settle()).toEqual(["Address"]);
    nested = "expand";
    expect(settle()).toEqual(["Address", "City"]);
  });

  it("draws a card's result as counts when no option says otherwise", () => {
    const card = new ToolCallCard("t", {});
    card.settle("done", '{"address":{"city":"Lyon"},"loan":{},"tags":[]}');
    expect(
      [...card.element.querySelectorAll(".tool-call-result dd")].map((cell) => cell.textContent),
    ).toEqual(["Fields (1)", "Fields (0)", "Items (0)"]);
  });
});

describe("a row whose label is an object or a list", () => {
  it.each([
    ["an object with a toString key", '{"toString":1}'],
    ["a list", '["a",null]'],
  ])("is titled by its JSON text through settle, and opens: %s", (_, label) => {
    const card = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
      resultDisplay: () => INVOICES,
    });

    card.settle("done", `{"items":[{"number":${label}}]}`);

    const section = card.element.querySelector<HTMLElement>(".tool-call-section--result");
    expect(section?.hidden).toBe(false);
    expect(card.element.hasAttribute("data-has-result")).toBe(true);
    expect(section?.querySelector(".tool-call-row-title")?.textContent).toBe(label);
  });
});

describe("ToolCallCard with a row title thousands of levels deep", () => {
  it("settles, with the title written out", () => {
    const title = `${'{"n":'.repeat(8_000)}1${"}".repeat(8_000)}`;
    const card = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
      resultDisplay: () => INVOICES,
    });
    card.settle("done", `{"items":[{"id":1,"number":${title}}]}`);

    expect(card.element.getAttribute("data-status")).toBe("done");
    expect(card.element.querySelector(".tool-call-row-title")?.textContent).toBe(title);
  });
});
