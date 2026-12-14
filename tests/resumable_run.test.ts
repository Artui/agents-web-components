import { describe, expect, it } from "vitest";
import type { RunRow } from "../src/core/run_index.js";
import { resumableRun } from "../src/ui/history/resumable_run.js";

const run = (run_id: string, thread_id: string | undefined, continuable = true) =>
  ({ run_id, thread_id, continuable, parent_run_id: null, started_at: null }) as RunRow;

describe("resumableRun", () => {
  it("is the first row of the thread, past newer runs of others", () => {
    expect(resumableRun([run("x", "other"), run("b", "t"), run("a", "t")], "t")).toBe("b");
  });

  it("is none when that row cannot be continued, whatever the older ones allow", () => {
    expect(resumableRun([run("b", "t", false), run("a", "t")], "t")).toBeNull();
  });

  it("is none when no row names the thread", () => {
    expect(resumableRun([run("a", undefined)], "t")).toBeNull();
    expect(resumableRun([], "t")).toBeNull();
  });
});
