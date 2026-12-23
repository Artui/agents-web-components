import { describe, expect, it } from "vitest";
import { exportFileName } from "../src/widget/export_file_name.js";
import type { WidgetExport } from "../src/widget/types.js";

function named(title: string, item = "", change: Partial<WidgetExport> = {}): string {
  const data = { title: item, columns: [], rows: [] };
  const exported = { id: "1", title, data, readAt: null, withheld: false, unread: false };
  return exportFileName({ ...exported, ...change }, "{title} (incomplete)");
}

describe("exportFileName", () => {
  it.each([
    ["Open invoices", "Per month", "Open invoices - Per month"],
    ["Open invoices", "", "Open invoices"],
    ["", "Per month", "Per month"],
    ["Per month", "Per month", "Per month"],
    ["", "", "widget"],
    ["../../etc/passwd", "", "etc passwd"],
    ['a/b\\c:d*e?f"g<h>i|j', "", "a b c d e f g h i j"],
    ["one\ntwo\u0000three", "", "one two three"],
    ["invoice\u202Efdp.exe", "", "invoice fdp.exe"],
    [".hidden. ", "", "hidden"],
    ["Faturação de março", "", "Faturação de março"],
    ["///", "", "widget"],
  ])("makes a name of %j and %j", (title, item, name) => {
    expect(named(title, item)).toBe(name);
  });

  it("cuts a long one between characters", () => {
    expect(named("\u{1F4C8}".repeat(200))).toBe("\u{1F4C8}".repeat(80));
  });

  it.each([{ withheld: true }, { unread: true }])("says that data is missing: %j", (change) => {
    expect(named("Sales", "", change)).toBe("Sales (incomplete)");
  });
});
