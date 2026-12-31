import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";
import { forceColours, PALETTES, system } from "../helpers/forced_colours.js";

/**
 * What a collapsed chat shows while it waits for the person: a still mark and its words, on the
 * launcher, the rail, the bottom bar and the sheet's strip, in place of the mark that moves.
 *
 * In the browser because it is all computed style, layout and the accessibility tree.
 */

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

/** Each collapsed state: how it is asked for, the control that opens it, and how it shows a run. */
const PLACES = {
  launcher: { attrs: {}, view: DESKTOP, control: ".launcher", words: false },
  rail: { attrs: { placement: "sidebar" }, view: DESKTOP, control: ".launcher", words: false },
  bar: { attrs: { "collapse-to": "bar" }, view: DESKTOP, control: ".launcher", words: true },
  "bar on a phone": {
    attrs: { "collapse-to": "bar" },
    view: PHONE,
    control: ".launcher",
    words: true,
  },
  strip: {
    attrs: { "collapse-to": "peek", "data-small-viewport": "sheet" },
    view: PHONE,
    control: ".sheet-strip-title",
    words: true,
  },
} as const;
type Place = (typeof PLACES)[keyof typeof PLACES];

const EACH = Object.entries(PLACES) as [string, Place][];

const settle = async (): Promise<void> => {
  for (let frame = 0; frame < 3; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** A collapsed chat. Its run asks a question, unless it only `works`. */
async function collapsed({ attrs, view }: Place, works = false): Promise<AgUiChat> {
  await page.viewport(view.width, view.height);
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("title-text", "Orders and returns for the whole of the northern shop");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  el.style.setProperty("--ag-ui-motion", "0s");
  el.askUser = true;
  el.agentFactory = () =>
    makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        if (works) {
          await new Promise(() => {});
        }
        emit.toolCall("q1", "ask_user", { question: "Which day?" });
        emit.runEnd();
      },
    }).agent;
  document.body.append(el);
  el.setCollapsed(true);
  await settle();
  void el.sendMessage("go");
  await vi.waitFor(() => expect(works ? el.running : el.asking).toBe(true));
  await settle();
  return el;
}

function find(el: AgUiChat, selector: string): HTMLElement {
  return el.shadowRoot?.querySelector(selector) as HTMLElement;
}

/** What draws the dot: the words' own mark, or the words clipped to a dot. */
function dot(el: AgUiChat, { control, words }: Place): CSSStyleDeclaration {
  return getComputedStyle(find(el, `${control} .waiting-words`), words ? "::before" : undefined);
}

/** The name and the description a screen reader is given for `selector`. */
async function spoken(selector: string): Promise<{ name?: string; description?: string }> {
  const session = cdp() as unknown as {
    send(method: string, params?: object): Promise<Record<string, never>>;
  };
  const { result } = (await session.send("Runtime.evaluate", {
    expression: `(() => {
      const inside = (view) => {
        const chat = view.document.querySelector("${ELEMENT_TAG}");
        if (chat) return chat.shadowRoot.querySelector("${selector}");
        for (let i = 0; i < view.frames.length; i += 1) {
          const found = inside(view.frames[i]);
          if (found) return found;
        }
        return null;
      };
      return inside(window);
    })()`,
  })) as unknown as { result: { objectId: string } };
  const { nodes } = (await session.send("Accessibility.getPartialAXTree", {
    objectId: result.objectId,
    fetchRelatives: false,
  })) as unknown as {
    nodes: { name?: { value: string }; description?: { value: string } }[];
  };
  const [node] = nodes;
  return { name: node?.name?.value ?? "", description: node?.description?.value ?? "" };
}

beforeAll(defineChat);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(async () => {
  document.body.replaceChildren();
  await forceColours();
});

