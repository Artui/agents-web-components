import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { viewConsent } from "../../src/mcp_apps/view_consent.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * The arguments a card asks about, measured: in every display mode, where the
 * tool card's own may be hidden, and in a panel at its narrowest.
 */

const ARGS = {
  selector_or_label: "#a-long-selector-with-no-spaces-in-it-at-all-to-break-on",
  filter: { name: "Ana", tags: ["one", "two"] },
  ids: [1, 2],
};

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
});

function mount(mode: string, width: string): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-tool-display", mode);
  el.style.width = width;
  el.style.height = "600px";
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("w1", "wipe", ARGS);
        emit.runEnd();
      },
    }).agent;
  document.body.appendChild(el);
  el.registerTool({
    name: "wipe",
    description: "Wipe",
    parameters: { type: "object", "x-destructive": true },
    handler: () => "wiped",
  });
  return el;
}

function inside(card: HTMLElement): void {
  const box = card.getBoundingClientRect();
  const drawn = card.querySelectorAll<HTMLElement>("dt, dd, li, button");
  expect(drawn.length).toBeGreaterThan(8);
  for (const each of drawn) {
    const { left, right, width } = each.getBoundingClientRect();
    expect(width).toBeGreaterThan(0);
    expect(left).toBeGreaterThanOrEqual(box.left);
    expect(right).toBeLessThanOrEqual(box.right);
  }
  const region = card.querySelector(".confirm-args") as HTMLElement;
  expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
  expect(getComputedStyle(region).fontFamily).toBe(getComputedStyle(card).fontFamily);
}

describe("the arguments a card asks about", () => {
  it.each(["full", "compact", "inline", "minimal", "grouped"])(
    "are laid out inside a narrow confirmation when tools display as %s",
    async (mode) => {
      const el = mount(mode, "260px");
      void el.sendMessage("go");
      await expect.poll(() => el.shadowRoot?.querySelector(".confirm")).toBeTruthy();
      const card = el.shadowRoot?.querySelector(".confirm") as HTMLElement;
      inside(card);

      const toggle = card.querySelector(".tool-call-raw-toggle") as HTMLElement;
      const region = card.querySelector(".confirm-args") as HTMLElement;
      expect(toggle.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        region.getBoundingClientRect().top,
      );
      toggle.click();
      expect(JSON.parse(region.textContent ?? "")).toEqual(ARGS);
      expect(getComputedStyle(region).fontFamily).toContain("monospace");
      expect(getComputedStyle(region).whiteSpace).toBe("pre-wrap");
      expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
    },
  );

  it("are laid out inside a narrow view's question", () => {
    const el = mount("compact", "260px");
    const list = el.shadowRoot?.querySelector(".messages") as HTMLElement;
    const consent = viewConsent(
      list,
      () => DEFAULT_UI_STRINGS,
      () => "en",
    );
    void consent.ask({ method: "tools/call", name: "search", arguments: ARGS });
    inside(list.querySelector(".mcp-app-consent") as HTMLElement);
  });
});
