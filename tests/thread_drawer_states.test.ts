import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ThreadMeta } from "../src/core/conversation_store.js";
import { ThreadDrawer } from "../src/ui/history/thread_drawer.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const ROWS: readonly ThreadMeta[] = ["Flights", "Hotels"].map((title, at) => ({
  threadId: `t${at + 1}`,
  title,
  updatedAt: Date.now(),
  preview: "",
}));
const again = async (): Promise<void> => {};

describe("the drawer's three states", () => {
  let drawer: ThreadDrawer;
  const find = (part: string): HTMLElement | null =>
    drawer.element.querySelector<HTMLElement>(`[part~="${part}"]`);
  const press = (part: string): void => find(part)?.click();
  const rows = (): (string | null | undefined)[] =>
    [...drawer.element.querySelectorAll(".drawer-row-title")].map((title) => title.textContent);

  beforeEach(() => {
    vi.useFakeTimers();
    drawer = new ThreadDrawer({
      onSelect: vi.fn(),
      onNew: vi.fn(),
      onRename: vi.fn(),
      onDelete: vi.fn(),
    });
    document.body.append(drawer.element);
    drawer.open();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("says that it loads once that takes a moment, and never that there are none", () => {
    drawer.setThreads([], "");
    drawer.setLoading();
    expect(find("drawer-empty")).toBeNull();
    vi.advanceTimersByTime(300);
    expect(find("list-notice")?.textContent).toBe("Loading conversations...");
    drawer.setThreads([], "");
    expect(find("list-notice")?.textContent).toBe("");
    expect(find("drawer-empty")?.textContent).toBe("No conversations yet.");
  });

  it("keeps its rows through a refresh, and says nothing over them", () => {
    drawer.setThreads(ROWS, "");
    drawer.setLoading();
    vi.advanceTimersByTime(1000);
    expect(rows()).toEqual(["Flights", "Hotels"]);
    expect(find("list-notice")?.textContent).toBe("");
  });

  it("says that it could not load, in place of the empty text", () => {
    drawer.setThreads([], "", again);
    expect(find("load-failure-text")?.textContent).toBe("Conversations could not be loaded.");
    expect(find("drawer-empty")).toBeNull();
    drawer.setLoading();
    expect(find("load-failure-text")).not.toBeNull();
    expect(find("drawer-empty")).toBeNull();
  });

  it("says over the rows it still has that they may be out of date, in the strings it is given", () => {
    drawer.setThreads(ROWS, "", again);
    expect(find("load-failure-text")?.textContent).toBe(DEFAULT_UI_STRINGS.threadsOutdated);
    expect(rows()).toEqual(["Flights", "Hotels"]);
    drawer.setStrings({ ...DEFAULT_UI_STRINGS, threadsOutdated: "Veraltet." });
    expect(find("load-failure-text")?.textContent).toBe("Veraltet.");
  });

  it("asks again on a press, and gives the focus to New chat once the list is there", async () => {
    const asked = vi.fn(async () => drawer.setThreads(ROWS, ""));
    drawer.setThreads([], "", asked);
    find("load-failure-retry")?.focus();
    press("load-failure-retry");
    await vi.advanceTimersByTimeAsync(0);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(find("load-failure")).toBeNull();
    expect(document.activeElement).toBe(find("drawer-new"));
  });

  it("still says that a filter matches nothing over a list that could not be refreshed", () => {
    drawer.setSearchMode("always");
    drawer.setThreads(ROWS, "", again);
    const filter = find("drawer-filter") as HTMLInputElement;
    filter.value = "zzz";
    filter.dispatchEvent(new Event("input"));
    expect(find("drawer-empty")?.textContent).toBe(DEFAULT_UI_STRINGS.noMatches);
  });

  it.each([
    ["rename", null, "This conversation could not be renamed."],
    ["rename", "too long", "This conversation could not be renamed: too long"],
    ["delete", null, "This conversation could not be deleted."],
    ["delete", "a child runs", "This conversation could not be deleted: a child runs"],
  ] as const)("says under its row that a %s was refused (%s)", (change, reason, text) => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("t1", change, reason);
    const line = find("drawer-row-refused") as HTMLElement;
    expect(line.textContent).toBe(text);
    expect(line.getAttribute("role")).toBe("alert");
    expect(line.previousElementSibling?.textContent).toContain("Flights");
    // The refresh that puts the row back draws the list again.
    drawer.setThreads(ROWS, "");
    expect(find("drawer-row-refused")).toBe(line);
  });

  it("says it at the top when the row is not listed", () => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("gone", "delete", null);
    expect(find("drawer-list")?.firstElementChild).toBe(find("drawer-row-refused"));
  });

  it.each([
    ["the next rename", () => press("drawer-row-rename")],
    ["the next delete", () => press("drawer-row-delete")],
    ["a close", () => drawer.close()],
  ])("drops it at %s", (_what, act) => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("t1", "delete", null);
    act();
    expect(find("drawer-row-refused")).toBeNull();
    drawer.setThreads(ROWS, "");
    expect(find("drawer-row-refused")).toBeNull();
  });

  it("holds one refusal at a time", () => {
    drawer.setThreads(ROWS, "");
    drawer.setRefused("t1", "delete", null);
    drawer.setRefused("t2", "rename", null);
    expect(drawer.element.querySelectorAll(".drawer-row-refused")).toHaveLength(1);
  });
});
