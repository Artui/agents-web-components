import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { ELEMENT_TAG, SHEET_DETENT_EVENT, TOGGLE_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * The sheet under a pointer and a finger: drag, flick, swipe close, backdrop
 * close, the list's handoff at the top, and the header no longer moving the
 * panel. Pointer drags are dispatched; touch goes through CDP.
 */

const PHONE = { width: 390, height: 844 };

interface Seen {
  readonly detents: number[];
  readonly toggles: boolean[];
}

function mount(attributes: Record<string, string> = {}): { el: AgUiChat; seen: Seen } {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-small-viewport", "sheet");
  el.style.setProperty("--ag-ui-motion", "0s");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  const seen: Seen = { detents: [], toggles: [] };
  el.addEventListener(SHEET_DETENT_EVENT, (event) => {
    seen.detents.push((event as CustomEvent<{ detent: number }>).detail.detent);
  });
  el.addEventListener(TOGGLE_EVENT, (event) => {
    seen.toggles.push((event as CustomEvent<{ collapsed: boolean }>).detail.collapsed);
  });
  document.body.appendChild(el);
  seen.detents.length = 0;
  return { el, seen };
}

function part(el: AgUiChat, name: string): HTMLElement {
  return el.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}

function pointer(target: EventTarget, type: string, x: number, y: number, kind = "mouse"): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      pointerId: 1,
      pointerType: kind,
      isPrimary: true,
      button: 0,
      clientX: x,
      clientY: y,
      bubbles: true,
      composed: true,
      cancelable: true,
    }),
  );
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Press on `target`, move through `ys` with `gap` ms between them, and let go at the last. */
async function drag(target: HTMLElement, ys: number[], gap = 150, kind = "mouse"): Promise<void> {
  const box = target.getBoundingClientRect();
  const x = box.left + box.width / 2;
  pointer(target, "pointerdown", x, box.top + box.height / 2, kind);
  for (const y of ys) {
    await pause(gap);
    pointer(target, "pointermove", x, y, kind);
  }
  pointer(target, "pointerup", x, ys[ys.length - 1] as number, kind);
}

/** Trusted mouse input through CDP, which can hold a button down for as long as a test needs. */
async function mouse(
  type: "mousePressed" | "mouseMoved" | "mouseReleased",
  x: number,
  y: number,
): Promise<void> {
  await cdp().send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: 1,
  });
}

/** Dispatch a pointer event that says it happened at `t`, on both clocks the page has. */
function pointerAt(target: EventTarget, type: string, x: number, y: number, t: number): void {
  vi.spyOn(performance, "now").mockReturnValue(t);
  const stamp = vi.spyOn(Event.prototype, "timeStamp", "get").mockReturnValue(t);
  pointer(target, type, x, y);
  stamp.mockRestore();
  vi.mocked(performance.now).mockRestore();
}

