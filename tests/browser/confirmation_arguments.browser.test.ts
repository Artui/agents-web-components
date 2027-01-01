import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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

function mount(mode: string, width: string, args: Record<string, unknown> = ARGS): AgUiChat {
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
        emit.toolCall("w1", "wipe", args);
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

/** A server tool's card with a field the host drew, focused, once an approval is asked on it. */
async function approveOver(asked: (field: HTMLInputElement) => Node | null) {
  const field = document.createElement("input");
  let ask = (): void => {};
  const asks = new Promise<void>((resolve) => {
    ask = resolve;
  });
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-tool-display", "full");
  el.agentFactory = () =>
    makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        emit.toolCall("c1", "pay", ARGS);
        await asks;
        emit.interrupt([{ id: "i1", reason: "tool_call", toolCallId: "c1" } as never]);
      },
    }).agent;
  document.body.append(el);
  el.formatToolPayload = (payload) =>
    payload.kind === "arguments" && payload.asked ? asked(field) : field;
  void el.sendMessage("go");
  const root = el.shadowRoot as ShadowRoot;
  await vi.waitFor(() => expect(root.contains(field)).toBe(true));
  root.querySelector<HTMLElement>('.tool-call [aria-expanded="false"]')?.click();
  field.focus();
  expect(root.activeElement).toBe(field);
  ask();
  await vi.waitFor(() => expect(root.querySelector(".approval-btn--approve")).not.toBeNull());
  await new Promise((resolve) => setTimeout(resolve, 50));
  return { root, field };
}

describe("focus in what a host drew, when an approval asks about it", () => {
  it("stays where the host draws the same node again", async () => {
    const { root, field } = await approveOver((same) => same);
    expect(root.activeElement).toBe(field);
  });

  it.each([
    ["another node", () => document.createElement("input")],
    ["the built-in list", () => null],
  ])("goes to View raw, not to the approval, where %s replaces it", async (_, asked) => {
    const { root } = await approveOver(asked);
    expect(root.activeElement?.className).toBe("tool-call-raw-toggle");
  });
});

describe("the arguments a card asks about", () => {
  it("are styled by a page through the parts of their state, one state at a time", async () => {
    const sheet = document.createElement("style");
    sheet.textContent = `
      ${ELEMENT_TAG}::part(confirm-args-formatted) { border-top-color: rgb(1, 2, 3); }
      ${ELEMENT_TAG}::part(confirm-args-raw) { border-top-color: rgb(4, 5, 6); }
      ${ELEMENT_TAG}::part(confirm-raw-toggle) { color: rgb(7, 8, 9); }
      ${ELEMENT_TAG}::part(tool-card-field-value-json) { color: rgb(10, 11, 12); }`;
    document.body.append(sheet);
    const deep = Array.from({ length: 21 }).reduce((inside) => ({ next: inside }), { c: 1 });
    const el = mount("full", "480px", { deep, n: 1 });
    const root = el.shadowRoot as ShadowRoot;
    (root.querySelector(".input") as HTMLTextAreaElement).value = "go";
    root.querySelector<HTMLButtonElement>(".send")?.click();
    const card = await vi.waitFor(() => {
      const found = root.querySelector<HTMLElement>(".confirm");
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    const style = (selector: string) =>
      getComputedStyle(card.querySelector(selector) as HTMLElement);
    expect(style('[data-kind="json"]').color).toBe("rgb(10, 11, 12)");
    expect(style('.confirm-args > dl > div > [data-kind="text"]').color).not.toBe(
      "rgb(10, 11, 12)",
    );
    expect(style(".confirm-args").borderTopColor).toBe("rgb(1, 2, 3)");
    expect(style(".tool-call-raw-toggle").color).toBe("rgb(7, 8, 9)");
    card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    expect(style(".confirm-args").borderTopColor).toBe("rgb(4, 5, 6)");
  });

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