describe.each(EACH)("the %s of a chat that waits for the person", (_name, place) => {
  it("has a still mark in the accent, and no mark that moves", async () => {
    const el = await collapsed(place);
    const { control, words } = place;
    // `none` where the run's mark is taken away, `normal` where there never was one.
    expect(["none", "normal"]).toContain(getComputedStyle(find(el, control), "::after").content);
    const mark = dot(el, place);
    expect(mark.animationName).toBe("none");
    expect(mark.borderRadius).toBe("50%");
    const probe = document.createElement("i");
    probe.style.background = "var(--_accent)";
    find(el, control).append(probe);
    expect(mark.backgroundColor).toBe(getComputedStyle(probe).backgroundColor);
    probe.remove();

    const text = find(el, `${control} .waiting-words`);
    const box = text.getBoundingClientRect();
    if (words) {
      const within = find(el, control).getBoundingClientRect();
      // Whole beside a title too long for the bar, which is what gives way.
      expect(text.scrollWidth).toBe(text.clientWidth);
      const title = find(el, `${control} :is(.rail-label, .sheet-strip-label)`);
      expect(title.clientWidth).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(within.left);
      expect(box.right).toBeLessThanOrEqual(within.right);
    } else {
      expect([box.width, box.height]).toEqual([14, 14]);
    }
  });

  it.each([false, true])(
    "keeps words of any length within its control, badge %s",
    async (badge) => {
      const el = await collapsed(place);
      for (const count of el.shadowRoot?.querySelectorAll<HTMLElement>(
        ".launcher-badge, .sheet-strip-badge",
      ) ?? []) {
        count.hidden = !badge;
        count.textContent = "9+";
      }
      const text = find(el, `${place.control} .waiting-words`);
      text.textContent = "Waiting for you ".repeat(20);
      const box = text.getBoundingClientRect();
      const within = find(el, place.control).getBoundingClientRect();
      expect(box.right).toBeLessThanOrEqual(within.right + (place.words ? 0 : 2));
      expect(box.left).toBeGreaterThanOrEqual(within.left);
    },
  );

  it("describes its control by the words while it waits, and not before or after", async () => {
    const el = await collapsed(place);
    expect(await spoken(place.control)).toEqual({ name: "Expand", description: "Waiting for you" });

    await el.stop();
    await vi.waitFor(() => expect(el.asking).toBe(false));
    expect(await spoken(place.control)).toEqual({ name: "Expand", description: "" });
    expect(getComputedStyle(find(el, `${place.control} .waiting-words`)).display).toBe("none");
  });

  it("does not claim to wait while the run only works", async () => {
    const el = await collapsed(place, true);
    expect(getComputedStyle(find(el, `${place.control} .waiting-words`)).display).toBe("none");
    if (place.words) {
      const mark = getComputedStyle(find(el, place.control), "::after");
      expect(mark.animationName).toBe("ag-ui-dock-running");
    }
  });

  it.each(PALETTES)("keeps the mark in forced %s colours", async (palette) => {
    const el = await collapsed(place);
    await forceColours(palette);
    expect(dot(el, place).backgroundColor).toBe(system("CanvasText"));
  });

  it("says it in the host's language", async () => {
    const el = await collapsed(place);
    el.remove();
    el.strings = { chatWaiting: "Wartet auf dich" };
    document.body.append(el);
    expect(find(el, `${place.control} .waiting-words`).textContent).toBe("Wartet auf dich");
  });
});

describe.each(EACH)("the %s with answers unread as well", (_name, place) => {
  it("shows the count and the mark apart, and keeps the controls beside them", async () => {
    const el = await collapsed(place);
    const badge = find(el, `${place.control} :is(.launcher-badge, .sheet-strip-badge)`);
    badge.textContent = "3";
    badge.hidden = false;

    const count = badge.getBoundingClientRect();
    const mark = find(el, `${place.control} .waiting-words`).getBoundingClientRect();
    expect(count.width).toBeGreaterThan(0);
    const apart =
      count.bottom <= mark.top ||
      count.top >= mark.bottom ||
      count.right <= mark.left ||
      count.left >= mark.right;
    expect(apart).toBe(true);
    if (place.words) {
      const history = find(el, ".bar-history, .sheet-strip-history");
      const { width, right } = history.getBoundingClientRect();
      expect(width).toBeGreaterThanOrEqual(32);
      expect(right).toBeLessThanOrEqual(place.view.width);
    }
  });
});

it("adds no gap to the bar at rest", async () => {
  const el = await collapsed(PLACES.bar, true);
  const title = find(el, ".launcher .rail-label").getBoundingClientRect();
  const icon = find(el, ".launcher .icon-holder").getBoundingClientRect();
  expect(title.left - icon.right).toBeCloseTo(8, 0);
});
