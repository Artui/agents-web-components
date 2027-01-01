import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunRow } from "../src/core/run_index.js";
import { CheckpointMenu } from "../src/ui/history/checkpoint_menu.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const RUN: RunRow = {
  run_id: "r1",
  thread_id: "t1",
  parent_run_id: null,
  started_at: null,
  continuable: true,
  preview: "Flights",
};
const again = async (): Promise<void> => {};

describe("the checkpoint panel's three states", () => {
  let menu: CheckpointMenu;
  const find = (part: string): HTMLElement | null =>
    menu.element.querySelector<HTMLElement>(`[part~="${part}"]`);

  beforeEach(() => {
    vi.useFakeTimers();
    menu = new CheckpointMenu(() => {});
    document.body.append(menu.element);
    menu.open();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("says that it loads once that takes a moment, and never that there is nothing", () => {
    menu.setRuns([]);
    menu.setLoading();
    expect(find("checkpoints-empty")).toBeNull();
    vi.advanceTimersByTime(300);
    expect(find("list-notice")?.textContent).toBe("Loading runs...");
    menu.setRuns([]);
    expect(find("list-notice")?.textContent).toBe("");
    expect(find("checkpoints-empty")?.textContent).toBe("Nothing to continue yet.");
  });

  it("says that the runs could not be loaded, in place of the empty text", () => {
    menu.setFailed(again);
    expect(find("load-failure-text")?.textContent).toBe(
      "The runs to continue could not be loaded.",
    );
    expect(find("checkpoints-empty")).toBeNull();
  });

  it("keeps the runs it has through a refresh and a failed one", () => {
    menu.setRuns([RUN], "r1");
    menu.setLoading();
    vi.advanceTimersByTime(1000);
    expect(find("list-notice")?.textContent).toBe("");
    menu.setFailed(again);
    expect(find("load-failure-text")?.textContent).toBe(DEFAULT_UI_STRINGS.checkpointsOutdated);
    expect(find("checkpoint-label")?.textContent).toBe("Flights");
    expect(find("checkpoint-resume")).not.toBeNull();
    menu.setStrings({ ...DEFAULT_UI_STRINGS, checkpointsOutdated: "Veraltet." });
    expect(find("load-failure-text")?.textContent).toBe("Veraltet.");
  });

  it("asks again on a press, and keeps the focus in the panel", async () => {
    const asked = vi.fn(async () => menu.setRuns([RUN]));
    menu.setFailed(asked);
    find("load-failure-retry")?.focus();
    find("load-failure-retry")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(find("load-failure")).toBeNull();
    expect(document.activeElement).toBe(menu.element);
  });
});
