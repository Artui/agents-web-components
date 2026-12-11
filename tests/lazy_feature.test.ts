import { describe, expect, it } from "vitest";
import { LazyFeature } from "../src/core/lazy_feature.js";

describe("LazyFeature", () => {
  it("loads once however many ask before it lands, and holds what it loaded", async () => {
    let loads = 0;
    const feature = new LazyFeature(async () => {
      loads += 1;
      return { n: loads };
    });
    expect(feature.current).toBeNull();
    const [a, b] = await Promise.all([feature.get(), feature.get()]);
    expect(a).toBe(b);
    expect(await feature.get()).toBe(a);
    expect(feature.current).toBe(a);
    expect(loads).toBe(1);
  });

  it("forgets a failed load, so the next use tries again", async () => {
    let loads = 0;
    const feature = new LazyFeature(async () => {
      loads += 1;
      if (loads === 1) {
        throw new Error("chunk missing");
      }
      return "loaded";
    });
    await expect(feature.get()).rejects.toThrow("chunk missing");
    expect(feature.current).toBeNull();
    expect(await feature.get()).toBe("loaded");
    expect(loads).toBe(2);
  });
});
