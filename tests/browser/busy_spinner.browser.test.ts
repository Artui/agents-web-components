import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG, ELEMENT_TAG, WIDGET_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineInbox, INBOX_TAG } from "../../src/inbox.js";
import { busyLine } from "../../src/ui/busy/busy_line.js";
import { defineWidget } from "../../src/widget/define_widget.js";
import recorded from "../fixtures/connectors.json";
import { forceColours, PALETTES, system } from "../helpers/forced_colours.js";

/**
 * The one spinner, in the chat's sheet and in an element of its own, in Chromium: whether it turns,
 * what a host's part rule and tokens do to it, and what a reader's settings leave of it.
 */

beforeAll(() => {
  defineChat();
  defineConnectors();
  defineWidget();
  defineInbox();
});

afterEach(async () => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await cdp().send("Emulation.setEmulatedMedia", { features: [] });
});

/** A line in the chat that says something is under way. */
function line(style = ""): { root: ShadowRoot; words: HTMLElement; ring: HTMLElement } {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.style.cssText = style;
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  const words = busyLine("Saving...");
  root.append(words);
  return { root, words, ring: words.querySelector('[part="spinner"]') as HTMLElement };
}

/** The connectors element with its sign-in popup open. */
async function signingIn(): Promise<HTMLElement> {
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          connectors: [{ ...recorded.answers.created.body, authorized: false, editable: true }],
        }),
      ),
  );
  vi.spyOn(window, "open").mockReturnValue({ closed: false, close: () => {} } as Window);
  const el = document.createElement(CONNECTORS_TAG);
  el.setAttribute("data-connectors-url", "/c/");
  document.body.append(el);
  const find = (part: string) =>
    el.shadowRoot?.querySelector<HTMLElement>(`[part~="${part}"]`) ?? null;
  await vi.waitFor(() => expect(find("connector-action")?.textContent).toBe("Connect"));
  find("connector-action")?.click();
  await vi.waitFor(() => expect(find("connector-spinner")).not.toBeNull());
  return find("connector-spinner") as HTMLElement;
}

const turning = (ring: HTMLElement) =>
  ring.getAnimations().map((animation) => animation.playState === "running");
const reducedMotion = () =>
  cdp().send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });

describe("the spinner", () => {
  it("turns beside its words at the size of their text, and stands still under reduced motion", async () => {
    const { words, ring } = line();
    expect(turning(ring)).toEqual([true]);
    expect(`${ring.offsetWidth}px`).toBe(
      `${Math.round(Number.parseFloat(getComputedStyle(words).fontSize))}px`,
    );
    await reducedMotion();
    expect(turning(ring)).toEqual([]);
    expect(ring.offsetWidth).toBeGreaterThan(0);
    expect(words.textContent).toBe("Saving...");
  });

  it("turns in the standalone connectors element too, under both of its parts", async () => {
    const ring = await signingIn();
    expect(turning(ring)).toEqual([true]);
    expect([ring.offsetWidth, ring.offsetHeight]).toEqual([24, 24]);
    expect(ring.getAttribute("part")).toBe("spinner connector-spinner");
    expect(ring.getAttribute("role")).toBe("progressbar");
    expect(ring.hasAttribute("aria-hidden")).toBe(false);
    await reducedMotion();
    expect(turning(ring)).toEqual([]);
  });

  it("takes the host's size, and at 0px leaves nothing but the words", () => {
    expect(line("--ag-ui-spinner-size: 20px").ring.offsetWidth).toBe(20);
    const { words, ring } = line("--ag-ui-spinner-size: 0px");
    expect(ring.getBoundingClientRect().width).toBe(0);
    const range = document.createRange();
    range.selectNode(words.lastChild as Text);
    expect(range.getBoundingClientRect().left).toBeCloseTo(words.getBoundingClientRect().left, 1);
  });

  it("is one part that a host restyles in the chat and in an element of its own", async () => {
    const sheet = document.createElement("style");
    sheet.textContent = "::part(spinner) { border-top-color: rgb(1, 2, 3); }";
    document.body.append(sheet);
    for (const ring of [line().ring, await signingIn()]) {
      expect(getComputedStyle(ring).borderTopColor).toBe("rgb(1, 2, 3)");
    }
  });

  it.each(PALETTES)(
    "keeps the gap that shows it turning under forced colours, %s",
    async (palette) => {
      const { ring } = line();
      await forceColours(palette);
      const { borderTopColor, borderBottomColor } = getComputedStyle(ring);
      expect(borderTopColor).toBe(system("Canvas"));
      expect(borderBottomColor).not.toBe(borderTopColor);
    },
  );
});

describe("the disabled opacity", () => {
  it.each([
    ["", "0.5"],
    ["--ag-ui-disabled-opacity: 0.8", "0.8"],
  ])("under %j dims the chat's Send and its mic alike", (style, opacity) => {
    const { root } = line(style);
    for (const name of ["send", "voice-btn"]) {
      const button = document.createElement("button");
      button.className = name;
      button.disabled = true;
      root.append(button);
      expect(getComputedStyle(button).opacity, name).toBe(opacity);
    }
  });

  it.each([
    [CONNECTORS_TAG, "connector-write"],
    [WIDGET_TAG, "frame-button"],
    [INBOX_TAG, "action"],
  ])("is the same token in %s", (tag, name) => {
    const el = document.createElement(tag);
    document.body.append(el);
    const button = document.createElement("button");
    button.className = name;
    button.setAttribute("aria-disabled", "true");
    el.shadowRoot?.append(button);
    expect(getComputedStyle(button).opacity).toBe("0.5");
    el.style.setProperty("--ag-ui-disabled-opacity", "0.8");
    expect(getComputedStyle(button).opacity).toBe("0.8");
  });
});
