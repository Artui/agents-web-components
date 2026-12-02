import type { Interrupt } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type Emit, type FakeRunParams, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * The readable list a card draws for a record, under every card mode and every
 * inner group mode. In the browser because the modes are CSS: happy-dom lays out
 * no boxes, so a region a mode hides and one it shows both measure zero there.
 * Every mount names both display attributes, so the default either one reads as
 * cannot change what a case asserts.
 */

const MODES = ["full", "compact", "inline", "minimal"] as const;
type Mode = (typeof MODES)[number];

/** Which regions a settled card shows once its Details toggle (if any) is pressed. */
const OPENED: Record<Mode, { args: boolean; result: boolean }> = {
  full: { args: true, result: true },
  compact: { args: true, result: true },
  inline: { args: false, result: true },
  minimal: { args: false, result: false },
};

const ARGS = { invoice_id: "INV-7", paid: true, lines: [1, 2] };
const RESULT = '{"total":3,"status":"open"}';

function mount(
  script: (emit: Emit, params: FakeRunParams) => void | Promise<void>,
  attributes: Readonly<Record<string, string>>,
  width = "470px",
): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  el.style.width = width;
  el.style.height = "640px";
  el.agentFactory = () => makeFakeAgent({ script }).agent;
  document.body.appendChild(el);
  return el;
}

function shadow(el: AgUiChat): ShadowRoot {
  if (el.shadowRoot === null) {
    throw new Error("expected a shadow root");
  }
  return el.shadowRoot;
}

