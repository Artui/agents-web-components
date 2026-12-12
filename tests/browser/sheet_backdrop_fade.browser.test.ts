import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

const PHONE = { width: 375, height: 812 };
const BASIS = PHONE.height - 24;
const MOTION = 0.5;

function mount(attributes: Record<string, string> = {}, open = false, still = false): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  if (open) {
    el.setAttribute("data-start-open", "");
  }
  el.setAttribute("data-small-viewport", "sheet");
  if (!still) {
    el.style.setProperty("--ag-ui-motion", `${MOTION}s`);
  }
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  return el;
}

function part(el: AgUiChat, name: string): HTMLElement {
  return el.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}

function opacity(el: AgUiChat): number {
  return Number(getComputedStyle(part(el, "backdrop")).opacity);
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function frame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

async function settled(el: AgUiChat, final: 0 | 1): Promise<void> {
  await vi.waitUntil(() => opacity(el) === final, { timeout: 3000 });
}

function openFromLauncher(el: AgUiChat): void {
  part(el, "launcher").click();
}

function closeSheet(el: AgUiChat): void {
  const button = el.shadowRoot?.querySelector(".header-btn--collapse") as HTMLElement;
  button.click();
}

function pageButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "page";
  button.style.cssText = "position: fixed; inset: 0; width: 100%; height: 100%;";
  document.body.append(button);
  return button;
}

