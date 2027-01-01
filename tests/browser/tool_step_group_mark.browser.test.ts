import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { THEMES } from "../helpers/control_looks.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";
import { forceColours, isClear, PALETTES, system } from "../helpers/forced_colours.js";

/**
 * The mark of a folded step group in which no step succeeded: the one the tool card draws for the
 * same status, and not the check. In the browser because a mark is a mask or a generated glyph,
 * and only a cascade says which theme drew it.
 */

const SETTLED = ["interrupted", "declined"] as const;
type Settled = (typeof SETTLED)[number];

beforeAll(() => {
  defineChat();
});

afterEach(async () => {
  document.body.replaceChildren();
  document.documentElement.dir = "";
  document.documentElement.style.removeProperty("--ag-ui-tool-icon-interrupted");
  await forceColours();
});

const OUTCOMES: Readonly<Record<Settled, (emit: Emit) => void>> = {
  interrupted: () => {},
  declined: (emit) => emit.toolResult("t1", "no", { outcome: "denied" }),
};

/** A chat whose one call ended as `outcome` says, and the row and card it drew. */
async function settled(theme: string, outcome: Settled | "done") {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("theme", theme);
  el.style.setProperty("--ag-ui-motion", "0s");
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("t1", "look_up", { q: "refunds" });
        if (outcome === "done") {
          emit.toolResult("t1", "ok");
        } else {
          OUTCOMES[outcome](emit);
        }
        emit.runEnd();
      },
    }).agent;
  document.body.append(el);
  void el.sendMessage("Look it up");
  const root = el.shadowRoot as ShadowRoot;
  const one = (selector: string): HTMLElement => root.querySelector(selector) as HTMLElement;
  await expect.poll(() => one(".tool-call")?.getAttribute("data-status")).toBe(outcome);
  await expect.poll(() => one(".tool-group")?.getAttribute("data-state")).toBe(outcome);
  one(".tool-group-head").click();
  return {
    row: one(".tool-group-icon"),
    card: one(".tool-call-icon"),
    label: one(".tool-group-label"),
  };
}

/** What an icon box draws: its own mask and fill, and the glyph and ink inside it. */
function mark(icon: HTMLElement) {
  const box = getComputedStyle(icon);
  const glyph = getComputedStyle(icon, "::before");
  return {
    mask: box.maskImage,
    fill: box.backgroundColor,
    ink: box.color,
    glyph: glyph.content,
    glyphMask: glyph.maskImage,
  };
}

/** The shape drawn, whether the box or its glyph holds it. */
function shape(icon: HTMLElement): string {
  const { mask, glyphMask, glyph } = mark(icon);
  const masked = [mask, glyphMask].find((image) => image !== "none");
  return masked ?? glyph;
}

describe.each(THEMES)("the folded row of one call, under theme '%s'", (theme) => {
  it.each(SETTLED)("draws the card's mark for a call %s, in the card's ink", async (outcome) => {
    const check = await settled(theme, "done");
    const done = { shape: shape(check.row), ink: mark(check.row).ink };
    // The next chat would restore this one's thread.
    document.body.replaceChildren();
    localStorage.clear();
    sessionStorage.clear();

    const { row, card } = await settled(theme, outcome);

    expect(shape(row)).not.toBe(done.shape);
    expect(mark(row).ink).not.toBe(done.ink);
    expect(shape(row)).toBe(shape(card));
    expect(mark(row).ink).toBe(getComputedStyle(card, "::before").color);
    // A glyph has nothing behind it, and a mask is filled with the ink.
    expect(
      mark(row).mask === "none" ? isClear(mark(row).fill) : mark(row).fill === mark(row).ink,
    ).toBe(true);
  });

  it.each(PALETTES.flatMap((palette) => SETTLED.map((outcome) => [outcome, palette] as const)))(
    "keeps the mark of a call %s under forced colours, %s",
    async (outcome, palette) => {
      await forceColours(palette);

      const { row, card } = await settled(theme, outcome);

      expect(shape(row)).toBe(shape(card));
      const { mask, fill } = mark(row);
      expect(mask === "none" ? isClear(fill) : fill === system("CanvasText")).toBe(true);
    },
  );

  it("draws what did not finish as a ring that fills the box, on the row and the card", async () => {
    const { row, card } = await settled(theme, "interrupted");
    const chat = (row.getRootNode() as ShadowRoot).host;

    // A lone step's own head is not drawn in a group, so the card is looked at in a mode of its own.
    for (const [icon, mode] of [
      [row, "grouped"],
      [card, "inline"],
    ] as const) {
      chat.setAttribute("data-tool-display", mode);
      const ring = getComputedStyle(icon, "::before");
      expect(ring.maskImage).toContain("stroke-dasharray");
      expect([ring.width, ring.height]).toEqual(["14px", "14px"]);
      expect(ring.backgroundColor).toBe(ring.color);
      expect(isClear(ring.backgroundColor)).toBe(false);
    }
  });

  it.each(PALETTES)(
    "fills that ring with the text colour under forced colours, %s",
    async (palette) => {
      await forceColours(palette);
      const { row, card } = await settled(theme, "interrupted");

      for (const icon of [row, card]) {
        expect(getComputedStyle(icon, "::before").backgroundColor).toBe(system("CanvasText"));
      }
    },
  );

  it("draws a host's own glyph in its place, with nothing behind it", async () => {
    document.documentElement.style.setProperty("--ag-ui-tool-icon-interrupted", '"!"');
    const { row, card } = await settled(theme, "interrupted");

    for (const icon of [row, card]) {
      const glyph = getComputedStyle(icon, "::before");
      expect(glyph.content).toBe('"!"');
      expect(glyph.maskImage).toBe("none");
      expect(isClear(glyph.backgroundColor)).toBe(true);
      // The box is filled whatever is drawn, so the glyph is put in its middle.
      expect([glyph.alignItems, glyph.justifyContent]).toEqual(["center", "center"]);
    }
  });

  it.each(SETTLED)("draws it unturned, ahead of the label, right to left: %s", async (outcome) => {
    document.documentElement.dir = "rtl";

    const { row, card, label } = await settled(theme, outcome);

    // A glyph Unicode mirrors is mirrored on the row as on the card: both run the same way.
    expect(shape(row)).toBe(shape(card));
    expect(getComputedStyle(row).direction).toBe("rtl");
    expect(getComputedStyle(card).direction).toBe("rtl");
    expect(getComputedStyle(row).transform).toBe("none");
    expect(row.getBoundingClientRect().left).toBeGreaterThan(label.getBoundingClientRect().right);
  });
});
