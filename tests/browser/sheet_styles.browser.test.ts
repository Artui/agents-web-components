import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * The bottom sheet's shape, read from the stylesheet alone. The controller
 * that stamps data-sheet and writes the detent is not here, so each test
 * stamps that state on the host by hand, and adds the handle and the backdrop
 * where the controller would put them: the handle as the panel's first child,
 * the backdrop as the panel's sibling.
 */

const PHONE = { width: 390, height: 844 };
const GAP = 24;
const BASIS = PHONE.height - GAP;

const SHEET_PLACEMENTS: (string | null)[] = [
  "floating",
  "bottom-left",
  "sidebar",
  "side",
  null,
  "",
];

function mount(attributes: Record<string, string | null> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== null) {
      el.setAttribute(name, value);
    }
  }
  document.body.appendChild(el);
  return el;
}

function sheet(placement: string | null = "floating"): AgUiChat {
  return mount({ "data-small-viewport": "sheet", placement });
}

function panel(el: AgUiChat): HTMLElement {
  return el.shadowRoot?.querySelector('[part~="panel"]') as HTMLElement;
}

function addHandle(el: AgUiChat): HTMLElement {
  const handle = document.createElement("button");
  handle.setAttribute("part", "sheet-handle");
  panel(el).prepend(handle);
  return handle;
}

function addBackdrop(el: AgUiChat): HTMLElement {
  const backdrop = document.createElement("div");
  backdrop.setAttribute("part", "backdrop");
  panel(el).before(backdrop);
  return backdrop;
}

function still(el: AgUiChat): void {
  el.style.setProperty("--ag-ui-motion", "0s");
}

