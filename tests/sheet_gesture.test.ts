import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableSheetGesture, type SheetGestureOptions } from "../src/ui/placement/sheet_gesture.js";

const BASIS = 1000;

interface Harness {
  readonly handle: HTMLButtonElement;
  readonly strip: HTMLDivElement;
  readonly header: HTMLDivElement;
  readonly control: HTMLButtonElement;
  readonly list: HTMLDivElement;
  readonly calls: string[];
  readonly controller: AbortController;
  readonly setHeight: (px: number) => void;
}

let now = 0;

function mount(over: Partial<SheetGestureOptions> = {}, height = 600): Harness {
  const panel = document.createElement("div");
  const handle = document.createElement("button");
  const header = document.createElement("div");
  const control = document.createElement("button");
  const list = document.createElement("div");
  const strip = document.createElement("div");
  header.appendChild(control);
  panel.append(handle, strip, header, list);
  document.body.appendChild(panel);
  let current = height;
  Object.defineProperty(panel, "offsetHeight", { get: () => current });
  const calls: string[] = [];
  const controller = new AbortController();
  enableSheetGesture({
    handle,
    header,
    strip,
    peeking: () => false,
    open: () => calls.push("open"),
    list,
    panel,
    detents: () => [0.6, 1],
    dismissible: () => true,
    basis: () => BASIS,
    drag: (px) => calls.push(`drag ${px}`),
    settle: (detent) => calls.push(`settle ${detent}`),
    close: () => calls.push("close"),
    signal: controller.signal,
    ...over,
  });
  return {
    handle,
    strip,
    header,
    control,
    list,
    calls,
    controller,
    setHeight: (px) => {
      current = px;
    },
  };
}

function pointer(type: string, y: number, button = 0, pointerId = 1): Event {
  const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
  Object.assign(event, { clientX: 10, clientY: y, button, pointerId });
  return event;
}

/** A touch event whose fingers are numbered from `first`; `changed` defaults to all of them. */
function touch(
  type: string,
  ys: number[],
  cancelable = true,
  first = 0,
  changed?: number[],
): Event {
  const event = new Event(type, { bubbles: true, cancelable });
  const points = ys.map((clientY, index) => ({ clientX: 10, clientY, identifier: first + index }));
  const lifted =
    changed === undefined ? points : points.filter((p) => changed.includes(p.identifier));
  Object.assign(event, { touches: type === "touchend" ? [] : points, changedTouches: lifted });
  return event;
}