async function touch(points: { x: number; y: number }[], hold = 0): Promise<void> {
  const [first, ...rest] = points as [{ x: number; y: number }, ...{ x: number; y: number }[]];
  await cdp().send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first] });
  for (const point of rest) {
    await cdp().send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  await pause(hold);
  await cdp().send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

function tallList(el: AgUiChat): HTMLElement {
  const list = el.shadowRoot?.querySelector(".messages") as HTMLElement;
  const filler = document.createElement("div");
  filler.style.minHeight = "3000px";
  filler.style.flex = "none";
  list.append(filler);
  return list;
}

describe("the bottom sheet's gestures (real browser)", () => {
  beforeAll(async () => {
    defineChat();
    await page.viewport(PHONE.width, PHONE.height);
    await vi.waitUntil(() => window.innerWidth === PHONE.width);
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
      sessionStorage.clear();
    }
    document.body.innerHTML = "";
    sessionStorage.clear();
    localStorage.clear();
  });

  it("holds the sheet at the dragged height under a top gap, then rests at the nearest detent", async () => {
    const { el, seen } = mount();
    el.style.setProperty("--ag-ui-sheet-top-gap", "40px");
    const handle = part(el, "sheet-handle");
    const start = el.getBoundingClientRect().height;
    const y = handle.getBoundingClientRect().top;
    const box = handle.getBoundingClientRect();
    pointer(handle, "pointerdown", box.left + 10, y);
    pointer(handle, "pointermove", box.left + 10, y - 200);
    expect(el.hasAttribute("data-sheet-dragging")).toBe(true);
    expect(el.getBoundingClientRect().height).toBeCloseTo(start + 200, 0);
    await pause(150);
    pointer(handle, "pointermove", box.left + 10, y - 200);
    pointer(handle, "pointerup", box.left + 10, y - 200);
    expect(el.hasAttribute("data-sheet-dragging")).toBe(false);
    expect(el.getAttribute("data-sheet")).toBe("full");
    expect(el.getBoundingClientRect().height).toBeCloseTo(PHONE.height - 40, 0);
    expect(seen.detents).toEqual([1]);
  });

  it("goes past the release point on a flick up", async () => {
    const { el, seen } = mount();
    const top = part(el, "sheet-handle").getBoundingClientRect().top;
    await drag(part(el, "sheet-handle"), [top - 10, top - 60], 30);
    expect(el.getAttribute("data-sheet")).toBe("full");
    expect(seen.detents).toEqual([1]);
  });

  it("closes on a flick down from the lowest detent", async () => {
    const { el, seen } = mount();
    const top = part(el, "sheet-handle").getBoundingClientRect().top;
    await drag(part(el, "sheet-handle"), [top + 10, top + 60], 30);
    expect(el.collapsed).toBe(true);
    expect(seen.toggles).toEqual([true]);
    expect(seen.detents).toEqual([]);
  });

  it("reads a drag held still before its release as no flick", async () => {
    const { el, seen } = mount();
    const box = part(el, "sheet-handle").getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    await mouse("mousePressed", x, y);
    await pause(30);
    await mouse("mouseMoved", x, y + 10);
    await pause(30);
    await mouse("mouseMoved", x, y + 60);
    await pause(600);
    await mouse("mouseReleased", x, y + 60);
    expect(el.collapsed).toBe(false);
    expect(el.getAttribute("data-sheet")).toBe("partial");
    expect(seen.toggles).toEqual([]);
  });

  it("reads no speed from a drag shorter than a millisecond", () => {
    const { el, seen } = mount();
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    pointerAt(handle, "pointerdown", x, y, 5000);
    pointerAt(handle, "pointermove", x, y + 15, 5000.5);
    pointerAt(handle, "pointerup", x, y + 15, 5000.5);
    expect(el.collapsed).toBe(false);
    expect(el.getAttribute("data-sheet")).toBe("partial");
    expect(seen.toggles).toEqual([]);
  });

  it("closes on a slow swipe most of the way down, and snaps back when not dismissible", async () => {
    const { el, seen } = mount();
    const top = part(el, "sheet-handle").getBoundingClientRect().top;
    await drag(part(el, "sheet-handle"), [top + 200, top + 400]);
    expect(el.collapsed).toBe(true);
    expect(seen.toggles).toEqual([true]);
    el.remove();
    sessionStorage.clear();

    const kept = mount({ "data-sheet-dismissible": "false" });
    const keptTop = part(kept.el, "sheet-handle").getBoundingClientRect().top;
    await drag(part(kept.el, "sheet-handle"), [keptTop + 200, keptTop + 400]);
    expect(kept.el.collapsed).toBe(false);
    expect(kept.el.getAttribute("data-sheet")).toBe("partial");
    expect(kept.seen.toggles).toEqual([]);
  });

  it("closes on a backdrop tap at the full detent, unless not dismissible", () => {
    const { el, seen } = mount({ "data-sheet-detents": "1" });
    const backdrop = part(el, "backdrop");
    expect(document.elementFromPoint(PHONE.width / 2, 10)).toBe(el);
    backdrop.click();
    expect(el.collapsed).toBe(true);
    expect(seen.toggles).toEqual([true]);
    el.remove();
    sessionStorage.clear();

    const kept = mount({ "data-sheet-detents": "1", "data-sheet-dismissible": "false" });
    part(kept.el, "backdrop").click();
    expect(kept.el.collapsed).toBe(false);
  });

  it("pulls the sheet from the header, which no longer moves the panel", async () => {
    const { el } = mount();
    const header = el.shadowRoot?.querySelector(".header") as HTMLElement;
    const title = header.getBoundingClientRect();
    const left = el.getBoundingClientRect().left;
    pointer(header, "pointerdown", title.left + 40, title.top + 10);
    pointer(header, "pointermove", title.left + 140, title.top - 190);
    expect(el.hasAttribute("data-sheet-dragging")).toBe(true);
    await pause(150);
    pointer(header, "pointermove", title.left + 140, title.top - 190);
    pointer(header, "pointerup", title.left + 140, title.top - 190);
    expect(el.getBoundingClientRect().left).toBe(left);
    expect(el.getAttribute("data-sheet")).toBe("full");
  });

  it("does not press the handle at the end of a touch drag on it", async () => {
    const { el, seen } = mount();
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // Held before lifting: how fast CDP delivers the moves is the machine's, and quick is a flick.
    const moves = [
      { x, y },
      { x, y: y + 6 },
      { x, y: y + 15 },
    ];
    await touch(moves, 150);
    await pause(20);
    expect(el.getAttribute("data-sheet")).toBe("partial");
    expect(seen.detents).toEqual([]);
    pointer(handle, "pointerdown", x, y, "touch");
    pointer(handle, "pointermove", x, y + 15, "touch");
    pointer(handle, "pointerup", x, y + 15, "touch");
    handle.click();
    expect(seen.detents).toEqual([]);
    await pause(10);
    handle.click();
    expect(seen.detents).toEqual([1]);
  });

  it("leaves a scrolled list to scroll, and pulls the sheet down from the top", async () => {
    const { el } = mount();
    const list = tallList(el);
    list.scrollTop = 400;
    const box = list.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + 40;
    const height = el.getBoundingClientRect().height;
    await touch([
      { x, y },
      { x, y: y + 30 },
      { x, y: y + 120 },
    ]);
    expect(el.collapsed).toBe(false);
    expect(el.getBoundingClientRect().height).toBeCloseTo(height, 0);
    expect(list.scrollTop).toBeLessThan(400);

    list.scrollTop = 0;
    await touch([
      { x, y },
      { x, y: y + 30 },
      { x, y: y + 300 },
    ]);
    expect(el.collapsed).toBe(true);
  });
});
