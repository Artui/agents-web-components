import { expect } from "vitest";

/**
 * What a control measures and how it is drawn, read from an element's shadow root in a real engine.
 */

/** The names of `theme` that keep the default theme, and those of the other built-in ones. */
export const DEFAULT_THEMES = ["", "dark", "acme"];
export const OTHER_THEMES = ["classic", "classic dark", "code", "soft", "soft dark", "ledger"];
export const THEMES = [...DEFAULT_THEMES, ...OTHER_THEMES];

/** The corner `theme` gives every text button, or null where each control keeps its own. */
const CORNERS: Record<string, string> = {
  classic: "8px",
  code: "3px",
  soft: "22px",
  ledger: "2px",
};
export const ownCorner = (theme: string): string | null =>
  CORNERS[theme.split(" ")[0] as string] ?? null;

export function all(el: HTMLElement, selector: string): HTMLElement[] {
  return [...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector)].filter((each) =>
    each.checkVisibility(),
  );
}

export function one(el: HTMLElement, selector: string): HTMLElement {
  const [found] = all(el, selector);
  if (found === undefined) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

export const height = (el: HTMLElement): number =>
  Math.round(el.getBoundingClientRect().height * 10) / 10;
const centre = (el: HTMLElement): number => {
  const { top, height: tall } = el.getBoundingClientRect();
  return top + tall / 2;
};

/** Every control is `size` tall and on one line with the others. */
export function expectOneRow(controls: readonly HTMLElement[], size: number, count: number): void {
  expect(controls.map(height)).toEqual(Array.from({ length: count }, () => size));
  for (const each of controls) {
    expect(Math.abs(centre(each) - centre(controls[0] as HTMLElement))).toBeLessThan(0.6);
  }
}

export const looks = (el: HTMLElement) => {
  const style = getComputedStyle(el);
  return {
    fill: style.backgroundColor,
    line: `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`,
    ink: style.color,
    radius: style.borderTopLeftRadius,
    text: `${style.fontWeight} ${style.fontSize}`,
    height: height(el),
  };
};
export const CLEAR = "rgba(0, 0, 0, 0)";

/** The sRGB a screen shows where `colours` are painted one over the other on white. */
function painted(...colours: readonly string[]): number[] {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  for (const each of ["#ffffff", ...colours]) {
    context.fillStyle = each;
    context.fillRect(0, 0, 1, 1);
  }
  return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
}

function luminance(rgb: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
    const part = channel / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of an element's line against what is painted behind the element. */
export function lineContrast(el: HTMLElement): number {
  const behind: string[] = [];
  for (let node: Node | null = el.parentNode; node !== null; ) {
    if (node instanceof Element) {
      behind.unshift(getComputedStyle(node).backgroundColor);
    }
    node = node instanceof ShadowRoot ? node.host : node.parentNode;
  }
  const [light, dark] = [
    luminance(painted(...behind, getComputedStyle(el).borderTopColor)),
    luminance(painted(...behind)),
  ].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** What `name` draws in the element, as a computed colour. */
export function colour(el: HTMLElement, name: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  (el.shadowRoot as ShadowRoot).append(probe);
  const { color } = getComputedStyle(probe);
  probe.remove();
  return color;
}
