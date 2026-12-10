import { describe, expect, it } from "vitest";
import { parseSheetDetents } from "../src/ui/placement/parse_sheet_detents.js";

describe("parseSheetDetents", () => {
  it("defaults to 0.6 and 1 without the attribute", () => {
    expect(parseSheetDetents(null)).toEqual([0.6, 1]);
  });

  it("splits on spaces or commas, sorts and dedupes", () => {
    expect(parseSheetDetents("0.5 1")).toEqual([0.5, 1]);
    expect(parseSheetDetents(" 1, 0.25,0.5  0.25 ")).toEqual([0.25, 0.5, 1]);
    expect(parseSheetDetents("0.5,,1")).toEqual([0.5, 1]);
  });

  it("keeps a list without 1, which then never goes modal", () => {
    expect(parseSheetDetents("0.7,0.3")).toEqual([0.3, 0.7]);
  });

  it.each(["", "   ", "0", "-0.5", "1.2", "abc", "0.5 x", ",0.5", "Infinity", "NaN"])(
    "treats %j as invalid, whole",
    (raw) => {
      expect(parseSheetDetents(raw)).toEqual([0.6, 1]);
    },
  );

  it("returns a fresh array each call", () => {
    const first = parseSheetDetents(null);
    first.push(0.9);
    expect(parseSheetDetents(null)).toEqual([0.6, 1]);
  });
});
