import { expect } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { looks } from "./control_looks.js";

/**
 * Forced colours, as a high-contrast mode sets them, and what a control has to keep under them.
 * A new control is checked by drawing it, then handing it to the `expect` functions here.
 */

/** The two palettes the browser stands in for a high-contrast mode with. */
export const PALETTES = ["light", "dark"] as const;
export type Palette = (typeof PALETTES)[number];

/** Turn forced colours on in `palette`, or off with none. A test that turns them on turns them off. */
export async function forceColours(palette?: Palette): Promise<void> {
  const features =
    palette === undefined
      ? []
      : [
          { name: "forced-colors", value: "active" },
          { name: "prefers-color-scheme", value: palette },
        ];
  await cdp().send("Emulation.setEmulatedMedia", { features });
  expect(matchMedia("(forced-colors: active)").matches).toBe(palette !== undefined);
}

/** `name`, a system colour, as the page's computed styles give it. */
export function system(name: string): string {
  const probe = document.createElement("span");
  probe.style.cssText = `forced-color-adjust: none; color: ${name}`;
  document.body.append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}

/** The browser keeps how clear a forced fill is, so one that is not there is the ground's, clear. */
export const isClear = (fill: string): boolean => /^rgba\(.*, 0\)$/.test(fill);

/**
 * The text and the icons of `el` read on its fill. On any fill but the ground's own the browser
 * paints a ground of its own behind the text, in the ink's colour, unless the adjustment is off.
 */
export function expectReadable(el: HTMLElement): void {
  const { fill, ink } = looks(el);
  if (fill !== system("Canvas") && fill !== system("ButtonFace") && !isClear(fill)) {
    expect(getComputedStyle(el).getPropertyValue("forced-color-adjust")).toBe("none");
    expect([
      [system("Highlight"), system("HighlightText")],
      [system("HighlightText"), system("Highlight")],
    ]).toContainEqual([fill, ink]);
  }
}

/** `chosen` is drawn in the highlight and `other` is not, and both can be read. */
export function expectToldApart(chosen: HTMLElement, other: HTMLElement): void {
  expect(looks(chosen)).toMatchObject({
    fill: system("Highlight"),
    ink: system("HighlightText"),
  });
  expect(looks(other).fill).not.toBe(system("Highlight"));
  expectReadable(chosen);
  expectReadable(other);
}

/** `el` has a line around it that shows on what is behind it. */
export function expectLine(el: HTMLElement): void {
  const { borderTopColor, borderTopStyle, borderTopWidth } = getComputedStyle(el);
  expect(borderTopStyle).not.toBe("none");
  expect(Number.parseFloat(borderTopWidth)).toBeGreaterThanOrEqual(1);
  expect(borderTopColor).not.toBe(system("Canvas"));
  expect(isClear(borderTopColor)).toBe(false);
}

/** `el` has no line, or one in the colour of the ground. */
export function expectNoLine(el: HTMLElement): void {
  const { borderTopColor, borderTopWidth } = getComputedStyle(el);
  expect(borderTopWidth === "0px" || borderTopColor === system("Canvas")).toBe(true);
}

/** `el` changes its fill under the pointer, and can still be read. */
export async function expectHover(el: HTMLElement): Promise<void> {
  const { fill, ink } = looks(el);
  await userEvent.hover(el);
  expect(looks(el).ink).not.toBe(ink);
  if (fill === system("Highlight")) {
    expect(looks(el).fill).not.toBe(fill);
  }
  expectReadable(el);
  await userEvent.unhover(el);
}