function pointer(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      pointerId: 1,
      pointerType: "touch",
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

describe("the bottom sheet's dim fades with the sheet's motion (real browser)", () => {
  beforeAll(async () => {
    defineChat();
    await page.viewport(PHONE.width, PHONE.height);
    await vi.waitUntil(() => window.innerWidth === PHONE.width);
  });

  afterEach(async () => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    document.body.innerHTML = "";
    sessionStorage.clear();
    localStorage.clear();
    await cdp().send("Emulation.setEmulatedMedia", { features: [] });
  });

  afterAll(async () => {
    await page.viewport(1280, 800);
  });

  it("fades in on opening to a dimmed detent, instead of popping in", async () => {
    const el = mount();
    openFromLauncher(el);
    await frame();
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(true);
    expect(part(el, "backdrop").hidden).toBe(false);
    expect(opacity(el)).toBeLessThan(1);
    await settled(el, 1);
  });

  it("stays displayed and fades out on closing, then takes no taps", async () => {
    const page_ = pageButton();
    const el = mount({}, true, true);
    el.style.setProperty("--ag-ui-motion", `${MOTION}s`);
    await settled(el, 1);
    closeSheet(el);
    await pause(100);
    const backdrop = part(el, "backdrop");
    expect(backdrop.hidden).toBe(true);
    expect(getComputedStyle(backdrop).display).not.toBe("none");
    expect(getComputedStyle(backdrop).visibility).toBe("visible");
    expect(opacity(el)).toBeGreaterThan(0);
    expect(opacity(el)).toBeLessThan(1);
    // Fading out, it no longer takes a tap: the page under it is reachable at once.
    expect(getComputedStyle(backdrop).pointerEvents).toBe("none");
    expect(document.elementFromPoint(PHONE.width / 2, 5)).toBe(page_);
    await settled(el, 0);
    await vi.waitUntil(() => getComputedStyle(backdrop).visibility === "hidden");
    expect(document.elementFromPoint(PHONE.width / 2, 5)).toBe(page_);
  });

  it("fades with the keyboard step between an undimmed and a dimmed detent", async () => {
    const el = mount({ "data-sheet-undimmed": "0.6" }, true);
    const handle = part(el, "sheet-handle");
    await frame();
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(false);
    expect(opacity(el)).toBe(0);
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    await frame();
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(true);
    expect(opacity(el)).toBeGreaterThan(0);
    expect(opacity(el)).toBeLessThan(1);
    await settled(el, 1);
    handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    await pause(100);
    expect(getComputedStyle(part(el, "backdrop")).display).not.toBe("none");
    expect(getComputedStyle(part(el, "backdrop")).visibility).toBe("visible");
    expect(opacity(el)).toBeGreaterThan(0);
    expect(opacity(el)).toBeLessThan(1);
    await settled(el, 0);
  });

  it("ends dimmed when the dimmed detent is opened again mid fade-out", async () => {
    const el = mount({}, true);
    await settled(el, 1);
    closeSheet(el);
    await pause(100);
    openFromLauncher(el);
    await pause(MOTION * 1000 + 300);
    const backdrop = part(el, "backdrop");
    expect(backdrop.hidden).toBe(false);
    expect(opacity(el)).toBe(1);
    expect(getComputedStyle(backdrop).visibility).toBe("visible");
    expect(getComputedStyle(backdrop).pointerEvents).toBe("auto");
  });

  it("takes a tap while dimmed, which closes a dismissible sheet", async () => {
    const el = mount({}, true, true);
    await vi.waitUntil(() => opacity(el) === 1);
    const behind = document.elementFromPoint(PHONE.width / 2, 5);
    expect(behind).toBe(el);
    part(el, "backdrop").click();
    expect(el.collapsed).toBe(true);
  });

  it("writes a drag's opacity inline, with no transition", async () => {
    const el = mount({ "data-sheet-undimmed": "0.6" }, true);
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    pointer(handle, "pointerdown", x, y);
    pointer(handle, "pointermove", x, y - 0.2 * BASIS);
    const backdrop = part(el, "backdrop");
    expect(el.hasAttribute("data-sheet-dragging")).toBe(true);
    expect(backdrop.style.opacity).not.toBe("");
    expect(getComputedStyle(backdrop).transitionDuration).toBe("0s");
    expect(opacity(el)).toBeCloseTo(Number(backdrop.style.opacity), 2);
    expect(opacity(el)).toBeGreaterThan(0);
    expect(opacity(el)).toBeLessThan(1);
    pointer(handle, "pointerup", x, y - 0.2 * BASIS);
  });

  it("keeps a drag's transition off once the dim under the finger is hidden", async () => {
    const el = mount({ "data-sheet-undimmed": "0.6" }, true);
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    pointer(handle, "pointerdown", x, y);
    pointer(handle, "pointermove", x, y - 0.2 * BASIS);
    pointer(handle, "pointermove", x, y + 0.1 * BASIS);
    const backdrop = part(el, "backdrop");
    expect(backdrop.hidden).toBe(true);
    expect(getComputedStyle(backdrop).transitionDuration).toBe("0s");
    pointer(handle, "pointerup", x, y + 0.1 * BASIS);
  });

  it("marks the host while any of the dim shows, through its fade-out", async () => {
    const el = mount({}, true);
    await settled(el, 1);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(true);
    closeSheet(el);
    await pause(100);
    expect(opacity(el)).toBeGreaterThan(0);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(true);
    await vi.waitUntil(() => !el.hasAttribute("data-sheet-backdrop"), { timeout: 3000 });
    expect(opacity(el)).toBe(0);
  });

  it("drops the mark when the fade-out is cancelled rather than finished", async () => {
    const el = mount({}, true);
    await settled(el, 1);
    closeSheet(el);
    await pause(100);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(true);
    part(el, "backdrop").style.display = "none";
    await vi.waitUntil(() => !el.hasAttribute("data-sheet-backdrop"), { timeout: 1500 });
  });

  it("keeps the mark when the dim is opened again mid fade-out", async () => {
    const el = mount({}, true);
    await settled(el, 1);
    closeSheet(el);
    await pause(100);
    openFromLauncher(el);
    await pause(MOTION * 1000 + 300);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(true);
  });

  it("marks a drag's dim from the undimmed detent, and drops it where the dim reaches 0", async () => {
    const el = mount({ "data-sheet-undimmed": "0.6" }, true);
    await frame();
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(false);
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    pointer(handle, "pointerdown", x, y);
    pointer(handle, "pointermove", x, y - 0.2 * BASIS);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(true);
    pointer(handle, "pointermove", x, y + 0.1 * BASIS);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(false);
    pointer(handle, "pointerup", x, y + 0.1 * BASIS);
  });

  it("drops the mark at once on closing under reduced motion", async () => {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const el = mount({}, true);
    await vi.waitUntil(() => opacity(el) === 1);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(true);
    closeSheet(el);
    expect(el.hasAttribute("data-sheet-backdrop")).toBe(false);
  });

  it("drops the mark when the sheet stops being a sheet mid fade-out", async () => {
    const el = mount({}, true);
    await settled(el, 1);
    closeSheet(el);
    el.setAttribute("data-small-viewport", "off");
    await vi.waitUntil(() => !el.hasAttribute("data-sheet-backdrop"), { timeout: 3000 });
  });

  it("does not fade under reduced motion", async () => {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const el = mount({}, false, true);
    const backdrop = part(el, "backdrop");
    await vi.waitUntil(
      () => Number.parseFloat(getComputedStyle(backdrop).transitionDuration) <= 0.001,
    );
    // Within a few frames, far inside the 280 ms the sheet's motion takes without reduction.
    openFromLauncher(el);
    await vi.waitUntil(() => opacity(el) === 1, { timeout: 100, interval: 5 });
    closeSheet(el);
    await vi.waitUntil(
      () => opacity(el) === 0 && getComputedStyle(backdrop).visibility === "hidden",
      { timeout: 100, interval: 5 },
    );
  });
});
