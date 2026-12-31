import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";
import { forceColours, PALETTES, system } from "../helpers/forced_colours.js";

/**
 * Where the waiting mark sits on each collapsed control: in the corner of the round launcher, in
 * the rail's column, and at the end of the bottom bar. All layout, so it needs a browser.
 */

async function waiting(attrs: Readonly<Record<string, string>> = {}): Promise<AgUiChat> {
  await page.viewport(1280, 800);
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("title-text", "Orders");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  el.style.setProperty("--ag-ui-motion", "0s");
  el.askUser = true;
  el.agentFactory = () =>
    makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        emit.toolCall("q1", "ask_user", { question: "Which day?" });
        emit.runEnd();
      },
    }).agent;
  document.body.append(el);
  el.setCollapsed(true);
  void el.sendMessage("go");
  await vi.waitFor(() => expect(el.asking).toBe(true));
  for (let frame = 0; frame < 3; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  return el;
}

const find = (el: AgUiChat, selector: string): HTMLElement =>
  el.shadowRoot?.querySelector(selector) as HTMLElement;

const box = (el: AgUiChat, selector: string): DOMRect => find(el, selector).getBoundingClientRect();

const RAIL = { placement: "sidebar" };

/** The collapsed states that draw the mark as a dot, its words kept for a screen reader. */
const DOTS: [string, Readonly<Record<string, string>>][] = [
  ["round launcher", {}],
  ["rail", RAIL],
];

beforeAll(defineChat);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  document.body.replaceChildren();
  await forceColours();
});

describe("where a collapsed chat puts its waiting mark", () => {
  it("sits on the bottom right corner of the round launcher", async () => {
    const el = await waiting();
    const launcher = box(el, ".launcher");
    const mark = box(el, ".launcher .waiting-words");
    expect(Math.abs(mark.right - launcher.right)).toBeLessThanOrEqual(4);
    expect(Math.abs(mark.bottom - launcher.bottom)).toBeLessThanOrEqual(4);
  });

  it("stands in the rail's column, under the icon", async () => {
    const el = await waiting(RAIL);
    const rail = box(el, ".launcher");
    const icon = box(el, ".launcher .icon-holder");
    const mark = box(el, ".launcher .waiting-words");
    expect(getComputedStyle(find(el, ".launcher .waiting")).position).toBe("static");
    expect(mark.top).toBeGreaterThanOrEqual(icon.bottom);
    expect(mark.top - icon.bottom).toBeLessThan(40);
    expect(Math.abs(mark.left + mark.right - rail.left - rail.right)).toBeLessThanOrEqual(2);
  });

  it.each(DOTS)("keeps the words out of the dot on the %s", async (_name, attrs) => {
    const el = await waiting(attrs);
    const words = find(el, ".launcher .waiting-words");
    const written = document.createRange();
    written.selectNodeContents(words);
    expect(words.textContent).toBe("Waiting for you");
    // Past the edge of a box that clips, so none of it is drawn.
    expect(getComputedStyle(words).overflow).toBe("hidden");
    expect(written.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      words.getBoundingClientRect().right - 0.5,
    );
  });

  it("comes after the title in the bottom bar", async () => {
    const el = await waiting({ "collapse-to": "bar" });
    const title = box(el, ".launcher .rail-label");
    expect(title.width).toBeGreaterThan(0);
    expect(box(el, ".launcher .waiting-words").left).toBeGreaterThanOrEqual(title.right);
  });

  it.each(PALETTES)("rings the launcher's dot off it in forced %s colours", async (palette) => {
    const el = await waiting();
    await forceColours(palette);
    const dot = getComputedStyle(find(el, ".launcher .waiting-words"));
    expect([dot.outlineStyle, dot.outlineWidth, dot.outlineColor]).toEqual([
      "solid",
      "2px",
      system("Canvas"),
    ]);
  });
});
