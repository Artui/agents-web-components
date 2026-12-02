/**
 * The approval form in a real layout, at the narrow end.
 *
 * Under approveWithEdits a gated call whose tool has an argument projection
 * reads as a list with two buttons, and Edit opens a field per argument. Each
 * control is a new box in the card, so each is measured against the card at a
 * 240px panel rather than checked for display: a select is as wide as its
 * longest choice and a date input has a wide intrinsic minimum. The labels and
 * choices come from the server, so markup in them is shown as written.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

const MARKUP_TITLE = '<img src="x" data-pwned="label">Room';
const MARKUP_CHOICE = '<b data-pwned="choice">Oak</b> room';
const LONG_CHOICE = "The long boardroom on the fourth floor, past the kitchen";

const CATALOG = [
  {
    name: "book_room",
    summary: "Book a room",
    arguments: {
      room: {
        title: MARKUP_TITLE,
        oneOf: [
          { const: "oak", title: MARKUP_CHOICE },
          { const: "board", title: LONG_CHOICE },
        ],
      },
      day: { title: "Day", format: "date" },
      request_id: { "x-hidden": true },
    },
  },
];

const ARGS = {
  room: "oak",
  day: "2026-08-14",
  attendees: 4,
  projector: true,
  note: "Bring the quarterly numbers and the slides from last week",
  request_id: "req-81",
};

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

async function mount(): Promise<ShadowRoot> {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: () => Promise.resolve(CATALOG) }));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("data-tools-url", "/agent/tools/");
  el.style.setProperty("--ag-ui-width", "240px");
  el.approveWithEdits = true;
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("call-1", "book_room", ARGS);
        emit.interrupt([{ id: "int-1", reason: "tool_call", toolCallId: "call-1" } as never]);
      },
    }).agent;
  document.body.append(el);
  await settle();
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "book it";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await settle();
  return root;
}

function one(root: ShadowRoot, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

function inside(inner: DOMRect, outer: DOMRect): boolean {
  return inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
}

describe("the approval form at a 240px panel", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    defineChat();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads as a list with both edit buttons inside the card, the fields and JSON not laid out", async () => {
    const root = await mount();
    const card = one(root, ".approval").getBoundingClientRect();

    for (const button of root.querySelectorAll<HTMLElement>(".approval-mode, .approval-btn")) {
      expect(inside(button.getBoundingClientRect(), card), button.className).toBe(true);
    }
    expect(getComputedStyle(one(root, ".approval-fields")).display).toBe("none");
    expect(getComputedStyle(one(root, ".approval .approval-args")).display).toBe("none");
  });

  it("keeps every field inside the card once Edit opens it, and hides the list and buttons", async () => {
    const root = await mount();
    one(root, ".approval-mode--fields").click();
    await settle();
    const card = one(root, ".approval").getBoundingClientRect();

    const controls = [...root.querySelectorAll<HTMLElement>(".approval-field-input")];
    expect(controls.map((control) => control.tagName)).toEqual([
      "SELECT",
      "INPUT",
      "INPUT",
      "INPUT",
      "INPUT",
    ]);
    for (const control of controls) {
      const box = control.getBoundingClientRect();
      expect(inside(box, card), control.outerHTML).toBe(true);
      expect(box.width).toBeGreaterThan(0);
    }
    for (const label of root.querySelectorAll<HTMLElement>(".approval-field-label")) {
      expect(inside(label.getBoundingClientRect(), card), label.textContent ?? "").toBe(true);
    }
    expect(getComputedStyle(one(root, ".approval .tool-call-fields")).display).toBe("none");
    expect(getComputedStyle(one(root, ".approval-modes")).display).toBe("none");
  });

  it("marks a refused field with the danger border", async () => {
    const root = await mount();
    one(root, ".approval-mode--fields").click();
    const hours = one(root, '.approval-field[data-key="attendees"] input') as HTMLInputElement;
    hours.value = "";
    one(root, ".approval-btn--approve").click();
    await settle();

    expect(getComputedStyle(hours).borderTopColor).toBe(
      getComputedStyle(one(root, ".approval-error")).color,
    );
  });

  it("shows markup in a label and a choice as written, never parsed", async () => {
    const root = await mount();
    one(root, ".approval-mode--fields").click();

    const form = one(root, ".approval-fields");
    expect(form.querySelector("[data-pwned]")).toBeNull();
    expect(one(root, '.approval-field[data-key="room"] .approval-field-label').textContent).toBe(
      MARKUP_TITLE,
    );
    const select = one(root, '.approval-field[data-key="room"] select') as HTMLSelectElement;
    expect(select.options[0]?.textContent).toBe(MARKUP_CHOICE);
    expect(root.querySelector(".approval [data-pwned]")).toBeNull();
  });
});
