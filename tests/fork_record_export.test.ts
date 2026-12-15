import { afterEach, describe, expect, it } from "vitest";
import { type ForkRecord, SessionStorageStore } from "../src/index.js";

afterEach(() => {
  sessionStorage.clear();
});

describe("ForkRecord", () => {
  it("is what the package root's store keeps of a fork, before its first turn and after", () => {
    const store = new SessionStorageStore();
    const records: ForkRecord[] = [
      { run: "run-1", first: null },
      { run: "run-1", first: "u-1" },
    ];
    for (const record of records) {
      store.saveFork("t", record);
      expect(store.loadFork("t")).toEqual(record);
    }
  });
});
