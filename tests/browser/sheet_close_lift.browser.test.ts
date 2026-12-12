import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

const PHONE = { width: 375, height: 812 };
const DRAG_HEIGHT = "--_sheet-drag-height";

function mount(attributes: Record<string, string> = {}, motion = "0.4s"): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-small-viewport", "sheet");
  el.style.setProperty("--ag-ui-motion", motion);
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  return el;
}

function part(el: AgUiChat, name: string): HTMLElement {
  return el.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}

function panel(el: AgUiChat): HTMLElement {
  return el.shadowRoot?.querySelector(".chat") as HTMLElement;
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

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rested(el: AgUiChat): Promise<void> {
  const height = (): number => el.getBoundingClientRect().height;
  let last = -1;
  await vi.waitUntil(
    async () => {
      const now = height();
      const done = now === last;
      last = now;
      await pause(60);
      return done;
    },
    { timeout: 3000 },
  );
}

/** Press on the handle and drag it to `fraction` of the open height, held still before any release. */
async function dragTo(el: AgUiChat, fraction: number): Promise<{ x: number; y: number }> {
  const handle = part(el, "sheet-handle");
  const box = handle.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const start = el.getBoundingClientRect().height;
  pointer(handle, "pointerdown", x, y);
  const to = y + start - fraction * start;
  pointer(handle, "pointermove", x, to);
  await pause(150);
  pointer(handle, "pointermove", x, to);
  return { x, y: to };
}

/** The panel's top edge on every frame for `ms`, with the first read taken at once. */
function tops(el: AgUiChat, ms: number): Promise<number[]> {
  return new Promise((resolve) => {
    const seen: number[] = [panel(el).getBoundingClientRect().top];
    const end = performance.now() + ms;
    const tick = (): void => {
      seen.push(panel(el).getBoundingClientRect().top);
      if (performance.now() < end) {
        requestAnimationFrame(tick);
      } else {
        resolve(seen);
      }
    };
    requestAnimationFrame(tick);
  });
}

describe("a sheet released to close slides out without lifting (real browser)", () => {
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

  it("never rises above where it was let go, on a drag to closed from a low height", async () => {
    const el = mount();
    await rested(el);
    const at = await dragTo(el, 0.11);
    const held = panel(el).getBoundingClientRect().top;
    pointer(part(el, "sheet-handle"), "pointerup", at.x, at.y);
    expect(el.collapsed).toBe(true);
    const seen = await tops(el, 700);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(held - 0.5);
    expect(seen[seen.length - 1] as number).toBeGreaterThan(PHONE.height - 1);
  });

  it("opens at the first detent after a close, with the dragged height gone", async () => {
    const el = mount({}, "0s");
    const open = el.getBoundingClientRect().height;
    const at = await dragTo(el, 0.11);
    pointer(part(el, "sheet-handle"), "pointerup", at.x, at.y);
    expect(el.collapsed).toBe(true);
    el.setCollapsed(false);
    expect(el.style.getPropertyValue(DRAG_HEIGHT)).toBe("");
    await rested(el);
    expect(el.getBoundingClientRect().height).toBeCloseTo(open, 0);
    expect(el.getAttribute("data-sheet")).toBe("partial");
  });

  it("opens at the first detent when reopened while still sliding out", async () => {
    const el = mount();
    await rested(el);
    const open = el.getBoundingClientRect().height;
    const at = await dragTo(el, 0.11);
    pointer(part(el, "sheet-handle"), "pointerup", at.x, at.y);
    await pause(80);
    el.setCollapsed(false);
    expect(el.style.getPropertyValue(DRAG_HEIGHT)).toBe("");
    await rested(el);
    expect(el.getBoundingClientRect().height).toBeCloseTo(open, 0);
    expect(panel(el).getBoundingClientRect().bottom).toBeCloseTo(PHONE.height, 0);
  });
});
