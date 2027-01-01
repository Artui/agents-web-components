import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inTime } from "../src/core/utils.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("inTime", () => {
  it("gives what is answered, and leaves no timer behind", async () => {
    const answer = inTime(new AbortController().signal, async () => "answered", "none");
    await expect(answer).resolves.toBe("answered");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("passes a failed request on, and leaves no timer or listener behind", async () => {
    const caller = new AbortController();
    const added = vi.spyOn(caller.signal, "addEventListener");
    const removed = vi.spyOn(caller.signal, "removeEventListener");
    const failure = new Error("No answer.");

    const answer = inTime<string>(caller.signal, () => Promise.reject(failure), "none");
    await expect(answer).rejects.toBe(failure);

    expect(vi.getTimerCount()).toBe(0);
    expect(removed.mock.calls).toEqual(added.mock.calls);
  });

  it("gives `none` once the answer takes too long, and cancels the request", async () => {
    let asked: AbortSignal | undefined;
    const answer = inTime<string>(
      new AbortController().signal,
      (signal) => {
        asked = signal;
        return new Promise(() => {});
      },
      "none",
      1000,
    );
    await vi.advanceTimersByTimeAsync(999);
    expect(asked?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(answer).resolves.toBe("none");
    expect(asked?.aborted).toBe(true);
  });

  it("cancels the request with the caller's signal, aborted before or during it", async () => {
    const seen: boolean[] = [];
    const ask = async (signal: AbortSignal): Promise<string> => {
      seen.push(signal.aborted);
      await Promise.resolve();
      seen.push(signal.aborted);
      return "answered";
    };
    await inTime(AbortSignal.abort(), ask, "none");
    const during = new AbortController();
    const answer = inTime(during.signal, ask, "none");
    during.abort();
    await answer;
    expect(seen).toEqual([true, true, false, true]);
  });
});
