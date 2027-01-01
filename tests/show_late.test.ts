import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showLate } from "../src/ui/busy/show_late.js";

describe("showLate", () => {
  let place: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    place = document.createElement("div");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("draws nothing for a load that ends within 300 ms", () => {
    const done = showLate(place, "Loading...");
    vi.advanceTimersByTime(299);
    expect(place.childElementCount).toBe(0);
    done();
    vi.advanceTimersByTime(1000);
    expect(place.childElementCount).toBe(0);
  });

  it("says a longer one after its place's own content, with a spinner, until it ends", () => {
    place.textContent = "Before. ";
    const done = showLate(place, "Loading...");
    vi.advanceTimersByTime(300);
    expect(place.textContent).toBe("Before. Loading...");
    expect(place.querySelectorAll('p > [part="spinner"]')).toHaveLength(1);
    done();
    expect(place.textContent).toBe("Before. ");
    done();
    expect(place.textContent).toBe("Before. ");
  });

  it("tells its caller once the line is there, and not for a load that ended first", () => {
    const told: string[] = [];
    const tell = () => told.push(place.textContent);
    showLate(place, "Loading...", tell)();
    vi.advanceTimersByTime(300);
    expect(told).toEqual([]);
    showLate(place, "Loading...", tell);
    vi.advanceTimersByTime(300);
    expect(told).toEqual(["Loading..."]);
  });
});
