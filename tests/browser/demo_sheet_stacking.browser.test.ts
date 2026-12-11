import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import demoCss from "../../demo/app/app.css?raw";
import theming from "../../docs/theming.md?raw";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * The demo page's sticky top bar under the bottom sheet's dim. The demo puts
 * the element under its own chrome (a low --ag-ui-z-index), so the backdrop,
 * which stacks inside the element, stayed beneath the bar at every dimmed
 * detent. The page lifts the element while the sheet dims, which is the
 * recipe docs/theming.md gives a host. Chromium, because what is on top at a
 * point is a question about painted stacking.
 */

/** The selector the recipe and the demo share. */
const RECIPE = "ag-ui-chat[data-sheet-backdrop]";

function mount(
  attributes: Record<string, string> = {},
  motion = "0s",
): { el: AgUiChat; bar: HTMLElement } {
  const style = document.createElement("style");
  style.id = "demo-css";
  style.textContent = demoCss;
  const bar = document.createElement("header");
  bar.className = "topbar";
  bar.textContent = "Scenarios";
  const main = document.createElement("main");
  const slot = document.createElement("div");
  slot.className = "embed-slot";
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-small-viewport", "sheet");
  el.style.setProperty("--ag-ui-motion", motion);
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  slot.append(el);
  main.append(slot);
  document.head.append(style);
  document.body.append(bar, main);
  return { el, bar };
}

/** What a tap at the bar's centre lands on. */
function onTop(bar: HTMLElement): Element | null {
  const box = bar.getBoundingClientRect();
  return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
}

describe("the demo's top bar under the sheet's dim", () => {
  beforeAll(async () => {
    defineChat();
    await page.viewport(390, 844);
  });

  afterEach(() => {
    document.getElementById("demo-css")?.remove();
    for (const node of document.body.querySelectorAll(":scope > header, :scope > main")) {
      node.remove();
    }
  });

  it("is covered by the backdrop at a dimmed detent", async () => {
    const { el, bar } = mount();
    await expect.poll(() => el.hasAttribute("data-sheet-dimmed")).toBe(true);

    expect(bar.getBoundingClientRect().height).toBeGreaterThan(0);
    // The backdrop is in the element's shadow root, so the hit retargets to the host.
    expect(onTop(bar)).toBe(el);
  });

  it("stays above the element at an undimmed detent, where the page is usable", async () => {
    const { el, bar } = mount({ "data-sheet-undimmed": "0.6" });
    await expect.poll(() => el.hasAttribute("data-sheet")).toBe(true);

    expect(el.hasAttribute("data-sheet-dimmed")).toBe(false);
    expect(bar.contains(onTop(bar))).toBe(true);
  });

  it("is the recipe the theming page gives a host", () => {
    expect(demoCss).toContain(RECIPE);
    expect(theming).toContain(RECIPE);
  });

  describe("while the dim fades out", () => {
    const MOTION_MS = 500;

    function part(el: AgUiChat, name: string): HTMLElement {
      return el.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
    }

    function z(el: AgUiChat): string {
      return getComputedStyle(el).zIndex;
    }

    function pointer(target: EventTarget, type: string, y: number): void {
      const box = (target as HTMLElement).getBoundingClientRect();
      target.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          clientX: box.left + box.width / 2,
          clientY: y,
          bubbles: true,
          composed: true,
          cancelable: true,
        }),
      );
    }

    async function lifted(el: AgUiChat): Promise<void> {
      const backdrop = part(el, "backdrop");
      await expect.poll(() => Number(getComputedStyle(backdrop).opacity)).toBe(1);
      expect(z(el)).toBe("30");
    }

    // The fade is still on screen at a quarter of the motion: the bars stay under it.
    async function heldThroughTheFade(el: AgUiChat): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, MOTION_MS / 4));
      const opacity = Number(getComputedStyle(part(el, "backdrop")).opacity);
      expect(opacity).toBeGreaterThan(0);
      expect(z(el)).toBe("30");
      await expect.poll(() => z(el), { timeout: MOTION_MS * 4 }).toBe("5");
    }

    it("keeps the bar under the dim until a closing sheet's fade ends", async () => {
      const { el } = mount({}, `${MOTION_MS / 1000}s`);
      await lifted(el);
      const collapse = el.shadowRoot?.querySelector(".header-btn--collapse") as HTMLElement;
      collapse.click();
      await heldThroughTheFade(el);
    });

    it("keeps it there when a drag lets go toward closed", async () => {
      const { el } = mount({}, `${MOTION_MS / 1000}s`);
      await lifted(el);
      const handle = part(el, "sheet-handle");
      const top = handle.getBoundingClientRect().top + 4;
      pointer(handle, "pointerdown", top);
      pointer(handle, "pointermove", top + 300);
      pointer(handle, "pointermove", top + 400);
      pointer(handle, "pointerup", top + 400);
      expect(el.collapsed).toBe(true);
      await heldThroughTheFade(el);
    });

    it("keeps it there when a step rests at the undimmed detent", async () => {
      const { el } = mount({ "data-sheet-undimmed": "0.6" }, `${MOTION_MS / 1000}s`);
      const handle = part(el, "sheet-handle");
      await expect.poll(() => el.hasAttribute("data-sheet")).toBe(true);
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
      await lifted(el);
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      expect(el.hasAttribute("data-sheet-dimmed")).toBe(false);
      await heldThroughTheFade(el);
    });
  });
});
