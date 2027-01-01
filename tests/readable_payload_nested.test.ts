import { describe, expect, it } from "vitest";
import { parseArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import { renderReadablePayload } from "../src/ui/progress/readable_payload.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import fixture from "./fixtures/tool_arguments.json";

/** A drawn value: its words, a group's rows, or a list's elements under their headings. */
type Drawn = string | [string, Drawn][] | Drawn[];

const child = (node: Element, name: string): Element | undefined =>
  [...node.children].find((each) => each.classList.contains(name));

function cell(node: Element): Drawn {
  const group = child(node, "tool-call-fields");
  if (group !== undefined) {
    return rows(group);
  }
  const items = child(node, "tool-call-field-items");
  if (items === undefined) {
    return node.textContent ?? "";
  }
  return [...items.children].map((item): Drawn => {
    const heading = child(item, "tool-call-field-item-label");
    const value = child(item, "tool-call-field-value");
    return heading === undefined
      ? cell(item)
      : [[heading.textContent ?? "", cell(value as Element)]];
  });
}

/** Label to value for each row the list draws, nested values read the same way. */
function rows(list: Element | null): [string, Drawn][] {
  return [...(list?.children ?? [])].map((row) => [
    row.querySelector("dt")?.textContent ?? "",
    cell(row.querySelector("dd") as Element),
  ]);
}

function draw(value: unknown, properties?: unknown, nested?: "count" | "expand") {
  const display = parseArgumentDisplays(properties);
  return renderReadablePayload(value, DEFAULT_UI_STRINGS, {
    ...(display === undefined ? {} : { arguments: display }),
    ...(nested === undefined ? {} : { nested }),
    locale: "en-GB",
  });
}

const expand = (value: unknown, properties?: unknown) => rows(draw(value, properties, "expand"));

const day = (value: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(value),
  );
const moment = (value: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );

/** One tool's projection as spec-agents' `build_tool_catalog` wrote it. */
const recorded = (name: string): unknown =>
  fixture.catalog.find((entry) => entry.name === name)?.arguments;

const REPRO = {
  name: "Acme",
  address: { city: "Lyon", zip_code: "69001" },
  loan: {},
  companies: [{ role: "Owner", members: [{ email: "a@acme.test" }] }],
};

describe("renderReadablePayload expanding nested values", () => {
  it("draws every value of a nested call with its label", () => {
    expect(expand(REPRO)).toEqual([
      ["Name", "Acme"],
      [
        "Address",
        [
          ["City", "Lyon"],
          ["Zip code", "69001"],
        ],
      ],
      ["Loan", "None"],
      [
        "Companies",
        [
          [
            [
              "1 of 1",
              [
                ["Role", "Owner"],
                ["Members", [[["1 of 1", [["Email", "a@acme.test"]]]]]],
              ],
            ],
          ],
        ],
      ],
    ]);
  });

  it("names the group, the list and each element as parts, and keeps the rows' own", () => {
    const list = draw(REPRO, undefined, "expand");
    const parts = (selector: string) =>
      [...(list?.querySelectorAll(selector) ?? [])].map((node) => node.getAttribute("part"));
    expect(list?.getAttribute("part")).toBe("tool-card-fields");
    expect(parts("dd > dl")).toEqual(["tool-card-field-group"]);
    expect(parts("ol")).toEqual(["tool-card-field-items", "tool-card-field-items"]);
    expect(parts("li")).toEqual(["tool-card-field-item", "tool-card-field-item"]);
    expect(new Set(parts("dl > div"))).toEqual(new Set(["tool-card-field"]));
    expect(new Set(parts("dt"))).toEqual(new Set(["tool-card-field-label"]));
    expect(new Set(parts("dd").map((part) => part?.split(" ")[0]))).toEqual(
      new Set(["tool-card-field-value"]),
    );
    expect(list?.querySelector('[data-key="address"] > dd')?.getAttribute("data-kind")).toBe(
      "group",
    );
    expect(list?.querySelector('[data-key="companies"] > dd')?.getAttribute("data-kind")).toBe(
      "list",
    );
  });

  it("draws {} and [] as the empty marker at any depth, never as a count of zero", () => {
    const list = draw({ a: {}, b: [], c: { d: [], e: { f: {} } }, g: [{}, []] }, {}, "expand");
    expect(list?.textContent).not.toContain("(0)");
    expect(rows(list)).toEqual([
      ["A", "None"],
      ["B", "None"],
      [
        "C",
        [
          ["D", "None"],
          ["E", [["F", "None"]]],
        ],
      ],
      ["G", [[["1 of 2", "None"]], [["2 of 2", "None"]]]],
    ]);
    expect(list?.querySelector('[data-key="a"] > dd')?.getAttribute("data-kind")).toBe("empty");
  });

  it("lists plain values without numbers, each by its own kind", () => {
    const list = draw({ tags: ["new", true, null, 1.239] }, undefined, "expand");
    expect(rows(list)).toEqual([["Tags", ["new", "Yes", "None", "1.24"]]]);
    expect(
      [...(list?.querySelectorAll("ul > li") ?? [])].map((li) => li.getAttribute("data-kind")),
    ).toEqual(["text", "boolean", "empty", "text"]);
  });

  it("gives the row its own block for a group or a numbered list, not for plain values", () => {
    const list = draw({ a: { b: 1 }, c: [{ d: 1 }], e: [1], f: [], g: "x" }, undefined, "expand");
    expect(
      [...(list?.children ?? [])]
        .filter((row) => row.classList.contains("tool-call-field--nested"))
        .map((row) => row.getAttribute("data-key")),
    ).toEqual(["a", "c"]);
  });

  it("numbers a list that mixes plain and nested values", () => {
    expect(expand({ mixed: ["a", { b: 1 }, ["c"]] })).toEqual([
      ["Mixed", [[["1 of 3", "a"]], [["2 of 3", [["B", "1"]]]], [["3 of 3", ["c"]]]]],
    ]);
  });

  it("stops at three levels of fields where nobody is asked, with the count below them", () => {
    expect(expand({ a: { b: { c: { d: 1 }, e: [{ f: 1 }, { f: 2 }], g: [1, 2] } } })).toEqual([
      [
        "A",
        [
          [
            "B",
            [
              ["C", "Fields (1)"],
              ["E", "Items (2)"],
              ["G", ["1", "2"]],
            ],
          ],
        ],
      ],
    ]);
  });

  it("keeps a plain value readable beside an object too deep to open", () => {
    expect(expand({ a: { b: { c: ["x", { d: 1 }] } } })).toEqual([
      ["A", [["B", [["C", [[["1 of 2", "x"]], [["2 of 2", "Fields (1)"]]]]]]]],
    ]);
  });

  it("opens a list of lists on the third level, whose elements are no fields", () => {
    expect(expand({ a: { b: { c: [["x"]] } } })).toEqual([
      ["A", [["B", [["C", [[["1 of 1", ["x"]]]]]]]]],
    ]);
  });

  it("follows a list in a list three deep where nobody is asked, with the count below them", () => {
    expect(expand({ a: [[["x"]]], b: [[[["x"]]]] })).toEqual([
      ["A", [[["1 of 1", [[["1 of 1", ["x"]]]]]]]],
      ["B", [[["1 of 1", [[["1 of 1", [[["1 of 1", "Items (1)"]]]]]]]]]],
    ]);
  });

  it("reads the recorded PYDANTIC tool's nested titles, dates and hidden keys", () => {
    const city = { city: "Lyon", valid_from: "2026-03-01", geo_hash: "u05" };
    const town = [
      ["Town", "Lyon"],
      ["Valid from", day("2026-03-01")],
    ];
    const list = draw(
      {
        billing: city,
        lines: [{ sku: "P-1", ship_on: "2026-03-02", ship_to: city }],
        shipping: city,
        category: { name: "Tools", parent: { name: "All", parent: null } },
        reminders: ["2026-03-03"],
        slots: [["2026-03-04T09:30:00Z"]],
        note: "Ring twice",
      },
      recorded("place_order"),
      "expand",
    );
    expect(rows(list)).toEqual([
      ["Billing", town],
      [
        "Lines",
        [
          [
            [
              "1 of 1",
              [
                ["Product code", "P-1"],
                ["Ship on", day("2026-03-02")],
                ["Ship to", town],
              ],
            ],
          ],
        ],
      ],
      ["Deliver to", town],
      [
        "Category",
        [
          ["Category name", "Tools"],
          [
            "Parent",
            [
              ["Category name", "All"],
              ["Parent", "None"],
            ],
          ],
        ],
      ],
      ["Reminders", [day("2026-03-03")]],
      ["Slots", [[["1 of 1", [moment("2026-03-04T09:30:00Z")]]]]],
      ["Note", "Ring twice"],
    ]);
    expect(list?.textContent).not.toContain("u05");
  });

  it("reads the recorded kernel spec's nested choice labels", () => {
    const list = draw(
      {
        visit: { day: "2026-03-02", priority: "p1", trace: "t-1" },
        guests: [{ role: "child" }, { role: "adult" }],
      },
      recorded("book_visit"),
      "expand",
    );
    expect(rows(list)).toEqual([
      [
        "Visit",
        [
          ["Day", day("2026-03-02")],
          ["Priority", "Same day"],
        ],
      ],
      ["Guests", [[["1 of 2", [["Role", "Under 16"]]]], [["2 of 2", [["Role", "Adult"]]]]]],
    ]);
    expect(list?.textContent).not.toContain("t-1");
  });

  it("heads a numbered element with its own title, its place after it", () => {
    const properties = { people: { items: { title: "Person", properties: {} } } };
    expect(expand({ people: [{ age: 4 }] }, properties)).toEqual([
      ["People", [[["Person (1 of 1)", [["Age", "4"]]]]]],
    ]);
  });

  it("counts, and does not show, a value whose every field or element is hidden", () => {
    const hidden = { "x-hidden": true };
    const list = draw(
      { key: { secret: "s-1" }, codes: ["s-2"], rows: [{ secret: "s-3" }] },
      {
        key: { properties: { secret: hidden } },
        codes: { items: hidden },
        rows: { items: { properties: { secret: hidden } } },
      },
      "expand",
    );
    expect(rows(list)).toEqual([
      ["Key", "Fields (1)"],
      ["Codes", "Items (1)"],
      ["Rows", [[["1 of 1", "Fields (1)"]]]],
    ]);
    expect(list?.textContent).not.toContain("s-");
  });

  it("writes a key, title or value that looks like markup or a token as text", () => {
    const list = draw(
      { "<b>k</b>": { "<i>n</i>": ["<img src=x>"] }, t: [{ a: "{count} $&" }] },
      { t: { items: { title: "$& {index} <u>" } } },
      "expand",
    );
    expect(list?.querySelector("b, i, img, u")).toBeNull();
    expect(list?.querySelector("li")?.textContent).toBe("<img src=x>");
    expect(list?.textContent).toContain("$& {index} <u> (1 of 1)");
    expect(list?.textContent).toContain("{count} $&");
  });
});

describe("renderReadablePayload leaving what it drew before alone", () => {
  // The markup 0.46.0 drew, written out, so a change to it is seen here. Since then a value
  // that is not plain text names its kind as a second part.
  const row = (key: string, label: string, kind: string, text: string) =>
    `<div class="tool-call-field" part="tool-card-field" data-key="${key}">` +
    `<dt class="tool-call-field-label" part="tool-card-field-label">${label}</dt>` +
    `<dd class="tool-call-field-value" part="tool-card-field-value${kind === "text" ? "" : ` tool-card-field-value-${kind}`}" data-kind="${kind}">${text}</dd></div>`;
  const listOf = (...drawn: string[]) =>
    `<dl class="tool-call-fields" part="tool-card-fields">${drawn.join("")}</dl>`;

  it.each(["count", "expand", undefined] as const)(
    "draws a payload of plain values as in 0.46.0 under %s",
    (nested) => {
      const value = {
        invoice_id: "INV-7",
        total: 12.345,
        paid: false,
        note: null,
        when: "2026-01-01",
      };
      const properties = { when: { title: "Due", format: "date" } };
      expect(draw(value, properties, nested)?.outerHTML).toBe(
        listOf(
          row("invoice_id", "Invoice id", "text", "INV-7"),
          row("total", "Total", "text", "12.35"),
          row("paid", "Paid", "boolean", "No"),
          row("note", "Note", "empty", "None"),
          row("when", "Due", "text", day("2026-01-01")),
        ),
      );
    },
  );

  it.each(["count", undefined] as const)("draws nested values as counts under %s", (nested) => {
    expect(draw(REPRO, undefined, nested)?.outerHTML).toBe(
      listOf(
        row("name", "Name", "text", "Acme"),
        row("address", "Address", "count", "Fields (2)"),
        row("loan", "Loan", "count", "Fields (0)"),
        row("companies", "Companies", "count", "Items (1)"),
      ),
    );
  });

  it("still returns nothing for a payload with no key to list", () => {
    expect(draw({}, undefined, "expand")).toBeNull();
    expect(draw([{ a: 1 }], undefined, "expand")).toBeNull();
  });
});
