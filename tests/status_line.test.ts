import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatusLine } from "../src/ui/busy/status_line.js";

describe("StatusLine", () => {
  let node: HTMLElement;
  let line: StatusLine;
  const spinners = () => node.querySelectorAll('[part="spinner"]').length;

  beforeEach(() => {
    vi.useFakeTimers();
    node = document.createElement("p");
    line = new StatusLine(node);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("has the spinner before the words of what is under way, and none before what came of it", () => {
    line.say("Refreshing...", "busy");
    expect([node.textContent, spinners()]).toEqual(["Refreshing...", 1]);
    expect((node.firstChild as Element).matches('[part="spinner"]')).toBe(true);
    line.say("Refreshed.");
    expect([node.textContent, spinners()]).toEqual(["Refreshed.", 0]);
  });

  it("says a late one after 300 ms, keeps its room until then, and never once it is over", () => {
    line.say("Loading...", "late");
    vi.advanceTimersByTime(299);
    expect([node.textContent, node.className]).toEqual(["", "waiting"]);
    vi.advanceTimersByTime(1);
    expect([node.textContent, spinners()]).toEqual(["Loading...", 1]);
    line.say("");
    expect([node.childNodes.length, node.className]).toEqual([0, ""]);

    line.say("Loading...", "late");
    line.say("Failed.");
    vi.advanceTimersByTime(1000);
    expect([node.textContent, spinners()]).toEqual(["Failed.", 0]);
  });

  it("neither writes nor waits anew when it is told the same again", () => {
    line.say("Loading...", "late");
    vi.advanceTimersByTime(200);
    line.say("Loading...", "late");
    vi.advanceTimersByTime(100);
    const first = node.firstChild;
    expect(first?.textContent).toBe("Loading...");
    line.say("Loading...", "late");
    expect(node.firstChild).toBe(first);
  });

  it("writes the same words again where they now say that it is over", () => {
    line.say("Sharing", "busy");
    line.say("Sharing");
    expect([node.textContent, spinners()]).toEqual(["Sharing", 0]);
  });

  it.each(["busy", "late"] as const)(
    "has no spinner beside words a host emptied (%s)",
    (manner) => {
      line.say("", manner);
      vi.advanceTimersByTime(1000);
      expect([node.childNodes.length, node.className]).toEqual([0, ""]);
    },
  );
});
