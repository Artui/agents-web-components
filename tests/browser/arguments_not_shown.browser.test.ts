import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { parseArgumentDisplays } from "../../src/tools/parse_argument_displays.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import type { PayloadDisplay } from "../../src/ui/progress/readable_payload.js";
import { ToolCallCard } from "../../src/ui/progress/tool_call_card.js";
import { composeStyles } from "../../src/ui/styles.js";
import { DEFAULT_UI_STRINGS, type UiStrings } from "../../src/ui/ui_strings.js";
import { consentCard } from "../../src/widget/consent_card.js";
import { DEFAULT_WIDGET_STRINGS } from "../../src/widget/widget_strings.js";
import { WIDGET_STYLES } from "../../src/widget/widget_styles.js";

/** The line about arguments a card leaves out, and its View raw, as a browser lays them out. */

const LONG: UiStrings = {
  ...DEFAULT_UI_STRINGS,
  argumentNotShown: "Ein Argument dieses Aufrufs wird in der Liste oben nicht angezeigt",
  toolPayloadViewRaw: "Rohdaten anzeigen",
  toolPayloadHideRaw: "Rohdaten ausblenden",
};
const ARGS = { supplier: "Northwind", amount: 1249.5, pay_from: "reserve account" };
const display: PayloadDisplay = {
  arguments: parseArgumentDisplays({
    pay_from: { "x-hidden": true },
  }) as NonNullable<PayloadDisplay["arguments"]>,
};

/** A shadow root with `styles`, the chat's by default, around a box `width` wide. */
function stage(width: number, styles = composeStyles()): HTMLElement {
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = styles;
  const box = document.createElement("div");
  box.style.width = `${width}px`;
  root.append(style, box);
  document.body.append(host);
  return box;
}

const CARDS: Record<string, (box: HTMLElement, strings: UiStrings) => void> = {
  approval: (box, strings) => {
    void requestApproval(
      box,
      { toolName: "t", args: ARGS },
      { onEdit: () => {}, display, strings },
    );
  },
  confirmation: (box, strings) => {
    void requestConfirmation(box, { toolName: "t", args: ARGS }, { display, strings });
  },
  "tool card": (box, strings) => {
    const card = new ToolCallCard("t", ARGS, "T", strings, { display });
    card.showExactArguments();
    box.append(card.element);
  },
  "widget consent": (box, strings) => {
    const consent = { token: "k", tool: "t", arguments: ARGS, prompt: null };
    const said = { ...DEFAULT_WIDGET_STRINGS, ...strings };
    box.append(consentCard(consent, said, () => {}, { display }));
  },
};

const one = (box: ParentNode, selector: string): HTMLElement => {
  const found = box.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`no ${selector}`);
  }
  return found;
};
const rect = (box: ParentNode, selector: string): DOMRect =>
  one(box, selector).getBoundingClientRect();

afterEach(() => {
  document.body.replaceChildren();
});

describe.each(Object.keys(CARDS))("the line on a %s", (name) => {
  const draw = (width: number, strings: UiStrings): HTMLElement => {
    const box = stage(width, name === "widget consent" ? WIDGET_STYLES : undefined);
    CARDS[name]?.(box, strings);
    expect(box.querySelector(".arguments-not-shown")).not.toBeNull();
    return box;
  };

  it.each([
    ["a phone's card", 319, DEFAULT_UI_STRINGS],
    ["a narrow card in long words", 200, LONG],
  ])("keeps both inside %s, apart from each other", async (_, width, strings) => {
    await page.viewport(375, 812);
    const box = draw(width, strings);
    const card = (box.firstElementChild as HTMLElement).getBoundingClientRect();
    const line = rect(box, ".arguments-not-shown");
    const toggle = rect(box, ".tool-call-raw-toggle");
    for (const each of [line, toggle]) {
      expect(each.width).toBeGreaterThan(0);
      expect(each.left).toBeGreaterThanOrEqual(card.left);
      expect(each.right).toBeLessThanOrEqual(card.right);
    }
    expect(line.right <= toggle.left || line.bottom <= toggle.top).toBe(true);
  });

  it("is on one row with its control on a phone, which stays at the end when pressed", async () => {
    await page.viewport(375, 812);
    const box = draw(319, DEFAULT_UI_STRINGS);
    const line = rect(box, ".arguments-not-shown");
    const before = rect(box, ".tool-call-raw-toggle");
    expect(line.top).toBeLessThan(before.bottom);
    expect(line.bottom).toBeGreaterThan(before.top);
    one(box, ".tool-call-raw-toggle").click();
    expect(rect(box, ".tool-call-raw-toggle").right).toBeCloseTo(before.right, 0);
  });

  it("is gone while the raw text shows, whatever display a page gives its part", () => {
    const box = draw(319, DEFAULT_UI_STRINGS);
    const page = document.createElement("style");
    page.textContent = "div::part(arguments-not-shown) { display: block; padding: 8px; }";
    document.body.append(page);
    const shown = (): string => getComputedStyle(one(box, ".arguments-not-shown")).display;
    expect(shown()).toBe("block");
    one(box, ".tool-call-raw-toggle").click();
    expect(shown()).toBe("none");
  });
});

describe("an approval card's raw text", () => {
  it("is in the face and the box of the tool card's", () => {
    const box = stage(319);
    CARDS["approval"]?.(box, DEFAULT_UI_STRINGS);
    one(box, ".tool-call-raw-toggle").click();
    const raw = getComputedStyle(one(box, ".approval-edit > .tool-call-args"));
    expect(raw.fontFamily).toContain("monospace");
    expect(raw.whiteSpace).toBe("pre-wrap");
    expect(raw.maxHeight).toBe("160px");
  });
});

describe("an approval card past the levels it opens", () => {
  it("scrolls the rest in its place, so that the card's end stays near what it asks", () => {
    let args: Record<string, unknown> = { delete_all: true };
    for (let level = 0; level < 520; level += 1) {
      args = { folder: args };
    }
    const box = stage(319);
    void requestApproval(box, { toolName: "t", args }, { onEdit: () => {} });
    const rest = one(box, '[data-kind="json"]');
    expect(rest.textContent).toContain('{"delete_all":true}');
    expect(rest.scrollHeight).toBeGreaterThan(1000);
    expect(rest.clientHeight).toBeLessThanOrEqual(160);
    rest.scrollTop = rest.scrollHeight;
    expect(rest.scrollTop).toBeGreaterThan(0);
    const last = rest.getBoundingClientRect();
    expect(rect(box, ".approval-actions").top - last.bottom).toBeLessThan(40);
    expect(last.right).toBeLessThanOrEqual(rect(box, ".approval").right);
  });
});