describe("bottom sheet styles (real browser)", () => {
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
    await cdp().send("Emulation.setEmulatedMedia", { features: [] });
  });

  afterAll(async () => {
    await page.viewport(1280, 800);
  });

  it.each(SHEET_PLACEMENTS)(
    "placement %j opens at 0.6 of the basis, bottom-anchored, in the task that appends it",
    (placement) => {
      const el = sheet(placement);
      const box = el.getBoundingClientRect();
      expect(el.hasAttribute("data-narrow")).toBe(true);
      expect(box.height).toBeCloseTo(0.6 * BASIS, 0);
      expect(box.bottom).toBeCloseTo(PHONE.height, 0);
      expect(box.width).toBeCloseTo(PHONE.width, 0);
    },
  );

  it("leaves the page above an undimmed sheet clickable and shows no backdrop", () => {
    const behind = document.createElement("button");
    behind.textContent = "page";
    behind.style.cssText = "position: fixed; inset: 0; width: 100%; height: 100%;";
    document.body.appendChild(behind);
    const el = mount({ "data-small-viewport": "sheet", "data-sheet-undimmed": "0.6" });
    expect(el.getAttribute("data-sheet")).toBe("partial");
    const backdrop = el.shadowRoot?.querySelector('[part~="backdrop"]') as HTMLElement;
    const top = el.getBoundingClientRect().top;
    expect(top).toBeGreaterThan(300);
    expect(getComputedStyle(backdrop).visibility).toBe("hidden");
    expect(getComputedStyle(backdrop).pointerEvents).toBe("none");
    expect(document.elementFromPoint(PHONE.width / 2, top / 2)).toBe(behind);
  });

  it("rounds the top corners only, 16px by default", () => {
    const style = getComputedStyle(panel(sheet()));
    expect(style.borderTopLeftRadius).toBe("16px");
    expect(style.borderTopRightRadius).toBe("16px");
    expect(style.borderBottomLeftRadius).toBe("0px");
    expect(style.borderBottomRightRadius).toBe("0px");
  });

  it("keeps the full-screen shape without the attribute", () => {
    const el = mount({ placement: "floating" });
    const box = el.getBoundingClientRect();
    expect(box.height).toBeCloseTo(PHONE.height, 0);
    expect(box.top).toBeCloseTo(0, 0);
    expect(getComputedStyle(panel(el)).borderTopLeftRadius).toBe("0px");
  });

  it.each(["page", "embedded"])("leaves placement %s untouched", (placement) => {
    const plain = mount({ placement });
    const before = plain.getBoundingClientRect().height;
    const radius = getComputedStyle(panel(plain)).borderBottomLeftRadius;
    plain.remove();
    const el = mount({ placement, "data-small-viewport": "sheet" });
    expect(el.getBoundingClientRect().height).toBe(before);
    expect(getComputedStyle(panel(el)).borderBottomLeftRadius).toBe(radius);
  });

  it.each(SHEET_PLACEMENTS)(
    "placement %j at detent 1 leaves the top gap and dims it with the backdrop",
    (placement) => {
      const el = sheet(placement);
      still(el);
      // Hides the controller's own backdrop, so the one added here is the one drawn.
      el.setAttribute("data-sheet-undimmed", "0.6");
      el.style.setProperty("--_sheet-detent", "1");
      el.setAttribute("data-sheet", "full");
      const backdrop = addBackdrop(el);
      const box = el.getBoundingClientRect();
      expect(box.top).toBeCloseTo(GAP, 0);
      expect(box.height).toBeCloseTo(BASIS, 0);
      const dim = backdrop.getBoundingClientRect();
      expect([dim.top, dim.left, dim.width, dim.height]).toEqual([0, 0, PHONE.width, PHONE.height]);
      expect(getComputedStyle(backdrop).backgroundColor).toBe("rgba(0, 0, 0, 0.4)");
      expect(el.shadowRoot?.elementFromPoint(PHONE.width / 2, GAP / 2)).toBe(backdrop);
      expect(el.shadowRoot?.elementFromPoint(PHONE.width / 2, GAP + 100)).not.toBe(backdrop);
    },
  );

  it("reads the gap and the backdrop colour from their tokens", () => {
    const el = sheet();
    still(el);
    el.style.setProperty("--ag-ui-sheet-top-gap", "0px");
    el.style.setProperty("--ag-ui-sheet-backdrop", "rgb(10, 20, 30)");
    el.style.setProperty("--_sheet-detent", "1");
    el.setAttribute("data-sheet", "full");
    const backdrop = addBackdrop(el);
    expect(el.getBoundingClientRect().height).toBeCloseTo(PHONE.height, 0);
    expect(getComputedStyle(backdrop).backgroundColor).toBe("rgb(10, 20, 30)");
  });

  it("hides a backdrop marked hidden even at detent 1", () => {
    const el = sheet();
    el.setAttribute("data-sheet", "full");
    const backdrop = addBackdrop(el);
    backdrop.hidden = true;
    expect(getComputedStyle(backdrop).visibility).toBe("hidden");
    expect(getComputedStyle(backdrop).opacity).toBe("0");
  });

  it("takes a drag height over the detent", () => {
    const el = sheet();
    still(el);
    el.style.setProperty("--_sheet-detent", "1");
    el.style.setProperty("--_sheet-drag-height", "300px");
    expect(el.getBoundingClientRect().height).toBeCloseTo(300, 0);
  });

  it("caps the height at the visible height less the gap, and lifts by the keyboard", () => {
    const el = sheet();
    still(el);
    el.style.setProperty("--ag-ui-viewport-height", "400px");
    el.style.setProperty("--ag-ui-keyboard-inset", "300px");
    const box = el.getBoundingClientRect();
    expect(box.height).toBeCloseTo(400 - GAP, 0);
    expect(box.bottom).toBeCloseTo(PHONE.height - 300, 0);
  });

  it("shows the handle only while the sheet is open, and never while hidden", () => {
    const el = sheet();
    const handle = addHandle(el);
    // The controller opens a start-open sheet on connect; take it back to closed.
    el.removeAttribute("data-sheet");
    expect(getComputedStyle(handle).display).toBe("none");
    el.setAttribute("data-sheet", "partial");
    expect(getComputedStyle(handle).display).toBe("flex");
    expect(getComputedStyle(handle).touchAction).toBe("none");
    expect(handle.getBoundingClientRect().width).toBeCloseTo(PHONE.width - 2, 0);
    handle.hidden = true;
    expect(getComputedStyle(handle).display).toBe("none");
  });

  it("hides the handle at a desktop width", async () => {
    await page.viewport(1280, 800);
    await vi.waitUntil(() => window.innerWidth === 1280);
    try {
      const el = sheet();
      el.setAttribute("data-sheet", "partial");
      const handle = addHandle(el);
      expect(el.hasAttribute("data-narrow")).toBe(false);
      expect(getComputedStyle(handle).display).toBe("none");
    } finally {
      await page.viewport(PHONE.width, PHONE.height);
      await vi.waitUntil(() => window.innerWidth === PHONE.width);
    }
  });

  it("stops the header from scrolling the page while the sheet is open", () => {
    const el = sheet("sidebar");
    el.setAttribute("data-sheet", "partial");
    const header = el.shadowRoot?.querySelector(".header") as HTMLElement;
    expect(getComputedStyle(header).touchAction).toBe("none");
  });

  it.each(SHEET_PLACEMENTS)(
    "placement %j eases the height, and not while dragging",
    (placement) => {
      const el = sheet(placement);
      const style = getComputedStyle(el);
      expect(style.transitionProperty).toBe("height");
      expect(style.transitionDuration).toBe("0.28s");
      el.setAttribute("data-sheet-dragging", "");
      expect(getComputedStyle(el).transitionDuration).toBe("0s");
    },
  );

  it("shortens the height transition to at most 0.001s under reduced motion", async () => {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const el = sheet();
    await vi.waitUntil(() => Number.parseFloat(getComputedStyle(el).transitionDuration) <= 0.001);
    expect(getComputedStyle(el).transitionProperty).toBe("height");
    expect(Number.parseFloat(getComputedStyle(el).transitionDuration)).toBeLessThanOrEqual(0.001);
  });
});
