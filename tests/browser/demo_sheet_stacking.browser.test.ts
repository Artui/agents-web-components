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
const RECIPE = "ag-ui-chat:is([data-sheet-dimmed], [data-sheet-dragging])";

function mount(attributes: Record<string, string> = {}): { el: AgUiChat; bar: HTMLElement } {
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
  el.style.setProperty("--ag-ui-motion", "0s");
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
});