function part(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector(selector);
  if (!(found instanceof HTMLElement)) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

function card(el: AgUiChat, id: string): HTMLElement {
  const cards = [...shadow(el).querySelectorAll<HTMLElement>(".tool-call")];
  const index = Number(id.slice(1)) - 1;
  const found = cards[index];
  if (found === undefined) {
    throw new Error(`expected card ${id}`);
  }
  return found;
}

async function send(el: AgUiChat, text: string): Promise<void> {
  void el.sendMessage(text);
  await new Promise((resolve) => setTimeout(resolve, 30));
}

function shown(node: Element): boolean {
  return node.getBoundingClientRect().height > 0;
}

/** A call with a record for arguments and result, then one with neither. */
function settled(emit: Emit): void {
  emit.runStart();
  emit.toolCall("c1", "create_invoice", ARGS);
  emit.toolCall("c2", "ping", {});
  emit.toolResult("c1", RESULT);
  emit.toolResult("c2", "");
  emit.text("Done.");
  emit.textEnd("Done.");
  emit.runEnd();
}

/** Flat cards under a card mode, or an opened group under an inner mode. */
type Layout = "flat" | "group";

function attributesFor(layout: Layout, mode: Mode): Record<string, string> {
  return layout === "flat"
    ? { "data-tool-display": mode, "data-tool-group-display": "full" }
    : { "data-tool-display": "grouped", "data-tool-group-display": mode };
}

async function open(layout: Layout, el: AgUiChat): Promise<void> {
  if (layout === "group") {
    part(shadow(el), ".tool-group-head").click();
    expect(card(el, "c1").closest(".tool-group-list")).not.toBeNull();
  }
}

function pressDetails(target: HTMLElement): void {
  const toggle = part(target, ".tool-call-toggle");
  if (shown(toggle)) {
    toggle.click();
  }
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

for (const layout of ["flat", "group"] as const) {
  describe(`${layout === "flat" ? "a flat card under" : "an opened group under inner"} mode`, () => {
    for (const mode of MODES) {
      it(`${mode}: draws records as a readable list wherever a region shows`, async () => {
        const el = mount(settled, attributesFor(layout, mode));
        await send(el, "invoice");
        await open(layout, el);
        const first = card(el, "c1");
        pressDetails(first);

        const args = part(first, ".tool-call-section--args");
        const result = part(first, ".tool-call-section--result");
        expect({ args: shown(args), result: shown(result) }).toEqual(OPENED[mode]);
        for (const region of [args, result]) {
          if (!shown(region)) {
            continue;
          }
          expect(shown(part(region, ".tool-call-fields"))).toBe(true);
          expect(region.textContent).not.toContain("{");
          expect(shown(part(region, ".tool-call-raw-toggle"))).toBe(true);
        }
        const labels = [...first.querySelectorAll(".tool-call-section--args dt")].map(
          (cell) => cell.textContent,
        );
        expect(labels).toEqual(["Invoice id", "Paid", "Lines"]);
      });

      it(`${mode}: keeps data-has-args and offers no toggle over an empty call`, async () => {
        const el = mount(settled, attributesFor(layout, mode));
        await send(el, "invoice");
        await open(layout, el);
        const first = card(el, "c1");
        const empty = card(el, "c2");

        expect(first.hasAttribute("data-has-args")).toBe(true);
        expect(empty.hasAttribute("data-has-args")).toBe(false);
        expect(empty.hasAttribute("data-has-result")).toBe(false);
        expect(shown(part(empty, ".tool-call-toggle"))).toBe(false);
        expect(shown(part(empty, ".tool-call-section--args"))).toBe(false);
        expect(empty.querySelector(".tool-call-raw-toggle")).toBeNull();
      });
    }
  });
}

describe("a deferred call awaiting approval", () => {
  function approvalFor(toolCallId: string): Interrupt {
    return {
      id: `int-${toolCallId}`,
      reason: "tool_call",
      toolCallId,
      message: "Create this invoice?",
    } as never;
  }

  function gated(emit: Emit, params: FakeRunParams): void {
    emit.runStart();
    if (params.resume === undefined) {
      emit.toolCall("e1", "create_invoice", ARGS);
      emit.toolCall("e2", "create_invoice", { invoice_id: "INV-8" });
      emit.toolResult("e2", "ok");
      emit.interrupt([approvalFor("e1")]);
      return;
    }
    emit.runEnd();
  }

  for (const layout of ["flat", "group"] as const) {
    for (const mode of MODES) {
      it(`shows the readable list in a ${layout} card under ${mode}`, async () => {
        const el = mount(gated, attributesFor(layout, mode));
        await send(el, "invoice");
        const first = card(el, "c1");
        expect(first.getAttribute("data-status")).toBe("deferred");
        if (layout === "group") {
          expect(first.closest(".tool-group-list")).not.toBeNull();
        }
        const args = part(first, ".tool-call-section--args");
        expect(shown(part(args, ".tool-call-fields"))).toBe(true);
        expect(args.textContent).not.toContain("{");
        expect(shown(part(first, ".approval-btn--approve"))).toBe(true);
        expect(shown(part(first, ".tool-call-section--result"))).toBe(false);
      });
    }
  }
});

describe("the View raw control", () => {
  it("swaps the list for today's JSON, with preformatted whitespace, and back", async () => {
    const el = mount(settled, attributesFor("flat", "full"));
    await send(el, "invoice");
    const args = part(card(el, "c1"), ".tool-call-args");
    const toggle = part(card(el, "c1"), ".tool-call-section--args .tool-call-raw-toggle");
    expect(getComputedStyle(args).whiteSpace).toBe("normal");

    toggle.click();
    expect(args.textContent).toBe(JSON.stringify(ARGS, null, 2));
    expect(getComputedStyle(args).whiteSpace).toBe("pre-wrap");
    expect(toggle.textContent).toBe("Hide raw");

    toggle.click();
    expect(shown(part(args, ".tool-call-fields"))).toBe(true);
  });

  it("sits inside its card beside the label at a narrow width", async () => {
    const el = mount(settled, attributesFor("flat", "full"), "240px");
    await send(el, "invoice");
    const first = card(el, "c1");
    const box = first.getBoundingClientRect();
    for (const toggle of first.querySelectorAll(".tool-call-raw-toggle")) {
      const rect = toggle.getBoundingClientRect();
      if (rect.height === 0) {
        continue;
      }
      expect(rect.left).toBeGreaterThanOrEqual(box.left);
      expect(rect.right).toBeLessThanOrEqual(box.right);
    }
    const head = part(first, ".tool-call-section--args .tool-call-section-head");
    const label = part(head, ".tool-call-section-label").getBoundingClientRect();
    const toggle = part(head, ".tool-call-raw-toggle").getBoundingClientRect();
    expect(toggle.top).toBeLessThan(label.bottom);
  });

  it("never parses a key or value as markup", async () => {
    const el = mount(
      (emit) => {
        emit.runStart();
        emit.toolCall("c1", "q", { "<b>k</b>": "<img src=x onerror=alert(1)>" });
        emit.toolResult("c1", '{"<i>x</i>":"<script>alert(1)</script>"}');
        emit.runEnd();
      },
      attributesFor("flat", "full"),
    );
    await send(el, "go");
    const first = card(el, "c1");
    expect(
      first.querySelector(".tool-call-body img, .tool-call-body b, .tool-call-body i"),
    ).toBeNull();
    expect(first.querySelector(".tool-call-body script")).toBeNull();
    expect(part(first, ".tool-call-args dd").textContent).toBe("<img src=x onerror=alert(1)>");
  });

  it("never parses a catalog argument title or a choice title as markup", async () => {
    const probe = (name: string): string => `<img src=x onerror="window.${name} = true"><b>x</b>`;
    const win = window as unknown as Record<string, boolean | undefined>;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: () =>
          Promise.resolve([
            {
              name: "q",
              summary: "Q",
              arguments: {
                k: { title: probe("titleFired") },
                s: { oneOf: [{ const: "open", title: probe("choiceFired") }] },
              },
            },
          ]),
      }),
    );
    const el = mount(
      (emit) => {
        emit.runStart();
        emit.toolCall("c1", "q", { k: "v", s: "open" });
        emit.runEnd();
      },
      { ...attributesFor("flat", "full"), "data-tools-url": "/tools/" },
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    await send(el, "go");
    const body = part(card(el, "c1"), ".tool-call-args");
    expect(body.querySelector("img, b")).toBeNull();
    expect(part(body, '[data-key="k"] dt').textContent).toBe(probe("titleFired"));
    expect(part(body, '[data-key="s"] dd').textContent).toBe(probe("choiceFired"));
    expect(win["titleFired"]).toBeUndefined();
    expect(win["choiceFired"]).toBeUndefined();
  });

  it("draws labels and values in two columns, a long key wrapping inside its own", async () => {
    const el = mount(
      (emit) => {
        emit.runStart();
        emit.toolCall("c1", "q", {
          a_very_long_argument_name_that_should_wrap_somewhere: "short",
          b: "a value",
        });
        emit.runEnd();
      },
      attributesFor("flat", "full"),
      "300px",
    );
    await send(el, "go");
    const list = part(card(el, "c1"), ".tool-call-fields");
    const [longLabel, firstValue, , secondValue] = [...list.querySelectorAll("dt, dd")].map(
      (cell) => cell.getBoundingClientRect(),
    ) as [DOMRect, DOMRect, DOMRect, DOMRect];
    expect(firstValue.left).toBeGreaterThan(longLabel.left);
    expect(longLabel.right).toBeLessThanOrEqual(firstValue.left);
    expect(longLabel.height).toBeGreaterThan(secondValue.height * 1.5);
    expect(firstValue.width).toBeGreaterThanOrEqual(40);
  });

  it("keeps a short label on one line and grows the card to fit it", async () => {
    const el = mount(
      (emit) => {
        emit.runStart();
        emit.toolCall("c1", "lookup_invoice", {
          invoice_id: "INV-7",
          "Include lines": true,
          "Due date": "2026-12-31",
        });
        emit.runEnd();
      },
      attributesFor("flat", "full"),
      "950px",
    );
    await send(el, "look up an invoice");
    const first = card(el, "c1");
    const list = part(first, ".tool-call-fields");
    const fitted = list.getBoundingClientRect().width;
    for (const label of list.querySelectorAll("dt")) {
      const range = document.createRange();
      range.selectNodeContents(label);
      expect(range.getClientRects().length, label.textContent ?? "").toBe(1);
    }
    const labels = [...list.querySelectorAll("dt")].map((cell) => cell.getBoundingClientRect());
    const values = [...list.querySelectorAll("dd")].map((cell) => cell.getBoundingClientRect());
    for (const [index, value] of values.entries()) {
      expect(value.height).toBe(labels[index]?.height);
    }
    expect(fitted).toBeGreaterThan(first.getBoundingClientRect().width * 0.8);
    expect(first.getBoundingClientRect().width).toBeLessThan(560);
  });

  it("caps a very long key so the value keeps the room, and never overflows narrow", async () => {
    const el = mount(
      (emit) => {
        emit.runStart();
        emit.toolCall("c1", "q", {
          a_very_long_argument_name_that_should_wrap_somewhere_else: "a value that is longer",
          "Due date": "soon",
        });
        emit.runEnd();
      },
      attributesFor("flat", "full"),
      "240px",
    );
    await send(el, "go");
    const first = card(el, "c1");
    const box = first.getBoundingClientRect();
    const list = part(first, ".tool-call-fields");
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
    for (const cell of list.querySelectorAll("dt, dd")) {
      const rect = cell.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(box.left);
      expect(rect.right).toBeLessThanOrEqual(box.right);
    }
    const [label, value] = [...list.querySelectorAll("dt, dd")].map((cell) =>
      cell.getBoundingClientRect(),
    ) as [DOMRect, DOMRect];
    expect(value.width).toBeGreaterThanOrEqual(label.width / 2);
  });
});
