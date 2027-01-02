import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import {
  type ArgumentDisplays,
  parseArgumentDisplays,
} from "../src/tools/parse_argument_displays.js";
import { type ApprovalOptions, requestApproval } from "../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../src/ui/interrupts/confirmation_card.js";
import type { RedrawableCard } from "../src/ui/interrupts/redrawable_card.js";
import type { PayloadDisplay } from "../src/ui/progress/readable_payload.js";
import { ToolCallCard, type ToolPayloadFormatter } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { consentCard } from "../src/widget/consent_card.js";
import { DEFAULT_WIDGET_STRINGS } from "../src/widget/widget_strings.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

/** What a card that asks says of the arguments it leaves out. */

type Args = Record<string, unknown>;
type Extra = Partial<ApprovalOptions & RedrawableCard> & {
  readonly formatPayload?: ToolPayloadFormatter;
};

const HIDDEN = { "x-hidden": true };

/** The `display` of a schema's `properties`; empty where they say nothing. */
function shown(properties: unknown): PayloadDisplay {
  const displays = parseArgumentDisplays(properties);
  return displays === undefined ? {} : { arguments: displays };
}

/** An approval card that offers editing, in a document so that it can hold focus. */
function approval(args: Args, properties: unknown, extra: Extra = {}): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  const options = { onEdit: () => {}, display: shown(properties), ...extra };
  void requestApproval(host, { toolName: "t", args }, options);
  return host.firstElementChild as HTMLElement;
}

/** Each kind of card that asks, over one call and the schema of its arguments. */
const CARDS: Record<string, (args: Args, properties: unknown) => HTMLElement> = {
  approval,
  confirmation: (args, properties) => {
    const host = document.createElement("div");
    void requestConfirmation(host, { toolName: "t", args }, { display: shown(properties) });
    return host.firstElementChild as HTMLElement;
  },
  "tool card waiting on an approval": (args, properties) => {
    const card = new ToolCallCard("t", args, "T", DEFAULT_UI_STRINGS, {
      display: shown(properties),
    });
    card.showExactArguments();
    return card.element;
  },
};

const line = (card: ParentNode): Element | null => card.querySelector(".arguments-not-shown");
const said = (card: ParentNode): string | undefined => line(card)?.textContent;
const rawToggle = (card: ParentNode): HTMLButtonElement =>
  card.querySelector(".tool-call-raw-toggle") as HTMLButtonElement;
const button = (card: ParentNode, name: string): HTMLButtonElement =>
  card.querySelector(`[part~="${name}"]`) as HTMLButtonElement;