/** Press at 100, move through each [y, ms] step, release at the last y. */
function drag(target: EventTarget, steps: [number, number][], end = "pointerup"): void {
  now = 0;
  target.dispatchEvent(pointer("pointerdown", 100));
  let y = 100;
  for (const [nextY, at] of steps) {
    now = at;
    y = nextY;
    window.dispatchEvent(pointer("pointermove", y));
  }
  window.dispatchEvent(pointer(end, y));
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("enableSheetGesture: the strip", () => {
  it("opens on a swipe up from the strip or the handle, with no drag and its click swallowed", () => {
    const { strip, handle, calls } = mount({ peeking: () => true });
    const clicks = vi.fn();
    strip.addEventListener("click", clicks);
    drag(strip, [
      [97, 100],
      [40, 200],
    ]);
    strip.click();
    drag(handle, [[60, 100]]);
    expect(calls).toEqual(["open", "open"]);
    expect(clicks).not.toHaveBeenCalled();
  });

  it("ignores a swipe down and a press that does not travel up past the threshold", () => {
    const { strip, calls } = mount({ peeking: () => true });
    drag(strip, [[300, 100]]);
    drag(strip, [[97, 100]]);
    expect(calls).toEqual([]);
  });
});

describe("enableSheetGesture: the handle and header", () => {
  it("follows the pointer and settles on the nearest detent", () => {
    const { handle, calls } = mount();
    drag(handle, [
      [150, 200],
      [200, 400],
    ]);
    expect(calls).toEqual(["drag 550", "drag 500", "settle 0.6"]);
  });

  it("closes a dismissible sheet released nearer closed than its lowest detent", () => {
    const { handle, calls } = mount();
    drag(handle, [[450, 1000]]);
    expect(calls.at(-1)).toBe("close");
  });

  it("snaps back to the lowest detent when not dismissible", () => {
    const { handle, calls } = mount({ dismissible: () => false });
    drag(handle, [[450, 1000]]);
    expect(calls.at(-1)).toBe("settle 0.6");
  });

  it("clamps the height between 0 and the basis", () => {
    const { handle, calls } = mount();
    drag(handle, [
      [2000, 4000],
      [-2000, 9000],
    ]);
    expect(calls).toEqual(["drag 0", "drag 1000", "settle 1"]);
  });

  it("goes one detent down on a downward flick, from the release point", () => {
    const { handle, calls } = mount({}, BASIS);
    drag(handle, [[130, 10]]);
    expect(calls.at(-1)).toBe("settle 0.6");
  });

  it("goes one detent up on an upward flick", () => {
    const { handle, calls } = mount();
    drag(handle, [[70, 10]]);
    expect(calls.at(-1)).toBe("settle 1");
  });

  it("stays at the top detent on an upward flick from it", () => {
    const { handle, calls } = mount({}, BASIS);
    drag(handle, [[70, 10]]);
    expect(calls.at(-1)).toBe("settle 1");
  });

  it("closes on a downward flick below the lowest detent when dismissible", () => {
    const { handle, calls } = mount();
    drag(handle, [[130, 10]]);
    expect(calls.at(-1)).toBe("close");
  });

  it("keeps the lowest detent on that flick when not dismissible", () => {
    const { handle, calls } = mount({ dismissible: () => false });
    drag(handle, [[130, 10]]);
    expect(calls.at(-1)).toBe("settle 0.6");
  });

  it("measures speed over the last 100ms only", () => {
    const { handle, calls } = mount({}, BASIS);
    drag(handle, [
      [190, 10],
      [191, 150],
      [192, 160],
    ]);
    expect(calls.at(-1)).toBe("settle 1");
    const fast = mount({}, BASIS);
    drag(fast.handle, [
      [110, 10],
      [130, 200],
      [200, 210],
    ]);
    expect(fast.calls.at(-1)).toBe("settle 0.6");
  });

  it("reads no speed when the samples share a timestamp", () => {
    const { handle, calls } = mount({}, BASIS);
    drag(handle, [[110, 0]]);
    expect(calls).toEqual(["drag 990", "settle 1"]);
  });

  it("starts from the height on screen, not the detent", () => {
    const { handle, calls, setHeight } = mount();
    setHeight(700);
    drag(handle, [[110, 500]]);
    expect(calls[0]).toBe("drag 690");
  });

  it("ends on pointercancel as on pointerup", () => {
    const { handle, calls } = mount();
    drag(handle, [[200, 500]], "pointercancel");
    expect(calls.at(-1)).toBe("settle 0.6");
  });

  it("calls nothing for a press that never crosses the threshold", () => {
    const { handle, calls } = mount();
    drag(handle, [[103, 500]]);
    expect(calls).toEqual([]);
  });

  it("ignores a secondary button", () => {
    const { handle, calls } = mount();
    handle.dispatchEvent(pointer("pointerdown", 100, 2));
    window.dispatchEvent(pointer("pointermove", 300));
    window.dispatchEvent(pointer("pointerup", 300));
    expect(calls).toEqual([]);
  });

  it("drags from the header itself but not from a control in it", () => {
    const { header, control, calls } = mount();
    drag(control, [[300, 500]]);
    expect(calls).toEqual([]);
    drag(header, [[300, 500]]);
    expect(calls.at(-1)).toBe("settle 0.6");
  });

  it("stops listening when the drag ends", () => {
    const { handle, calls } = mount();
    drag(handle, [[200, 500]]);
    window.dispatchEvent(pointer("pointermove", 300));
    expect(calls).toHaveLength(2);
  });

  it("swallows the click that ends a handle drag, and only that one", async () => {
    const { handle } = mount();
    const clicks = vi.fn();
    handle.addEventListener("click", clicks);
    drag(handle, [[200, 500]]);
    handle.click();
    expect(clicks).not.toHaveBeenCalled();
    drag(handle, [[200, 500]]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    handle.click();
    expect(clicks).toHaveBeenCalledOnce();
  });

  it("leaves a tap's click alone", () => {
    const { handle } = mount();
    const clicks = vi.fn();
    handle.addEventListener("click", clicks);
    drag(handle, [[101, 500]]);
    handle.click();
    expect(clicks).toHaveBeenCalledOnce();
  });

  it("lets one pointer own a drag", () => {
    const { handle, header, calls } = mount();
    now = 0;
    handle.dispatchEvent(pointer("pointerdown", 100, 0, 1));
    window.dispatchEvent(pointer("pointermove", 200, 0, 1));
    header.dispatchEvent(pointer("pointerdown", 100, 0, 2));
    window.dispatchEvent(pointer("pointermove", 400, 0, 2));
    window.dispatchEvent(pointer("pointerup", 400, 0, 2));
    window.dispatchEvent(pointer("pointerup", 200, 0, 1));
    expect(calls).toEqual(["drag 500", "settle 0.6"]);
    drag(handle, [[200, 500]]);
    expect(calls).toHaveLength(4);
  });

  it("calls nothing once aborted, mid-drag included", () => {
    const { handle, calls, controller } = mount();
    now = 0;
    handle.dispatchEvent(pointer("pointerdown", 100));
    window.dispatchEvent(pointer("pointermove", 200));
    controller.abort();
    window.dispatchEvent(pointer("pointermove", 300));
    window.dispatchEvent(pointer("pointerup", 300));
    drag(handle, [[300, 500]]);
    expect(calls).toEqual(["drag 500"]);
  });
});

describe("enableSheetGesture: the messages list", () => {
  function pull(list: HTMLElement, ys: number[], options: { cancelable?: boolean } = {}): Event[] {
    now = 0;
    list.dispatchEvent(touch("touchstart", [ys[0] as number]));
    const moves = ys.slice(1).map((y, index) => {
      now = (index + 1) * 200;
      const move = touch("touchmove", [y], options.cancelable ?? true);
      list.dispatchEvent(move);
      return move;
    });
    list.dispatchEvent(touch("touchend", [ys.at(-1) as number]));
    return moves;
  }

  it("moves the sheet on a downward pull at the top, and only shrinks it", () => {
    const { list, calls } = mount();
    const moves = pull(list, [100, 150, 90, 200]);
    expect(moves.every((move) => move.defaultPrevented)).toBe(true);
    expect(calls).toEqual(["drag 550", "drag 600", "drag 500", "settle 0.6"]);
  });

  it("leaves a scrolled list to scroll", () => {
    const { list, calls } = mount();
    Object.defineProperty(list, "scrollTop", { value: 40 });
    const moves = pull(list, [100, 300]);
    expect(moves[0]?.defaultPrevented).toBe(false);
    expect(calls).toEqual([]);
  });

  it("leaves an upward pull to scroll, for the whole gesture", () => {
    const { list, calls } = mount();
    const moves = pull(list, [100, 80, 300]);
    expect(moves.some((move) => move.defaultPrevented)).toBe(false);
    expect(calls).toEqual([]);
  });

  it("leaves a move the browser will not let it cancel", () => {
    const { list, calls } = mount();
    pull(list, [100, 300], { cancelable: false });
    expect(calls).toEqual([]);
  });

  it("leaves a two-finger gesture alone", () => {
    const { list, calls } = mount();
    list.dispatchEvent(touch("touchstart", [100, 120]));
    list.dispatchEvent(touch("touchmove", [300, 320]));
    expect(calls).toEqual([]);
  });

  it("calls nothing for a pull under the threshold, but keeps the gesture", () => {
    const { list, calls } = mount();
    const moves = pull(list, [100, 102]);
    expect(moves[0]?.defaultPrevented).toBe(true);
    expect(calls).toEqual([]);
  });

  it("keeps the first finger's drag when a second lands and lifts", () => {
    const { list, calls } = mount();
    now = 0;
    list.dispatchEvent(touch("touchstart", [100]));
    list.dispatchEvent(touch("touchmove", [200]));
    list.dispatchEvent(touch("touchstart", [200, 300]));
    list.dispatchEvent(touch("touchmove", [250, 300]));
    list.dispatchEvent(touch("touchend", [250, 300], true, 0, [1]));
    list.dispatchEvent(touch("touchend", [250], true, 0, [0]));
    expect(calls).toEqual(["drag 500", "drag 450", "settle 0.6"]);
  });

  it("ignores another finger once the first has lifted", () => {
    const { list, calls } = mount();
    list.dispatchEvent(touch("touchstart", [100]));
    list.dispatchEvent(touch("touchend", [100]));
    list.dispatchEvent(touch("touchmove", [300], true, 5));
    list.dispatchEvent(touch("touchend", [300], true, 5));
    expect(calls).toEqual([]);
  });

  it("settles on touchcancel", () => {
    const { list, calls } = mount();
    now = 0;
    list.dispatchEvent(touch("touchstart", [100]));
    now = 500;
    list.dispatchEvent(touch("touchmove", [200]));
    list.dispatchEvent(touch("touchcancel", [200]));
    expect(calls).toEqual(["drag 500", "settle 0.6"]);
  });
});
