import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListNotice } from "../src/ui/history/list_notice.js";

describe("ListNotice", () => {
  let notice: ListNotice;
  let next: HTMLButtonElement;
  const retry = (): HTMLButtonElement =>
    notice.element.querySelector("button") as HTMLButtonElement;

  beforeEach(() => {
    vi.useFakeTimers();
    notice = new ListNotice();
    next = document.createElement("button");
    document.body.append(notice.element, next);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("is pending from the start of a load, and says so after 300 ms, once", () => {
    expect(notice.pending).toBe(false);
    notice.loading("Loading...");
    notice.loading("Loading...");
    expect(notice.pending).toBe(true);
    expect(notice.element.childElementCount).toBe(0);
    vi.advanceTimersByTime(300);
    expect(notice.element.textContent).toBe("Loading...");
    expect(notice.element.getAttribute("role")).toBe("status");
  });

  it("never says it of a load that ends sooner", () => {
    notice.loading("Loading...");
    notice.clear(next);
    vi.advanceTimersByTime(1000);
    expect(notice.element.childElementCount).toBe(0);
    expect(notice.pending).toBe(false);
  });

  it("says a failure in place of the load, and keeps it through the next load", () => {
    notice.loading("Loading...");
    vi.advanceTimersByTime(300);
    notice.failed("Failed.", "Try again", async () => {});
    expect(notice.element.textContent).toBe("Failed.Try again");
    notice.loading("Loading...");
    vi.advanceTimersByTime(300);
    expect(notice.element.textContent).toBe("Failed.Try again");
    expect(notice.pending).toBe(true);
  });

  it("leaves a failure nobody pressed as it stands, unless its words change", () => {
    notice.failed("Failed.", "Try again", async () => {});
    const shown = retry();
    notice.failed("Failed.", "Try again", async () => {});
    expect(retry()).toBe(shown);
    notice.failed("Out of date.", "Try again", async () => {});
    expect(retry()).not.toBe(shown);
    expect(document.activeElement).toBe(document.body);
  });

  it("is busy while it asks again, says a second failure anew and keeps focus on the button", async () => {
    const again = vi.fn(async () => {
      notice.failed("Failed.", "Try again", again);
    });
    let answer = (): void => {};
    const asked = new Promise<void>((resolve) => {
      answer = resolve;
    });
    notice.failed("Failed.", "Try again", () => asked.then(again));
    const first = retry();
    first.focus();
    first.click();
    expect(first.getAttribute("aria-busy")).toBe("true");
    answer();
    await vi.waitFor(() => expect(retry()).not.toBe(first));
    expect(again).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(retry());
    expect(retry().getAttribute("aria-busy")).not.toBe("true");
  });

  it("hands the focus its button had to the control it is given, and takes none otherwise", () => {
    notice.failed("Failed.", "Try again", async () => {});
    notice.clear(next);
    expect(document.activeElement).toBe(document.body);
    notice.failed("Failed.", "Try again", async () => {});
    retry().focus();
    notice.clear(next);
    expect(document.activeElement).toBe(next);
  });
});