/** The words that describe a control, as a screen reader says them after its name. */
const describedBy = (card: ParentNode, control: Element): string | undefined => {
  const id = control.getAttribute("aria-describedby");
  return id === null ? undefined : (card.querySelector(`#${id}`)?.textContent ?? "nothing there");
};

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe.each(Object.entries(CARDS))("a card that leaves arguments out: %s", (_, draw) => {
  it("says so in words for one and for several, with View raw right after the line", () => {
    const one = draw({ to: "Ana", trace: 1 }, { trace: HIDDEN });
    expect(said(one)).toBe("1 argument is not shown");
    expect(line(one)?.nextElementSibling).toBe(rawToggle(one));
    expect(line(one)?.getAttribute("part")).toBe("arguments-not-shown");

    const two = draw({ to: "Ana", trace: null, token: "" }, { trace: HIDDEN, token: HIDDEN });
    expect(said(two)).toBe("2 arguments are not shown");
  });

  it("counts a hidden field in each element that has one, at every level", () => {
    const properties = {
      id: HIDDEN,
      lines: { items: { properties: { cost: HIDDEN, to: { properties: { geo: HIDDEN } } } } },
    };
    const lines = [{ cost: 1, to: { geo: "a", city: "Lyon" } }, { cost: 2 }, { sku: "A" }];
    expect(said(draw({ id: 7, lines }, properties))).toBe("4 arguments are not shown");
  });

  it("counts a hidden object once, and each element of a list whose items are hidden", () => {
    const properties = { secret: HIDDEN, codes: { items: HIDDEN } };
    const args = { to: "Ana", secret: { a: 1, b: { c: 2 } }, codes: [1, [2], { d: 3 }] };
    expect(said(draw(args, properties))).toBe("4 arguments are not shown");
  });

  it("counts the fields of an object that is drawn as how many it has", () => {
    const sealed = { box: { properties: { a: HIDDEN, b: HIDDEN } } };
    expect(said(draw({ box: { a: 1, b: 2 } }, sealed))).toBe("2 arguments are not shown");
  });

  it("is the card it was where nothing of this call is left out", () => {
    const plain = draw({ to: "Ana", codes: [] }, { to: { title: "To" } });
    const absent = draw(
      { to: "Ana", codes: [] },
      { to: { title: "To" }, trace: HIDDEN, codes: { items: HIDDEN } },
    );
    expect(absent.outerHTML).toBe(plain.outerHTML);
    expect(absent.outerHTML).not.toContain("not-shown");
    expect(absent.outerHTML).not.toContain("aria-describedby");
  });

  it("does not count what is past the levels it opens, where hidden fields are written too", () => {
    let properties: Args = { trace: HIDDEN };
    let args: Args = { trace: "written" };
    for (let level = 0; level < 21; level += 1) {
      properties = { next: { properties }, trace: HIDDEN };
      args = { next: args, trace: "left out" };
    }
    const card = draw(args, properties);
    expect(card.querySelector('[data-kind="json"]')?.textContent).toBe('{"trace":"written"}');
    expect(said(card)).toBe("21 arguments are not shown");
  });

  it("empties the line while the raw text shows, and brings it back", () => {
    const card = draw({ to: "Ana", trace: "x9" }, { trace: HIDDEN });
    const toggle = rawToggle(card);
    toggle.click();
    expect(said(card)).toBe("");
    expect(card.querySelector('[part~="tool-card-args"], .confirm-args')?.textContent).toContain(
      '"trace": "x9"',
    );
    expect(toggle.textContent).toBe("Hide raw");
    toggle.click();
    expect(said(card)).toBe("1 argument is not shown");
    expect(card.textContent).not.toContain("x9");
  });
});

describe("a call whose every argument is hidden", () => {
  it.each(["approval", "confirmation"])("needs no line on the %s, which shows it whole", (name) => {
    const card = CARDS[name]?.({ trace: "x9" }, { trace: HIDDEN }) as HTMLElement;
    expect(line(card)).toBeNull();
    const field = card.querySelector<HTMLTextAreaElement>(".approval-args");
    expect(field?.value ?? card.querySelector(".confirm-args")?.textContent).toContain("x9");
  });

  it("has one on the tool card, whose list is empty", () => {
    const card = CARDS["tool card waiting on an approval"]?.({ trace: 1 }, { trace: HIDDEN });
    expect(said(card as HTMLElement)).toBe("1 argument is not shown");
  });
});

