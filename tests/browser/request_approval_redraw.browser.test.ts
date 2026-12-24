/** Focus and the caret across the redraw of an approval card that is still asking. */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseArgumentDisplays } from "../../src/tools/parse_argument_displays.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import type { PayloadDisplay } from "../../src/ui/progress/readable_payload.js";

const ARGS = { customer_ref: "C-9000", count: 3, note: "hi" };

beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  document.body.innerHTML = "";
});

function displays(properties: Record<string, unknown>): PayloadDisplay {
  const parsed = parseArgumentDisplays(properties);
  return parsed === undefined ? {} : { arguments: parsed };
}

function draw(properties: Record<string, unknown> = {}, args: Record<string, unknown> = ARGS) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  let redraw: (display: PayloadDisplay) => void = () => {};
  let edited: unknown;
  const decision = requestApproval(
    root,
    { args },
    {
      onEdit: (args) => {
        edited = args;
      },
      display: displays(properties),
      onDrawn: (handed) => {
        redraw = handed;
      },
    },
  );
  const find = <T extends HTMLElement = HTMLInputElement>(selector: string): T =>
    root.querySelector(selector) as T;
  const control = (key: string) => find(`.approval-field[data-key="${key}"] input`);
  return {
    root,
    find,
    control,
    decision,
    edited: () => edited,
    redraw: (next: Record<string, unknown>) => redraw(displays(next)),
  };
}

const PLAIN = { customer_ref: { title: "Ref" } };

describe("an open field form, redrawn", () => {
  it("keeps focus, the caret and what was typed in a field the person changed", () => {
    const card = draw(PLAIN);
    card.find(".approval-mode--fields").click();
    const before = card.control("customer_ref");
    before.value = "C-9001-x";
    before.focus();
    before.setSelectionRange(2, 4, "backward");

    card.redraw({ customer_ref: { title: "Customer" } });

    const after = card.control("customer_ref");
    expect(after.value).toBe("C-9001-x");
    expect(card.root.activeElement).toBe(after);
    expect([after.selectionStart, after.selectionEnd, after.selectionDirection]).toEqual([
      2,
      4,
      "backward",
    ]);
  });

  it("puts focus and the caret back in a field nobody changed", () => {
    const card = draw(PLAIN);
    card.find(".approval-mode--fields").click();
    card.control("note").focus();
    card.control("note").setSelectionRange(1, 1);

    card.redraw({ customer_ref: { title: "Customer" } });

    expect(card.root.activeElement).toBe(card.control("note"));
    expect(card.control("note").selectionStart).toBe(1);
  });

  it("puts focus back in a number field, which has no caret", () => {
    const card = draw(PLAIN);
    card.find(".approval-mode--fields").click();
    card.control("count").focus();

    card.redraw({ customer_ref: { title: "Customer" } });

    expect(card.root.activeElement).toBe(card.control("count"));
  });

  it("gives the card the focus of a field now hidden, so no key answers it", async () => {
    const card = draw(PLAIN);
    card.find(".approval-mode--fields").click();
    card.control("note").value = "typed";
    card.control("note").focus();

    card.redraw({ note: { "x-hidden": true } });

    expect(card.root.activeElement).toBe(card.find(".approval"));
    card.find(".approval-btn--approve").click();
    expect(await card.decision).toBe(true);
    expect(card.edited()).toBeUndefined();
  });

  it("puts focus on a field that became a date field, which takes no caret", () => {
    const card = draw(PLAIN, { ...ARGS, due: "2026-03-04" });
    card.find(".approval-mode--fields").click();
    card.control("due").focus();

    expect(() => card.redraw({ due: { format: "date" } })).not.toThrow();

    expect(card.control("due").type).toBe("date");
    expect(card.root.activeElement).toBe(card.control("due"));
  });

  it("leaves focus on a button outside the fields", () => {
    const card = draw(PLAIN);
    card.find(".approval-mode--fields").click();
    card.find(".approval-btn--deny").focus();

    card.redraw({ customer_ref: { title: "Customer" } });

    expect(card.root.activeElement).toBe(card.find(".approval-btn--deny"));
  });
});

describe("a card with no mode opened, redrawn", () => {
  it("keeps focus on Edit as JSON when Edit arrives beside it", () => {
    const card = draw();
    card.find(".approval-mode--json").focus();

    card.redraw(PLAIN);

    expect(card.root.activeElement).toBe(card.find(".approval-mode--json"));
    expect(card.find(".approval-mode--fields").offsetWidth).toBeGreaterThan(0);
  });

  it("keeps focus on Edit, and gives the card its focus once no field can be offered", () => {
    const card = draw(PLAIN, { ...ARGS, owner: null });
    card.find(".approval-mode--fields").focus();
    card.redraw({ customer_ref: { title: "Customer" } });
    expect(card.root.activeElement).toBe(card.find(".approval-mode--fields"));

    // A null shown as an object has no field, so there is no form to offer.
    card.redraw({ owner: { properties: { name: { title: "Name" } } } });

    expect(card.root.querySelector(".approval-mode--fields")).toBeNull();
    expect(card.root.activeElement).toBe(card.find(".approval"));
  });

  it("leaves focus outside the card alone once no argument is left to list", () => {
    const outside = document.body.appendChild(document.createElement("input"));
    const card = draw({}, { note: "hi" });
    outside.focus();

    card.redraw({ note: { "x-hidden": true } });

    expect(document.activeElement).toBe(outside);
  });

  it("does nothing once answered", () => {
    const card = draw();
    card.find(".approval-btn--deny").click();
    const record = card.find(".approval").innerHTML;

    card.redraw(PLAIN);

    expect(card.find(".approval").innerHTML).toBe(record);
  });
});
