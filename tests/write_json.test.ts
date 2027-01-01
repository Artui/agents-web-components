import { describe, expect, it } from "vitest";
import { writeJson } from "../src/ui/progress/write_json.js";

/** `inside` within `levels` objects, one in another. */
function within(levels: number, inside: unknown): unknown {
  let value = inside;
  for (let level = 0; level < levels; level += 1) {
    value = { n: value };
  }
  return value;
}

const MIXED = {
  text: 'a "b"\n\u007f\ud800',
  empty: [{}, [], "", null],
  numbers: [0, -1.5, 1e300, Number.NaN],
  "": { gone: undefined, kept: [undefined, true] },
  // What a view can post that is not plain JSON.
  when: new Date(0),
  boxed: Object(7),
};

describe("writeJson", () => {
  it("writes what JSON.stringify does, indented as asked, to a hundred levels", () => {
    expect(writeJson(MIXED, 2)).toBe(JSON.stringify(MIXED, null, 2));
    expect(writeJson(MIXED)).toBe(JSON.stringify(MIXED));
    const last = within(99, { end: 1 });
    expect(writeJson(last, 2)).toBe(JSON.stringify(last, null, 2));
  });

  it("writes a deeper one on one line, each value as JSON.stringify writes it", () => {
    const deep = within(100, MIXED);
    expect(writeJson(deep, 2)).toBe(JSON.stringify(deep));
    const list = [1, within(100, 2), 3];
    expect(writeJson(list, 2)).toBe(JSON.stringify(list));
  });

  it("writes one value in two places twice", () => {
    const shared = { a: 1 };
    const deep = within(100, [shared, shared]);
    expect(writeJson(deep)).toBe(JSON.stringify(deep));
  });

  it("asks a deeper one's own toJSON what to write, as JSON.stringify does", () => {
    // What a host can hand a card: a value that says how it is written.
    const deep = within(100, { minor: 250, toJSON: () => "2.50 EUR" });
    expect(writeJson(deep)).toBe(JSON.stringify(deep));
  });

  it("throws for a value that holds itself, as JSON.stringify does", () => {
    const loop: Record<string, unknown> = {};
    loop["self"] = { loop };
    expect(() => writeJson(loop)).toThrow(TypeError);
  });
});
