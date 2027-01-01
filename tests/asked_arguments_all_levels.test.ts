import { describe, expect, it } from "vitest";
import { viewConsent } from "../src/mcp_apps/view_consent.js";
import { parseArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import { requestApproval } from "../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../src/ui/interrupts/confirmation_card.js";
import { ToolCallCard } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { consentCard } from "../src/widget/consent_card.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";

type Args = Record<string, unknown>;

/** Draw a call on one kind of card that asks, and return where its arguments are. */
const CARDS: Record<string, (args: Args) => ParentNode> = {
  approval: (args) => {
    const host = document.createElement("div");
    void requestApproval(host, { toolName: "t", args }, { onEdit: () => {} });
    return host.querySelector(".approval-edit") as ParentNode;
  },
  "tool card waiting on an approval": (args) => {
    const card = new ToolCallCard("t", args, "T");
    card.showExactArguments();
    return card.element.querySelector(".tool-call-args") as ParentNode;
  },
  confirmation: (args) => {
    const host = document.createElement("div");
    void requestConfirmation(host, { toolName: "t", args });
    return host.querySelector(".confirm-args") as ParentNode;
  },
  "widget consent": (args) =>
    consentCard(
      { prompt: null, tool: "t", arguments: args, token: "" },
      DEFAULT_WIDGET_STRINGS,
      () => {},
    ).querySelector("#consent-arguments") as ParentNode,
  "embedded view consent": (args) => {
    const stage = document.createElement("div");
    void viewConsent(
      stage,
      () => DEFAULT_UI_STRINGS,
      () => "en-GB",
    ).ask({
      method: "tools/call",
      name: "t",
      arguments: args,
    });
    return stage.querySelector(".confirm-args") as ParentNode;
  },
};

const SIX: Args = {
  one: {
    a: "first",
    two: [
      { b: "second", three: { c: "third", four: { d: "fourth", five: { e: "fifth", f: ["6"] } } } },
    ],
  },
  grid: [[[[["cell 1", "cell 2"], ["cell 3"]]]]],
};

/** The words of each value the list draws, outside any it opened. */
const values = (list: ParentNode): (string | null)[] =>
  [...list.querySelectorAll('[data-kind="text"]')].map((cell) => cell.textContent);

const kinds = (list: ParentNode): Set<string | null> =>
  new Set([...list.querySelectorAll("[data-kind]")].map((cell) => cell.getAttribute("data-kind")));

/** `inside` within `levels` objects, one in another. */
function within(levels: number, inside: unknown): Args {
  let value = inside;
  for (let level = 0; level < levels; level += 1) {
    value = { next: value };
  }
  return value as Args;
}

describe.each(Object.entries(CARDS))(
  "the arguments of a call on a card that asks: %s",
  (_, draw) => {
    it("shows every level of a six-level argument, lists in lists included", () => {
      const list = draw(SIX);
      expect(values(list)).toEqual([
        ...["first", "second", "third", "fourth", "fifth", "6"],
        ...["cell 1", "cell 2", "cell 3"],
      ]);
      expect(kinds(list)).toEqual(new Set(["text", "group", "list"]));
    });

    it("writes what is past twenty levels as JSON in its place, nothing left out", () => {
      const last = draw(within(20, { amount: 0.004, to: "bob" }));
      expect([...kinds(last)]).toEqual(["group", "text"]);

      const past = draw(within(21, { amount: 0.004, to: ["bob\u202e"] }));
      const cell = past.querySelector('[data-kind="json"]');
      expect(cell?.textContent).toBe(String.raw`{"amount":0.004,"to":["bob\u202e"]}`);
      expect(cell?.getAttribute("part")).toBe("tool-card-field-value tool-card-field-value-json");
      expect(cell?.parentElement?.className).toContain("tool-call-field--nested");
    });
  },
);

describe("a card that asks, past the levels it opens", () => {
  const draw = CARDS["confirmation"] as (args: Args) => ParentNode;
  const lists = (levels: number, inside: unknown): unknown =>
    levels === 0 ? inside : [lists(levels - 1, inside)];

  it("counts lists with the objects around them", () => {
    expect([...kinds(draw(within(5, lists(16, "deep"))))]).toEqual(["group", "list", "text"]);
    const past = draw(within(5, lists(17, "deep")));
    expect(past.querySelector('li [data-kind="json"]')?.textContent).toBe('["deep"]');
  });

  it("keeps the words of an empty value there", () => {
    const list = draw(within(21, {}));
    expect(list.querySelector('[data-kind="empty"]')?.textContent).toBe("Empty object");
  });

  it("writes a field the server hid there too, which the levels it opens leave out", () => {
    let schema: unknown = { properties: { trace: { "x-hidden": true } } };
    for (let level = 0; level < 20; level += 1) {
      schema = { properties: { next: schema, trace: { "x-hidden": true } } };
    }
    const host = document.createElement("div");
    const shown = parseArgumentDisplays({ next: schema });
    const display = shown === undefined ? {} : { arguments: shown };
    const args = within(20, { trace: "left out", next: { trace: "written" } });
    void requestConfirmation(host, { toolName: "t", args }, { display });
    const text = host.querySelector(".confirm-args")?.textContent;
    expect(text).toContain('{"trace":"written"}');
    expect(text).not.toContain("left out");
  });

  it.each(["approval", "confirmation", "widget consent", "embedded view consent"])(
    "draws a value thousands of levels deep without running out of stack: %s",
    (name) => {
      const list = CARDS[name]?.(within(20_000, { end: "the last one" }));
      expect(list?.querySelector('[data-kind="json"]')?.textContent).toContain(
        '{"end":"the last one"}}',
      );
    },
  );

  it("gives the exact call of one that deep to View raw and to Edit as JSON", () => {
    const host = document.createElement("div");
    void requestConfirmation(host, { toolName: "t", args: within(20_000, 1) });
    host.querySelector<HTMLButtonElement>(".tool-call-raw-toggle")?.click();
    const text = `${'{"next":'.repeat(20_000)}1${"}".repeat(20_000)}`;
    expect(host.querySelector(".confirm-args")?.textContent).toBe(text);

    void requestApproval(host, { toolName: "t", args: within(20_000, 1) }, { onEdit: () => {} });
    expect(host.querySelector<HTMLTextAreaElement>(".approval-args")?.value).toBe(text);
  });
});

describe("an ordinary tool card", () => {
  it("still opens three levels of fields and three lists, with counts below them", () => {
    const card = new ToolCallCard("t", SIX, "T");
    const list = card.element.querySelector(".tool-call-args") as ParentNode;
    expect(values(list)).toEqual(["first", "second"]);
    expect([...list.querySelectorAll('[data-kind="count"]')].map((c) => c.textContent)).toEqual([
      "Fields (2)",
      "Items (2)",
    ]);
  });
});
