import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cell,
  declaredKeys,
  defaultCell,
  PAGE,
  renderTable,
  SOURCES,
  spliceTable,
} from "../scripts/strings_table.mjs";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

/** docs/i18n.md's key table, generated from src/ui/ui_strings.ts, against the source. */

const [UI_STRINGS, CONNECTOR_TYPES, NAMED_AGENT_TYPES] = SOURCES.map((path) =>
  readFileSync(path, "utf8"),
);
const TABLE = renderTable(
  UI_STRINGS ?? "",
  CONNECTOR_TYPES ?? "",
  NAMED_AGENT_TYPES ?? "",
  DEFAULT_UI_STRINGS,
);

describe("the strings key table", () => {
  it("is the table the source generates (run node scripts/strings_table.mjs)", () => {
    const page = readFileSync(PAGE, "utf8");
    expect(spliceTable(page, TABLE)).toBe(page);
  });

  it("has a row for every key the defaults carry, and no other", () => {
    const keys = [
      ...declaredKeys(UI_STRINGS ?? "", "UiStrings"),
      ...declaredKeys(CONNECTOR_TYPES ?? "", "ConnectorsStrings"),
      ...declaredKeys(NAMED_AGENT_TYPES ?? "", "NamedAgentsStrings"),
    ]
      .filter((key) => !key.pattern)
      .map((key) => key.key);
    expect(keys.length).toBe(new Set(keys).size);
    expect([...keys].sort()).toEqual(Object.keys(DEFAULT_UI_STRINGS).sort());
  });

  it("goes stale when a default changes", () => {
    const page = readFileSync(PAGE, "utf8");
    const changed = renderTable(UI_STRINGS ?? "", CONNECTOR_TYPES ?? "", NAMED_AGENT_TYPES ?? "", {
      ...DEFAULT_UI_STRINGS,
      send: "Absenden",
    });
    expect(spliceTable(page, changed)).not.toBe(page);
  });

  it("reads a key's doc comment, one line or several, and a pattern key", () => {
    const source = [
      "export interface Sample {",
      "  /** One line. */",
      "  one: string;",
      "  /**",
      "   * Two",
      "   * lines.",
      "   */",
      '  "a:b": string;',
      "  bare: string;",
      // biome-ignore lint/suspicious/noTemplateCurlyInString: TypeScript source text, an index signature.
      "  [scope: `p:${string}`]: string | undefined;",
      "}",
    ].join("\n");
    expect(declaredKeys(source, "Sample")).toEqual([
      { key: "one", doc: "One line.", pattern: false },
      { key: "a:b", doc: "Two lines.", pattern: false },
      { key: "bare", doc: "", pattern: false },
      { key: "p:<name>", doc: "", pattern: true },
    ]);
    expect(() => declaredKeys(source, "Missing")).toThrow("no interface Missing");
  });

  it("makes a cell safe for a table", () => {
    expect(cell("See {@link expand}; a|b <x> with {n} and `{kept}|`")).toBe(
      "See `expand`; a\\|b &lt;x> with `{n}` and `{kept}|`",
    );
    expect(defaultCell(undefined)).toBe("none");
    expect(defaultCell("")).toBe("empty");
    expect(defaultCell("{n}m ago")).toBe("`{n}m ago`");
    expect(defaultCell("\u26A0 <b> & \u{1F600}")).toBe(
      "<code>&#x26A0; &lt;b> &amp; &#x1F600;</code>",
    );
    expect(() => defaultCell("a|b")).toThrow("cannot hold");
    expect(() => spliceTable("no markers", TABLE)).toThrow("strings-table");
  });
});
