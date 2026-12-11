import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * A list result drawn as titled rows keeps its look in a narrow card.
 *
 * Pinned in the browser because each rule is a computed style or a layout box, which happy-dom
 * does not compute: the rule between rows, the title's weight, a long title wrapping instead of
 * widening the card, and the hidden attribute beating the region's own display.
 */

const LONG = "INV-".concat("W".repeat(90));

const CATALOG = [
  {
    name: "list_invoices",
    summary: "List invoices",
    result: { rows: "items", fields: { number: { role: "label" } } },
  },
];

const RESULT = JSON.stringify({
  items: [
    { number: LONG, note: "first" },
    { number: "INV-2", note: "second" },
  ],
});

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

async function tick(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 30));
}

async function rows(): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: () => Promise.resolve(CATALOG) }));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("data-tools-url", "/agent/tools/");
  el.style.width = "320px";
  el.style.height = "640px";
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("tc1", "list_invoices", {});
        emit.toolResult("tc1", RESULT);
        emit.runEnd();
      },
    }).agent;
  document.body.appendChild(el);
  await tick();
  void el.sendMessage("go");
  await tick();
  el.shadowRoot?.querySelector<HTMLElement>(".tool-call-toggle")?.click();
  const found = el.shadowRoot?.querySelector<HTMLElement>(".tool-call-rows");
  if (!found) {
    throw new Error("expected the titled rows");
  }
  return found;
}

describe("titled result rows at 320px", () => {
  it("rules between rows only, not above the first", async () => {
    const [first, second] = (await rows()).querySelectorAll<HTMLElement>(".tool-call-row");
    expect(getComputedStyle(first as HTMLElement).borderTopWidth).toBe("0px");
    const rule = getComputedStyle(second as HTMLElement);
    expect(rule.borderTopWidth).toBe("1px");
    expect(rule.borderTopStyle).toBe("solid");
  });

  it("sets the title in a heavier weight than the values", async () => {
    const region = await rows();
    const title = getComputedStyle(region.querySelector(".tool-call-row-title") as HTMLElement);
    expect(title.fontWeight).toBe("600");
    const value = region.querySelector(".tool-call-row dd") as HTMLElement;
    expect(getComputedStyle(value).fontWeight).not.toBe("600");
  });

  it("wraps an unbroken title inside the card, whatever wrap rule it inherits", async () => {
    const region = await rows();
    // The card hands down break-word, which also wraps; the title must not lean on it.
    region.style.overflowWrap = "normal";
    region.style.wordBreak = "normal";
    const title = region.querySelector(".tool-call-row-title") as HTMLElement;
    expect(title.textContent).toBe(LONG);
    expect(region.offsetWidth).toBeGreaterThan(0);
    expect(region.scrollWidth).toBe(region.offsetWidth);
    expect(title.scrollWidth).toBe(title.offsetWidth);
  });

  it("is not drawn while hidden", async () => {
    const region = await rows();
    expect(getComputedStyle(region).display).toBe("flex");
    region.hidden = true;
    expect(getComputedStyle(region).display).toBe("none");
  });
});
