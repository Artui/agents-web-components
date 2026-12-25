import { describe, expect, it } from "vitest";
import { ToldCalls } from "../src/core/told_calls.js";

/** A record over one stored value, which a test reads and sets. */
function record(stored: string | null = null): {
  told: ToldCalls;
  kept: { value: string | null };
} {
  const kept = { value: stored };
  const told = new ToldCalls(
    () => kept.value,
    (value) => {
      kept.value = value;
    },
  );
  return { told, kept };
}

describe("ToldCalls", () => {
  it("tells a call of one thread from the same id on another", () => {
    const { told } = record();
    told.add("t1", ["c1"]);

    expect(told.has("t1", "c1")).toBe(true);
    expect(told.has("t2", "c1")).toBe(false);
    expect(told.has("t1", "c2")).toBe(false);
  });

  it("reads back what another record of the same tab wrote", () => {
    const { told, kept } = record();
    told.add("t1", ["c1"]);

    expect(record(kept.value).told.has("t1", "c1")).toBe(true);
  });

  it("writes nothing for no calls", () => {
    const { told, kept } = record();
    told.add("t1", []);
    told.adopt(null);

    expect(kept.value).toBeNull();
  });

  it("keeps the last 200", () => {
    const { told, kept } = record();
    told.add(
      "t1",
      Array.from({ length: 201 }, (_, index) => `c${index}`),
    );

    expect(told.has("t1", "c0")).toBe(false);
    expect(told.has("t1", "c1")).toBe(true);
    expect(JSON.parse(kept.value ?? "")).toHaveLength(200);
  });

  it.each(["not json", "{}", "null", "[1, null]"])("starts empty from a stored %s", (stored) => {
    const { told, kept } = record(stored);
    told.add("t1", ["c1"]);

    expect(JSON.parse(kept.value ?? "")).toEqual(['["t1","c1"]']);
  });

  it("joins what it holds, what was kept without the key and what the key holds", () => {
    const { told, kept } = record();
    told.add("t1", ["held"]);
    kept.value = '["[\\"t1\\",\\"theirs\\"]"]';
    told.adopt('["[\\"t1\\",\\"before\\"]"]');

    const next = record(kept.value).told;
    expect(
      ["held", "theirs", "before"].map((id) => [told.has("t1", id), next.has("t1", id)]),
    ).toEqual([
      [true, true],
      [true, true],
      [true, true],
    ]);
  });

  it("writes nothing once closed", () => {
    const { told, kept } = record();
    told.add("t1", ["c1"]);
    const before = kept.value;
    told.close();
    told.add("t1", ["c2"]);

    expect(kept.value).toBe(before);
  });
});
