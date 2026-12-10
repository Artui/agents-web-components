import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * `data-small-viewport-breakpoint` moves the phone cut for every reader of it:
 * the full-bleed shape, the collapse surfaces, the greeting, the side column's
 * page-width cap, the width `dockWidth` reports and the maximize control. Each
 * width is set for real, since the subject is a query on it.
 */

const DESKTOP = { width: 1280, height: 800 };
const HEIGHT = 800;

const settle = (): Promise<null> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

function mount(attributes: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("data-start-open", "");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  return el;
}

/** Whether the panel is the screen: the full-bleed shape's width and radius. */
function fullBleed(el: AgUiChat): boolean {
  const panel = el.shadowRoot?.querySelector(".chat") as HTMLElement;
  return (
    Math.round(el.getBoundingClientRect().width) === window.innerWidth &&
    getComputedStyle(panel).borderTopLeftRadius === "0px"
  );
}

function maximizeOffered(el: AgUiChat): boolean {
  return el.shadowRoot?.querySelector('[part~="maximize-button"]') != null;
}

async function widthTo(width: number): Promise<void> {
  await page.viewport(width, HEIGHT);
  await vi.waitUntil(() => window.innerWidth === width);
  await settle();
}

describe("data-small-viewport-breakpoint (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
  });

  afterAll(async () => {
    await page.viewport(DESKTOP.width, DESKTOP.height);
  });

  describe.each([
    { breakpoint: undefined, cut: 600 },
    { breakpoint: "720", cut: 720 },
  ])("with the cut at $cut", ({ breakpoint, cut }) => {
    const attributes =
      breakpoint === undefined ? {} : { "data-small-viewport-breakpoint": breakpoint };

    it.each([
      [cut - 1, true],
      [cut, true],
      [cut + 1, false],
    ])("at %ipx is narrow: %s, stamped in the task that appends it", async (width, narrow) => {
      await widthTo(width);
      const el = mount(attributes);
      expect(el.hasAttribute("data-narrow")).toBe(narrow);
      await settle();
      expect(fullBleed(el)).toBe(narrow);
      expect(maximizeOffered(el)).toBe(!narrow);
    });

    it.each([
      [cut, false],
      [cut + 1, true],
    ])("a docked sidebar at %ipx reports a dock width: %s", async (width, docked) => {
      await widthTo(width);
      const el = mount({ ...attributes, placement: "sidebar" });
      el.style.setProperty("--ag-ui-motion", "0s");
      await settle();
      await settle();
      expect(el.dockWidth > 0).toBe(docked);
    });

    it("refuses maximize at the cut and allows it just above", async () => {
      await widthTo(cut);
      const narrow = mount(attributes);
      narrow.setMaximized(true);
      expect(narrow.maximized).toBe(false);
      narrow.remove();
      await widthTo(cut + 1);
      const wide = mount(attributes);
      await settle();
      wide.setMaximized(true);
      expect(wide.maximized).toBe(true);
    });

    it("refuses a maximized attribute written in markup on a phone, before connect", async () => {
      await widthTo(cut);
      const el = document.createElement(ELEMENT_TAG) as AgUiChat;
      for (const [name, value] of Object.entries(attributes)) {
        el.setAttribute(name, value);
      }
      el.setAttribute("maximized", "");
      document.body.appendChild(el);
      await settle();
      expect(el.maximized).toBe(false);
      expect(el.hasAttribute("maximized")).toBe(false);
    });

    it("gives the side column its page-width cap above the cut only", async () => {
      for (const [width, capped] of [
        [cut, false],
        [cut + 1, true],
      ] as const) {
        await widthTo(width);
        const el = mount({ ...attributes, placement: "sidebar" });
        el.style.setProperty("--ag-ui-width", "2000px");
        el.style.setProperty("--ag-ui-min-page-width", "200px");
        await settle();
        const panel = el.shadowRoot?.querySelector(".chat") as HTMLElement;
        const drawn = Math.round(panel.getBoundingClientRect().width);
        // Below the cut the host's own width token stands, uncapped, as it did before.
        expect(capped ? drawn < width - 190 : drawn > width).toBe(true);
        el.remove();
      }
    });
  });

  it("switches shape live as the window crosses the cut, and withdraws maximize", async () => {
    await widthTo(721);
    const el = mount({ "data-small-viewport-breakpoint": "720" });
    await settle();
    el.setMaximized(true);
    expect(el.maximized).toBe(true);
    await widthTo(720);
    await vi.waitUntil(() => el.hasAttribute("data-narrow"));
    expect(fullBleed(el)).toBe(true);
    expect(el.maximized).toBe(false);
    expect(maximizeOffered(el)).toBe(false);
    await widthTo(721);
    await vi.waitUntil(() => !el.hasAttribute("data-narrow"));
    expect(fullBleed(el)).toBe(false);
    expect(maximizeOffered(el)).toBe(true);
  });

  it("moves the cut live when the attribute changes", async () => {
    await widthTo(700);
    const el = mount();
    await settle();
    expect(el.hasAttribute("data-narrow")).toBe(false);
    el.setAttribute("data-small-viewport-breakpoint", "720");
    expect(el.hasAttribute("data-narrow")).toBe(true);
    await settle();
    expect(fullBleed(el)).toBe(true);
    expect(maximizeOffered(el)).toBe(false);
    el.removeAttribute("data-small-viewport-breakpoint");
    expect(el.hasAttribute("data-narrow")).toBe(false);
    await settle();
    expect(maximizeOffered(el)).toBe(true);
  });

  it("keeps the desktop shape under data-small-viewport=off, while still stamping the width", async () => {
    await widthTo(700);
    const el = mount({ "data-small-viewport-breakpoint": "720", "data-small-viewport": "off" });
    await settle();
    expect(el.hasAttribute("data-narrow")).toBe(true);
    expect(fullBleed(el)).toBe(false);
  });

  it("reports an invalid breakpoint and uses 600", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await widthTo(650);
    const el = mount({ "data-small-viewport-breakpoint": "wide" });
    expect(el.hasAttribute("data-narrow")).toBe(false);
    expect(error.mock.calls.some((call) => String(call[0]).includes('="wide"'))).toBe(true);
    error.mockRestore();
  });
});
