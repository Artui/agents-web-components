/** How the card of a call still being written is laid out. */

import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { ToolCallCard } from "../../src/ui/progress/tool_call_card.js";

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
});

function drawn(display: string, name: string, label: string | null): ToolCallCard {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-tool-display", display);
  el.style.width = "280px";
  document.body.append(el);
  const card = new ToolCallCard("book_room", {}, name, undefined, { preparing: { label } });
  el.shadowRoot?.querySelector(".messages")?.append(card.element);
  return card;
}

const pill = ({ element }: ToolCallCard): HTMLElement =>
  element.querySelector(".tool-call-status") as HTMLElement;

/** The modern themes clip a pill to nothing, for a screen reader alone. */
const clipped = (card: ToolCallCard): boolean => getComputedStyle(pill(card)).clipPath !== "none";

describe("the card of a call still being written", () => {
  it.each(["inline", "minimal", "compact", "full"])(
    "shows the word its spinner does not say, inside the card, %s",
    (display) => {
      const card = drawn(display, "Book one of the larger meeting rooms", null);
      const word = pill(card).getBoundingClientRect();
      const name = card.element.querySelector(".tool-call-name")?.getBoundingClientRect();

      expect(clipped(card)).toBe(false);
      expect(word.width).toBeGreaterThan(30);
      expect(word.right).toBeLessThanOrEqual(card.element.getBoundingClientRect().right);
      expect(word.left >= (name?.right ?? 0) || word.top >= (name?.bottom ?? 0)).toBe(true);

      card.prepared({ room: "Blue" }, "Book Blue", undefined);
      expect(clipped(card)).toBe(true);
    },
  );

  it("does not say it twice, where the label says it", () => {
    expect(clipped(drawn("compact", "Render a2ui", "Preparing a form"))).toBe(true);
  });
});
