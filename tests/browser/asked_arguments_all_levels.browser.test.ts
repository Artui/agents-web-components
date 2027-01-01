import { afterEach, describe, expect, it } from "vitest";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import { renderReadablePayload } from "../../src/ui/progress/readable_payload.js";
import { composeStyles } from "../../src/ui/styles.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { consentCard } from "../../src/widget/consent_card.js";
import { DEFAULT_WIDGET_STRINGS } from "../../src/widget/widget_strings.js";
import { WIDGET_STYLES } from "../../src/widget/widget_styles.js";

/** Deep and long arguments on the cards that ask, in a real layout. */

type Args = Record<string, unknown>;

afterEach(() => {
  document.body.replaceChildren();
});

/** A box `width` wide in a shadow root that has `styles`. */
function box(width: number, styles = composeStyles()): HTMLElement {
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  const sheet = document.createElement("style");
  sheet.textContent = styles;
  const inner = document.createElement("div");
  inner.style.width = `${width}px`;
  root.append(sheet, inner);
  document.body.append(host);
  return inner;
}

const CARDS: Record<string, (width: number, args: Args) => HTMLElement> = {
  approval(width, args) {
    const slot = box(width);
    void requestApproval(slot, { toolName: "t", args }, { onEdit: () => {} });
    return slot.querySelector(".approval") as HTMLElement;
  },
  confirmation(width, args) {
    const slot = box(width);
    void requestConfirmation(slot, { toolName: "t", args });
    return slot.querySelector(".confirm") as HTMLElement;
  },
  "widget consent"(width, args) {
    const slot = box(width, WIDGET_STYLES);
    const consent = { prompt: null, tool: "t", arguments: args, token: "" };
    slot.append(consentCard(consent, DEFAULT_WIDGET_STRINGS, () => {}));
    return slot.querySelector(".consent") as HTMLElement;
  },
};

const SIX: Args = {
  one: { a: "first", two: [{ three: { four: { five: { e: "fifth", f: ["the sixth level"] } } } }] },
  grid: [[[["cell 1", "cell 2"], ["cell 3"]]]],
};

/** `inside` within `levels` objects, one in another. */
function within(levels: number, inside: unknown): Args {
  let value = inside;
  for (let level = 0; level < levels; level += 1) {
    value = { next: value };
  }
  return value as Args;
}

const many = (count: number): Args =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`key_${index}`, `v${index}`]));

describe.each(Object.entries(CARDS))("deep and long arguments on the %s card", (_, draw) => {
  it("holds six levels inside a phone's card, with no sideways scroll", () => {
    const card = draw(300, SIX);
    const edge = card.getBoundingClientRect();
    const drawn = [...card.querySelectorAll<HTMLElement>('[data-kind="text"]')];
    expect(drawn).toHaveLength(6);
    for (const cell of drawn) {
      const { left, right, width } = cell.getBoundingClientRect();
      expect(width).toBeGreaterThan(60);
      expect(left).toBeGreaterThanOrEqual(edge.left);
      expect(right).toBeLessThanOrEqual(edge.right);
    }
    const list = card.querySelector(".tool-call-fields") as HTMLElement;
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  });

  it("keeps twenty levels and the JSON past them in a narrow card, which scrolls to it", () => {
    const card = draw(220, within(25, { end: "last" }));
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    const json = card.querySelector<HTMLElement>('[data-kind="json"]') as HTMLElement;
    json.scrollIntoView({ inline: "end", block: "nearest" });
    expect(json.getBoundingClientRect().right).toBeLessThanOrEqual(
      card.getBoundingClientRect().right,
    );
    expect(json.getBoundingClientRect().width).toBeGreaterThan(40);
    const { direction, fontFamily } = getComputedStyle(json);
    expect([direction, fontFamily]).toEqual(["ltr", expect.stringContaining("monospace")]);
  });

  it("lines up the columns of a thousand rows, each laid out on its own", () => {
    const card = draw(300, { short: many(999), long: { ...many(999), "a much longer key": "x" } });
    const [whole, short, long] = [...card.querySelectorAll("dl")];
    expect([whole, short, long].map((list) => getComputedStyle(list as Element).display)).toEqual([
      "grid",
      "grid",
      "block",
    ]);
    const cells = [...(long?.querySelectorAll("dd") ?? [])];
    expect(cells).toHaveLength(1000);
    expect(new Set(cells.map((cell) => cell.getBoundingClientRect().left)).size).toBe(1);
    const row = long?.querySelector(".tool-call-field") as HTMLElement;
    const [label, value] = [...row.children].map((each) => each.getBoundingClientRect());
    expect(value?.top).toBe(label?.top);
    expect(value?.left).toBeGreaterThanOrEqual(label?.right ?? Number.NaN);
  });

  it("keeps the bullets of a thousand plain values, in the room the markers had", () => {
    const values = Array.from({ length: 1000 }, (_each, index) => `v${index}`);
    const card = draw(300, { few: ["a"], values });
    const [few, all] = [...card.querySelectorAll("ul")];
    const item = all?.lastElementChild as HTMLElement;
    expect(getComputedStyle(item).display).toBe("block");
    expect(getComputedStyle(item, "::before").content).toBe('"\u2022"');
    const text = (li: Element | null | undefined): number => {
      const range = document.createRange();
      range.selectNodeContents(li as Element);
      return range.getBoundingClientRect().left - (li as Element).getBoundingClientRect().left;
    };
    expect(text(item)).toBeCloseTo(text(few?.firstElementChild), 0);
  });
});

describe("a list of arguments no card can hold at once", () => {
  it("draws two hundred thousand of them, where a browser refuses that many at a time", () => {
    const list = renderReadablePayload(many(200_000), DEFAULT_UI_STRINGS, {
      nested: "expand",
      exact: true,
    });
    expect(list?.childElementCount).toBe(200_000);
    expect(list?.lastElementChild?.textContent).toBe("Key 199999v199999");
  });

  it("shades the edge of the confirmation's box, under what scrolls to its end", () => {
    const card = CARDS["confirmation"]?.(300, many(200)) as HTMLElement;
    const region = card.querySelector(".confirm-args") as HTMLElement;
    expect(region.scrollHeight).toBeGreaterThan(region.clientHeight);
    const { backgroundAttachment, backgroundImage } = getComputedStyle(region);
    expect(backgroundAttachment).toBe("local, local, scroll, scroll");
    expect(backgroundImage.match(/linear-gradient/g)).toHaveLength(3);
  });

  it("sets a list in a list in, under its heading", () => {
    const card = CARDS["approval"]?.(300, { grid: [[["a"]]] }) as HTMLElement;
    const headings = [...card.querySelectorAll(".tool-call-field-item-label")];
    const [outer, inner] = headings.map((each) => each.getBoundingClientRect().left);
    expect((inner as number) - (outer as number)).toBe(9);
  });

  it("is still put away when the person edits the call as JSON", () => {
    const card = CARDS["approval"]?.(300, many(1000)) as HTMLElement;
    card.querySelector<HTMLButtonElement>(".approval-mode--json")?.click();
    const list = card.querySelector(".tool-call-fields") as HTMLElement;
    expect([list.hidden, getComputedStyle(list).display]).toEqual([true, "none"]);
  });
});
