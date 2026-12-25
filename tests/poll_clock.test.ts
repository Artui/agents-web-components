import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PollClock } from "../src/core/poll_clock.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** When, in ms, a wait begun now ends under the interval `value`. */
async function waited(value: string | null): Promise<number> {
  const run = vi.fn();
  const began = performance.now();
  new PollClock(() => value).wait(() => run(performance.now() - began));
  await vi.advanceTimersByTimeAsync(3_600_000);
  expect(run).toHaveBeenCalledOnce();
  return run.mock.calls[0]?.[0] as number;
}

describe("PollClock", () => {
  it.each([
    ["1", 1000],
    ["2.5", 2500],
    ["30", 30_000],
    ["3600", 3_600_000],
  ])("waits as many seconds as an interval of %s says", async (value, ms) => {
    expect(await waited(value)).toBe(ms);
  });

  it.each([null, "", "0", "0.99", "-10", "10s", "often", "Infinity", "3601", "5000", "2147484"])(
    "waits five seconds for an interval of %s",
    async (value) => {
      expect(await waited(value)).toBe(5000);
    },
  );

  it("waits five seconds when it is given no interval", async () => {
    const run = vi.fn();
    new PollClock().wait(run);
    await vi.advanceTimersByTimeAsync(4999);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledOnce();
  });

  it("ends a running wait at a changed interval, counted from when it began", async () => {
    let value = "60";
    const clock = new PollClock(() => value);
    const first = vi.fn();
    const second = vi.fn();
    clock.wait(first);
    await vi.advanceTimersByTimeAsync(8000);
    clock.wait(second);
    value = "10";
    clock.changed();
    await vi.advanceTimersByTimeAsync(1999);
    expect(first).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();

    value = "20";
    clock.changed();
    await vi.advanceTimersByTimeAsync(17_999);
    expect(second).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(second).toHaveBeenCalledOnce();
    expect(first).toHaveBeenCalledOnce();
  });

  it("ends a wait at once that has already lasted as long as the new interval", async () => {
    let value = "60";
    const clock = new PollClock(() => value);
    const run = vi.fn();
    clock.wait(run);
    await vi.advanceTimersByTimeAsync(30_000);
    value = "5";
    clock.changed();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledOnce();
  });

  it("runs nothing once cancelled, nor when the interval changes after that or after its end", async () => {
    const clock = new PollClock(() => "2");
    const cancelled = vi.fn();
    const ended = vi.fn();
    clock.wait(cancelled)();
    clock.wait(ended);
    await vi.advanceTimersByTimeAsync(2000);
    clock.changed();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(cancelled).not.toHaveBeenCalled();
    expect(ended).toHaveBeenCalledOnce();
  });
});
