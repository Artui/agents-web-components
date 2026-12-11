import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * On a phone the sheet opens by rising from the bottom edge, whatever the
 * desktop placement it came from. getAnimations() names the starting
 * keyframe the browser actually transitions from, which a stylesheet string
 * cannot: the desktop slide and scale are inherited rules, not sheet ones.
 */

const PHONE = { width: 375, height: 812 };

const RISING: [string, Record<string, string>][] = [
  ["sidebar on the right", { placement: "sidebar" }],
  ["sidebar on the left", { placement: "sidebar", "data-side": "left" }],
  ["floating", { placement: "floating" }],
  ["bottom-left", { placement: "bottom-left" }],
  ["side", { placement: "side" }],
  ["no placement", {}],
];

function mount(attributes: Record<string, string>): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("data-small-viewport", "sheet");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  return el;
}

function chat(el: AgUiChat): HTMLElement {
  return el.shadowRoot?.querySelector(".chat") as HTMLElement;
}

function transformTransition(element: Element): CSSTransition | undefined {
  return element
    .getAnimations()
    .find(
      (animation): animation is CSSTransition =>
        animation instanceof CSSTransition && animation.transitionProperty === "transform",
    );
}

async function mountCollapsed(attributes: Record<string, string>): Promise<AgUiChat> {
  const el = mount(attributes);
  el.setCollapsed(true);
  await settled(el);
  expect(el.hasAttribute("data-narrow")).toBe(true);
  expect(el.hasAttribute("collapsed")).toBe(true);
  return el;
}

async function settled(el: AgUiChat): Promise<void> {
  await Promise.all(
    chat(el)
      .getAnimations()
      .map((animation) => animation.finished),
  );
  getComputedStyle(chat(el)).transform;
}

function startingTransform(el: AgUiChat): string {
  const effect = transformTransition(chat(el))?.effect;
  const keyframe = effect instanceof KeyframeEffect ? effect.getKeyframes()[0] : undefined;
  return String(Reflect.get(keyframe ?? {}, "transform"));
}

describe("the sheet rises from the bottom edge (real browser)", () => {
  beforeAll(async () => {
    defineChat();
    await page.viewport(PHONE.width, PHONE.height);
    await vi.waitUntil(() => window.innerWidth === PHONE.width);
  });

  afterEach(async () => {
    document.body.innerHTML = "";
    sessionStorage.clear();
    localStorage.clear();
    await cdp().send("Emulation.setEmulatedMedia", { features: [] });
  });

  afterAll(async () => {
    await page.viewport(1280, 800);
  });

  it.each(RISING)("%s opens from a translateY at the bottom edge", async (_name, attributes) => {
    const el = await mountCollapsed(attributes);

    el.toggleCollapsed();

    expect(startingTransform(el)).toBe("translateY(100%)");
    await settled(el);
    expect(getComputedStyle(chat(el)).transform).toBe("none");
  });

  it("keeps the peek strip's collapsed panel unmoved", () => {
    const el = mount({ placement: "sidebar", "collapse-to": "peek" });
    el.setCollapsed(true);
    expect(el.hasAttribute("data-sheet-peek")).toBe(true);
    expect(el.hasAttribute("collapsed")).toBe(true);
    expect(getComputedStyle(chat(el)).transform).toBe("none");
  });

  it.each(RISING)("%s slides nowhere under reduced motion", async (_name, attributes) => {
    await cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const el = await mountCollapsed(attributes);

    el.toggleCollapsed();

    const transition = transformTransition(chat(el));
    const duration = transition ? Number(transition.effect?.getComputedTiming().duration) : 0;
    expect(duration).toBeLessThanOrEqual(1);
  });
});
