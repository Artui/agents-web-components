import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * The theme toggle's mark per scheme: `icon-theme-light` while the panel is
 * drawn light, `icon-theme-dark` while dark, and `theme` for both where a host
 * gives one mark. Chromium, because slot assignment and what renders are the
 * assertions: happy-dom's slotting is not a browser's.
 */

function mark(slot: string, text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.setAttribute("slot", slot);
  span.textContent = text;
  return span;
}

function mount(theme: string, children: readonly Element[]): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-theme-toggle", "");
  el.setAttribute("theme", theme);
  el.append(...children);
  document.body.appendChild(el);
  return el;
}

function toggle(el: AgUiChat): HTMLButtonElement {
  const found = el.shadowRoot?.querySelector<HTMLButtonElement>(".header-btn--theme");
  if (found === null || found === undefined) {
    throw new Error("expected the theme toggle");
  }
  return found;
}

/** The host children the toggle renders: the outermost slot holding any wins. */
function filledBy(el: AgUiChat): Element[] {
  for (const slot of toggle(el).querySelectorAll("slot")) {
    if (slot.assignedElements().length > 0) {
      return slot.assignedElements();
    }
  }
  return [];
}

/** Whether the built-in glyph is drawn, which a filled slot replaces. */
function builtIn(el: AgUiChat): boolean {
  return (toggle(el).querySelector("svg.glyph")?.getBoundingClientRect().width ?? 0) > 0;
}

describe("the theme toggle's slots", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
  });

  it("fills the toggle with each scheme's own mark, and swaps it on a flip", () => {
    const light = mark("icon-theme-light", "L");
    const dark = mark("icon-theme-dark", "D");
    const el = mount("light", [light, dark]);

    expect(filledBy(el)).toEqual([light]);
    expect(builtIn(el)).toBe(false);
    expect(light.getBoundingClientRect().width).toBeGreaterThan(0);
    expect(dark.getBoundingClientRect().width).toBe(0);

    el.toggleTheme();
    expect(el.getAttribute("theme")).toBe("dark");
    expect(filledBy(el)).toEqual([dark]);
    expect(builtIn(el)).toBe(false);
    expect(light.getBoundingClientRect().width).toBe(0);
    expect(dark.getBoundingClientRect().width).toBeGreaterThan(0);
  });

  it("keeps the built-in glyph for a scheme the host gave no mark", () => {
    const dark = mark("icon-theme-dark", "D");
    const el = mount("light", [dark]);

    expect(filledBy(el)).toEqual([]);
    expect(builtIn(el)).toBe(true);

    el.toggleTheme();
    expect(filledBy(el)).toEqual([dark]);
    expect(builtIn(el)).toBe(false);
  });

  it("takes theme as the mark for both schemes, the fallback a scheme's own slot wins over", () => {
    const shared = mark("theme", "T");
    const el = mount("dark", [shared]);
    expect(filledBy(el)).toEqual([shared]);
    expect(builtIn(el)).toBe(false);

    el.toggleTheme();
    expect(filledBy(el)).toEqual([shared]);
    expect(builtIn(el)).toBe(false);

    const light = mark("icon-theme-light", "L");
    el.append(light);
    expect(filledBy(el)).toEqual([light]);
    expect(shared.getBoundingClientRect().width).toBe(0);
  });
});