describe("the question before a widget's action", () => {
  const consent = (args: Args, properties: unknown): HTMLElement =>
    consentCard(
      { token: "k", tool: "t", arguments: args, prompt: null },
      DEFAULT_WIDGET_STRINGS,
      () => {},
      { display: shown(properties) },
    );

  it("says how many its list leaves out, above the list and with View raw beside it", () => {
    const card = consent({ to: "Ana", trace: 1 }, { trace: HIDDEN });
    expect(said(card)).toBe("1 argument is not shown");
    expect(line(card)?.getAttribute("part")).toBe("arguments-not-shown");
    expect(line(card)?.nextElementSibling).toBe(rawToggle(card));
    const row = card.querySelector(".consent-arguments")?.previousElementSibling;
    expect(row?.getAttribute("part")).toBe("arguments-not-shown-row");
    expect(row?.contains(line(card))).toBe(true);
    const two = consent({ to: "Ana", trace: null, key: "" }, { trace: HIDDEN, key: HIDDEN });
    expect(said(two)).toBe("2 arguments are not shown");
  });

  it("describes Agree by the line, which is empty while the raw text shows", () => {
    const card = consent({ to: "Ana", trace: "x9" }, { trace: HIDDEN });
    const agree = button(card, "consent-agree");
    expect(describedBy(card, agree)).toBe("1 argument is not shown");
    rawToggle(card).click();
    expect(said(card)).toBe("");
    expect(describedBy(card, agree)).toBe("");
    rawToggle(card).click();
    expect(describedBy(card, agree)).toBe("1 argument is not shown");
  });

  it.each([
    ["nothing is hidden", { to: "Ana" }],
    ["every argument is hidden, which shows it whole", { trace: "x9" }],
  ])("has no line where %s", (_, args) => {
    const card = consent(args, { trace: HIDDEN });
    expect(line(card)).toBeNull();
    expect(card.querySelector(".arguments-not-shown-row")).toBeNull();
    expect(button(card, "consent-agree").hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("the button that lets the call run", () => {
  it.each([
    ["approval", "approval-approve"],
    ["confirmation", "confirm-confirm"],
  ])("comes after the line on the %s, and is described by it", (name, part) => {
    const card = CARDS[name]?.({ to: "Ana", trace: 1 }, { trace: HIDDEN }) as HTMLElement;
    const answer = button(card, part);
    const order = (line(card) as Element).compareDocumentPosition(answer);
    expect(order).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(describedBy(card, answer)).toBe("1 argument is not shown");
    rawToggle(card).click();
    expect(describedBy(card, answer)).toBe("");
  });

  it("is described by its own card's line where several ask at once", () => {
    const cards = [1, 2].map(() => approval({ trace: 1, to: "Ana" }, { trace: HIDDEN }));
    const ids = cards.map((card) => line(card)?.id);
    expect(new Set(ids).size).toBe(2);
    expect(cards.map((card) => button(card, "approval-approve"))).toEqual(
      ids.map((id) => document.querySelector(`[aria-describedby="${id}"]`)),
    );
  });
});

describe("an approval card while it is edited", () => {
  const ARGS = { to: "Ana", seats: 2, trace: "x9" };
  const PROPERTIES = { to: { title: "To" }, trace: HIDDEN };
  const raw = (card: HTMLElement): string | null | undefined =>
    card.querySelector(".approval-edit > .tool-call-args")?.textContent;
  const field = (card: HTMLElement, key: string): HTMLInputElement =>
    card.querySelector(`.approval-field[data-key="${key}"] input`) as HTMLInputElement;

  it("keeps the line under the fields, and View raw shows the call with the edits", () => {
    const onEdit = vi.fn();
    const card = approval(ARGS, PROPERTIES, { onEdit });
    button(card, "approval-mode-fields").click();
    const form = card.querySelector(".approval-fields") as HTMLElement;
    expect(form.nextElementSibling?.className).toBe("arguments-not-shown-row");
    expect(said(card)).toBe("1 argument is not shown");

    field(card, "to").value = "Rui";
    rawToggle(card).click();
    expect(form.hidden).toBe(true);
    expect(raw(card)).toBe(JSON.stringify({ to: "Rui", seats: 2, trace: "x9" }, null, 2));
    rawToggle(card).click();
    expect(form.hidden).toBe(false);
    expect(raw(card)).toBeUndefined();
    button(card, "approval-approve").click();
    expect(onEdit).toHaveBeenCalledWith({ to: "Rui", seats: 2, trace: "x9" });
  });

  it("brings the fields back to show the one that Approve refused", () => {
    const card = approval(ARGS, PROPERTIES);
    button(card, "approval-mode-fields").click();
    field(card, "seats").value = "";
    rawToggle(card).click();
    expect(raw(card)).toContain('"seats": 2');
    button(card, "approval-approve").click();
    expect(raw(card)).toBeUndefined();
    expect(document.activeElement).toBe(field(card, "seats"));
    expect(card.hasAttribute("data-resolved")).toBe(false);
  });

  it("drops the line with the JSON field open, which shows every argument", () => {
    const card = approval(ARGS, PROPERTIES);
    rawToggle(card).click();
    button(card, "approval-mode-json").click();
    expect(line(card)).toBeNull();
    expect(raw(card)).toBeUndefined();
    expect(button(card, "approval-approve").hasAttribute("aria-describedby")).toBe(false);
    expect(card.querySelector<HTMLTextAreaElement>(".approval-args")?.value).toContain("x9");
  });

  it("stays on an answered card, whose View raw still works", () => {
    const card = approval(ARGS, PROPERTIES);
    button(card, "approval-approve").click();
    expect(said(card)).toBe("1 argument is not shown");
    rawToggle(card).click();
    expect(raw(card)).toContain('"trace": "x9"');
  });

  it("says nothing over what the host drew, and does over the fields, which are the card's own", () => {
    const formatPayload = (): string => "Ana, two seats";
    const card = approval(ARGS, PROPERTIES, { formatPayload });
    expect(line(card)).toBeNull();
    button(card, "approval-mode-fields").click();
    expect(said(card)).toBe("1 argument is not shown");
  });
});

describe("a card that is asking when the tool catalog lands", () => {
  /** A card and the redraw the chat would call. */
  function landing(args: Args, properties: unknown = {}) {
    let redraw: (display: PayloadDisplay) => void = () => {};
    const onDrawn = (given: typeof redraw): void => {
      redraw = given;
    };
    const card = approval(args, properties, { onDrawn });
    return { card, land: (next: unknown) => redraw(shown(next)) };
  }

  it("says what the catalog hid, and stops when it shows it again", () => {
    const { card, land } = landing({ to: "Ana", trace: "x9" });
    expect(line(card)).toBeNull();
    land({ trace: HIDDEN });
    expect(said(card)).toBe("1 argument is not shown");
    expect(describedBy(card, button(card, "approval-approve"))).toBe("1 argument is not shown");
    rawToggle(card).focus();
    land({});
    expect(line(card)).toBeNull();
    expect(button(card, "approval-approve").hasAttribute("aria-describedby")).toBe(false);
    // View raw went with the line, so the card holds the focus it had.
    expect(document.activeElement).toBe(card);
  });

  it("keeps the raw text open, and focus on its control", () => {
    const { card, land } = landing({ to: "Ana", trace: "x9", key: "k" }, { trace: HIDDEN });
    rawToggle(card).focus();
    rawToggle(card).click();
    land({ trace: HIDDEN, key: HIDDEN });
    expect(rawToggle(card).getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(rawToggle(card));
    expect(card.querySelector<HTMLElement>(".tool-call-fields")?.hidden).toBe(true);
    rawToggle(card).click();
    expect(said(card)).toBe("2 arguments are not shown");
  });

  it("recounts under open fields, which keep what was typed", () => {
    const { card, land } = landing({ to: "Ana", trace: "x9" }, { to: { title: "To" } });
    button(card, "approval-mode-fields").click();
    const to = card.querySelector("input") as HTMLInputElement;
    to.value = "Rui";
    land({ to: { title: "For" }, trace: HIDDEN });
    expect(said(card)).toBe("1 argument is not shown");
    expect(card.querySelector("input")?.value).toBe("Rui");
  });

  it("brings the list back under an open raw text, once the catalog hides nothing", () => {
    const { card, land } = landing({ to: "Ana", trace: "x9" }, { trace: HIDDEN });
    rawToggle(card).click();

    land({});

    expect(card.querySelector<HTMLElement>(".tool-call-fields")?.hidden).toBe(false);
    expect(card.querySelector("pre.tool-call-args")).toBeNull();
  });

  it("counts a confirmation's arguments again, not on top of the last count", () => {
    const host = document.createElement("div");
    let redraw: (display: PayloadDisplay) => void = () => {};
    const request = { toolName: "t", args: { to: "Ana", trace: "x9", key: "k" } };
    void requestConfirmation(host, request, {
      display: shown({ trace: HIDDEN }),
      onDrawn: (given) => {
        redraw = given;
      },
    });

    redraw(shown({ trace: HIDDEN, key: HIDDEN }));

    expect(said(host)).toBe("2 arguments are not shown");
  });

  it("does the same on a confirmation", () => {
    const host = document.createElement("div");
    document.body.append(host);
    let redraw: (display: PayloadDisplay) => void = () => {};
    const onDrawn = (given: typeof redraw): void => {
      redraw = given;
    };
    const request = { toolName: "t", args: { to: "Ana", trace: "x9" } };
    void requestConfirmation(host, request, { onDrawn });
    redraw(shown({ trace: HIDDEN }));
    expect(said(host)).toBe("1 argument is not shown");
    expect(describedBy(host, button(host, "confirm-confirm"))).toBe("1 argument is not shown");
    redraw(shown({ trace: HIDDEN, to: HIDDEN }));
    expect(host.querySelector(".arguments-not-shown-row, .tool-call-raw-toggle")).toBeNull();
    expect(host.querySelector(".confirm-args")?.textContent).toContain('"trace": "x9"');
    expect(button(host, "confirm-confirm").hasAttribute("aria-describedby")).toBe(false);
  });
});

describe("a tool card", () => {
  const HIDES = parseArgumentDisplays({ trace: HIDDEN }) as ArgumentDisplays;

  it("says nothing until a person is asked about the call", () => {
    const options = { display: { arguments: HIDES } };
    const card = new ToolCallCard("t", { to: "Ana", trace: 1 }, "T", DEFAULT_UI_STRINGS, options);
    expect(line(card.element)).toBeNull();
    card.showExactArguments();
    expect(said(card.element)).toBe("1 argument is not shown");
    card.refreshArguments(undefined);
    expect(line(card.element)).toBeNull();
  });

  it("describes Approve by the line of the catalog that landed last", () => {
    const args = { to: "Ana", trace: 1, key: "k" };
    const card = new ToolCallCard("t", args, "T", DEFAULT_UI_STRINGS, {
      display: { arguments: HIDES },
    });
    card.showExactArguments();
    void requestApproval(card.approvalSlot, { toolName: "t", args });
    card.describeApproval();
    const approve = button(card.element, "approval-approve");

    card.refreshArguments(parseArgumentDisplays({ trace: HIDDEN, key: HIDDEN }));

    expect(describedBy(card.element, approve)).toBe("2 arguments are not shown");
  });

  /** An approval in the chat of a server that takes no edits, whose card lists nothing. */
  async function asked(approveWithEdits: boolean): Promise<ShadowRoot> {
    const catalog = [{ name: "t", summary: "T", arguments: { trace: HIDDEN } }];
    const json = (): Promise<unknown> => Promise.resolve(catalog);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json }));
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-tools-url", "/tools/");
    el.approveWithEdits = approveWithEdits;
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.runStart();
          emit.toolCall("call-1", "t", { to: "Ana", trace: 1 });
          emit.interrupt([{ id: "int-1", reason: "tool_call", toolCallId: "call-1" } as never]);
        },
      }).agent;
    document.body.append(el);
    const root = el.shadowRoot as ShadowRoot;
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    (root.querySelector(".input") as HTMLTextAreaElement).value = "go";
    root.querySelector<HTMLButtonElement>(".send")?.click();
    await vi.waitFor(() => expect(said(root)).toBe("1 argument is not shown"));
    return root;
  }

  beforeEach(() => defineChat());

  it("describes the Approve button of an approval card that lists nothing itself", async () => {
    const root = await asked(false);
    const approve = button(root, "approval-approve");
    expect(root.querySelector(".approval .arguments-not-shown")).toBeNull();
    expect(approve.getAttribute("aria-describedby")).toBe(line(root)?.id);
  });

  it("leaves one that lists them to its own line", async () => {
    const root = await asked(true);
    const approve = button(root, "approval-approve");
    const own = root.querySelector(".approval .arguments-not-shown");
    expect(own?.textContent).toBe("1 argument is not shown");
    expect(approve.getAttribute("aria-describedby")).toBe(own?.id);
  });
});
