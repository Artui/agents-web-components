// @vitest-environment node
import { describe, expect, it } from "vitest";
import { SCENARIOS } from "../demo/app/scenarios.js";
import { SLOW, scenarioShard, seconds } from "../demo/scenario-shard.mjs";

interface Scenario {
  slug: string;
  prompts: unknown[];
}
const scenarios = SCENARIOS as Scenario[];
const parts = (count: number): Scenario[][] =>
  Array.from({ length: count }, (_, i) => scenarioShard(scenarios, `${i + 1}/${count}`));

describe("scenarioShard", () => {
  it("is every scenario without a shard", () => {
    expect(scenarioShard(scenarios, undefined)).toEqual(scenarios);
  });

  it.each([1, 2, 3, 7, SCENARIOS.length])(
    "puts each scenario in exactly one of %i parts",
    (count) => {
      const walked = parts(count);
      expect(walked.every((part) => part.length > 0)).toBe(true);
      expect(
        walked
          .flat()
          .map(({ slug }) => slug)
          .sort(),
      ).toEqual(scenarios.map(({ slug }) => slug).sort());
    },
  );

  it("keeps the page's order in a part", () => {
    for (const part of parts(3)) {
      const places = part.map((scenario) => scenarios.indexOf(scenario));
      expect(places).toEqual([...places].sort((a, b) => a - b));
    }
  });

  it("shares out the scenarios it knows to be slow", () => {
    expect(scenarios.map(({ slug }) => slug)).toEqual(expect.arrayContaining(Object.keys(SLOW)));
    const known: Readonly<Record<string, number>> = SLOW;
    const loads = parts(3).map((part) =>
      part.reduce((sum, scenario) => sum + (known[scenario.slug] ?? seconds(scenario)), 0),
    );
    // The last scenarios given out are the shortest, so no part is more than one of those ahead.
    expect(Math.max(...loads) - Math.min(...loads)).toBeLessThan(10);
  });

  it.each(["", "3", "0/3", "4/3", "1/0", "1/3x", "-1/3", "1.5/3", " 1/3"])(
    "refuses %j",
    (shard) => {
      expect(() => scenarioShard(scenarios, shard)).toThrow("is not a part such as 1/3");
    },
  );

  it("refuses more parts than there are scenarios, where one would walk nothing", () => {
    expect(() => scenarioShard(scenarios, `1/${scenarios.length + 1}`)).toThrow(
      "more parts than there are",
    );
  });
});
