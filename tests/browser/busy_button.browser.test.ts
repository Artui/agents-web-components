import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { BusyButton } from "../../src/ui/busy/busy_button.js";

/**
 * A busy button in the chat's own sheet, in Chromium: its width, where its spinner and its label
 * stand, and what a real press or key does to it.
 */
const LONG = "Save this one for everyone who can open the page, and keep it up to date";

let root: ShadowRoot;

beforeEach(() => {
  defineChat();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  document.body.append(el);
  root = el.shadowRoot as ShadowRoot;
});

afterEach(() => {
  document.body.replaceChildren();
});

function drawn(label: string, dir: "ltr" | "rtl" = "ltr") {
  const presses: number[] = [];
  const form = document.createElement("form");
  form.dir = dir;
  form.style.width = "240px";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    presses.push(presses.length);
  });
  const field = document.createElement("input");
  const button = document.createElement("button");
  button.className = "skill-editor-btn";
  button.textContent = label;
  button.style.cssText = "max-width: 100%; white-space: normal";
  form.append(field, button);
  root.append(form);
  return { presses, field, button, busy: new BusyButton(button) };
}

const size = (button: HTMLElement) => [button.offsetWidth, button.offsetHeight];

/** The boxes of the label's lines. */
function lines(button: HTMLElement): DOMRect[] {
  const range = document.createRange();
  range.selectNode(button.lastChild as Text);
  return [...range.getClientRects()];
}

describe("a busy button", () => {
  it.each([
    ["short", "Save", "ltr", 1],
    ["short, right to left", "Save", "rtl", 1],
    ["wrapped", LONG, "ltr", 3],
    ["wrapped, right to left", LONG, "rtl", 3],
  ] as const)("keeps its size, with the spinner before a %s label", (_, label, dir, least) => {
    const { button, busy } = drawn(label, dir);
    const rest = size(button);
    const count = lines(button).length;
    expect(count).toBeGreaterThanOrEqual(least);
    busy.busy = true;
    expect(size(button)).toEqual(rest);
    expect(lines(button)).toHaveLength(count);

    const ring = (button.querySelector('[part="spinner"]') as HTMLElement).getBoundingClientRect();
    const box = button.getBoundingClientRect();
    const middle = (rect: DOMRect) => rect.top + rect.height / 2;
    expect(Math.abs(middle(ring) - middle(box))).toBeLessThan(1);
    const start = dir === "ltr" ? ring.left - box.left : box.right - ring.right;
    expect(start).toBeGreaterThanOrEqual(1);
    for (const line of lines(button)) {
      const gap = dir === "ltr" ? line.left - ring.right : ring.left - line.right;
      expect(gap).toBeGreaterThanOrEqual(1);
      expect(line.left).toBeGreaterThanOrEqual(box.left);
      expect(line.right).toBeLessThanOrEqual(box.right);
    }
    busy.busy = false;
    expect(size(button)).toEqual(rest);
  });

  it("keeps the focus, and a press, Enter or Space on it, or Enter in the form, does nothing", async () => {
    const { presses, field, button, busy } = drawn("Save");
    await userEvent.click(button);
    expect(presses).toHaveLength(1);
    busy.busy = true;
    expect(root.activeElement).toBe(button);
    // By force, as the driver waits for a button that is not aria-disabled.
    await userEvent.dblClick(button, { force: true });
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(root.activeElement).toBe(button);
    field.focus();
    await userEvent.keyboard("{Enter}");
    expect(presses).toHaveLength(1);
    busy.busy = false;
    await userEvent.keyboard("{Enter}");
    expect(presses).toHaveLength(2);
  });

  it("keeps a place of its own that its owner gives it", () => {
    const { button, busy } = drawn("Save");
    const sheet = document.createElement("style");
    sheet.textContent = ".corner { position: absolute; }";
    root.append(sheet);
    button.classList.add("corner");
    busy.busy = true;
    expect(getComputedStyle(button).position).toBe("absolute");
  });
});
