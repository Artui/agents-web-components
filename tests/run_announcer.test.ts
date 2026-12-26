import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANNOUNCE_CLEAR_MS } from "../src/constants.js";
import { RunAnnouncer } from "../src/ui/progress/run_announcer.js";

/** An announcer, and the text of its region now. */
function announcing() {
  const announcer = new RunAnnouncer();
  announcer.mount();
  return { announcer, text: () => announcer.region.textContent };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the same words announced again before they were cleared", () => {
  it("are taken out for a moment, and then said again", () => {
    const { announcer, text } = announcing();
    announcer.announce("Waiting to send");
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS - 1);
    announcer.announce("Waiting to send");

    expect(text()).toBe("");
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    expect(text()).toBe("Waiting to send");
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    expect(text()).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stay out while a third announcement of them comes", () => {
    const { announcer, text } = announcing();
    announcer.announce("Waiting to send");
    announcer.announce("Waiting to send");
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS - 1);
    announcer.announce("Waiting to send");

    expect(text()).toBe("");
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    expect(text()).toBe("Waiting to send");
  });

  it("give way to other words", () => {
    const { announcer, text } = announcing();
    announcer.announce("Waiting to send");
    announcer.announce("Waiting to send");
    announcer.announce("Stopped");

    expect(text()).toBe("Stopped");
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    expect(text()).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("are not said once the element is gone", () => {
    const { announcer, text } = announcing();
    announcer.announce("Waiting to send");
    announcer.announce("Waiting to send");
    announcer.dispose();
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS * 3);

    expect(text()).toBe("");
  });
});

it("the same words are said at once when the region was cleared in between", () => {
  const { announcer, text } = announcing();
  announcer.announce("Waiting to send");
  vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
  announcer.announce("Waiting to send");

  expect(text()).toBe("Waiting to send");
});
