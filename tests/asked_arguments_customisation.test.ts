/**
 * What a host changes on the cards that ask before a call runs: the arguments, through
 * its formatter, on each of them; and on a saved widget's the locale and the displays.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, WIDGET_TAG, WIDGETS_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { viewConsent } from "../src/mcp_apps/view_consent.js";
import {
  type ArgumentDisplays,
  parseArgumentDisplays,
} from "../src/tools/parse_argument_displays.js";
import { requestConfirmation } from "../src/ui/interrupts/confirmation_card.js";
import type { ToolPayloadFormatter } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidget } from "../src/widget/define_widget.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import recorded from "./fixtures/widgets.json";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();
defineWidget();
defineWidgets();

const ARGS = { rate: 0.004, note: "" };
const EXACT = JSON.stringify(ARGS, null, 2);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute("lang");
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(0);

/** The saved widget, asking about a call with `args`, once its button was pressed. */
async function asking(
  tag: string,
  configure: (element: AgUiWidget & AgUiWidgets) => void,
  args: Record<string, unknown> = ARGS,
): Promise<ParentNode> {
  const consent = structuredClone(recorded.consent.body) as { consent: { arguments: unknown } };
  consent.consent.arguments = args;
  const detail = { ...recorded.detail.body, pinned: true };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "https://a.example").pathname;
      const body = path.endsWith("/actions/")
        ? consent
        : path.endsWith("/refresh/")
          ? { paths: [], errors: [] }
          : path === "/widgets/"
            ? { widgets: [detail] }
            : detail;
      return new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  const element = document.createElement(tag) as AgUiWidget & AgUiWidgets;
  element.setAttribute("data-widgets-url", "/widgets/");
  if (tag === WIDGET_TAG) {
    element.setAttribute("widget-id", "1");
  }
  element.catalog = { catalogId: recorded.detail.body.catalogId, components: {}, renderers: {} };
  configure(element);
  document.body.append(element);
  await settle();
  const root = element.shadowRoot as ShadowRoot;
  const card = tag === WIDGET_TAG ? root : root.querySelector(WIDGET_TAG)?.shadowRoot;
  card?.querySelector<HTMLButtonElement>('[part~="surface"] button')?.click();
  await settle();
  return card?.querySelector('[part~="consent"]') as ParentNode;
}

const labels = (card: ParentNode) =>
  [...card.querySelectorAll("dt, dd")].map((each) => each.textContent);

/** Each card that asks, drawn with a host's formatter, and who makes the call it asks about. */
const CARDS = [
  {
    name: "a client tool's confirmation",
    source: undefined,
    toolName: "wipe",
    async draw(format: ToolPayloadFormatter): Promise<ParentNode> {
      const el = document.createElement(ELEMENT_TAG) as AgUiChat;
      el.setAttribute("endpoint", "/agent/");
      el.setAttribute("data-start-open", "");
      el.agentFactory = () =>
        makeFakeAgent({
          script: (emit) => {
            emit.runStart();
            emit.toolCall("w1", "wipe", ARGS);
            emit.runEnd();
          },
        }).agent;
      document.body.append(el);
      el.formatToolPayload = format;
      el.registerTool({
        name: "wipe",
        description: "Wipe",
        parameters: { type: "object", "x-destructive": true },
        handler: () => "wiped",
      });
      const root = el.shadowRoot as ShadowRoot;
      (root.querySelector(".input") as HTMLTextAreaElement).value = "go";
      root.querySelector<HTMLButtonElement>(".send")?.click();
      await settle();
      return root.querySelector(".confirm") as ParentNode;
    },
  },
  {
    name: "an MCP App's question",
    source: { kind: "mcp-app" },
    toolName: "wipe",
    draw: (format: ToolPayloadFormatter) => viewAsks(format),
  },
  {
    name: "a connector's question",
    source: { kind: "connector", name: "Linear", host: "mcp.linear.app" },
    toolName: "wipe",
    draw: (format: ToolPayloadFormatter) =>
      viewAsks(format, { name: "Linear", host: "mcp.linear.app" }),
  },
  {
    name: "<ag-ui-widget>'s question",
    source: { kind: "widget", id: "1" },
    toolName: "set_invoice_status",
    draw: (format: ToolPayloadFormatter) =>
      asking(WIDGET_TAG, (element) => {
        element.formatToolPayload = format;
      }),
  },
  {
    name: "<ag-ui-widgets>'s question",
    source: { kind: "widget", id: "1" },
    toolName: "set_invoice_status",
    draw: (format: ToolPayloadFormatter) =>
      asking(WIDGETS_TAG, (element) => {
        element.formatToolPayload = format;
      }),
  },
];

async function viewAsks(
  format: ToolPayloadFormatter,
  connector?: { name: string; host: string },
): Promise<ParentNode> {
  const stage = document.createElement("div");
  document.body.append(stage);
  const consent = viewConsent(
    stage,
    () => DEFAULT_UI_STRINGS,
    () => "en",
    format,
  );
  void consent.ask({
    method: "tools/call",
    name: "wipe",
    arguments: ARGS,
    ...(connector === undefined ? {} : { connector }),
  });
  return stage.querySelector(".confirm") as ParentNode;
}

const region = (card: ParentNode) => card.querySelector(".confirm-args, .consent-arguments");
const viewRaw = (card: ParentNode) =>
  card.querySelector<HTMLButtonElement>(".tool-call-raw-toggle");

describe.each(CARDS)("the host's formatter on $name", ({ draw, source, toolName }) => {
  it("draws the arguments, told who asks, with the exact call still under View raw", async () => {
    const format = vi.fn<ToolPayloadFormatter>((payload) => {
      if (payload.kind !== "arguments" || !payload.asked) {
        return null;
      }
      const drawn = document.createDocumentFragment();
      drawn.append(document.createElement("hr"), "mine");
      return drawn;
    });
    const card = await draw(format);
    expect(format.mock.calls.map(([payload]) => payload)).toContainEqual({
      kind: "arguments",
      toolName,
      args: ARGS,
      asked: true,
      ...(source === undefined ? {} : { source }),
    });
    expect(region(card)?.innerHTML).toBe("<hr>mine");

    viewRaw(card)?.click();
    expect(region(card)?.textContent).toBe(EXACT);
    viewRaw(card)?.click();
    expect(region(card)?.innerHTML).toBe("<hr>mine");
  });

  it("falls to the list, and can be answered, when it declines or throws", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // A plain JavaScript host may return nothing at all.
    for (const nothing of [null, undefined as unknown as null]) {
      const declined = await draw(() => nothing);
      expect(labels(declined)).toEqual(["Rate", "0.004", "Note", "Empty text"]);
      document.body.replaceChildren();
    }

    // On all arguments, so on the tool card drawn before the question too.
    const thrown = await draw((payload) => {
      if (payload.kind === "arguments") {
        throw new Error("boom");
      }
      return null;
    });
    expect(labels(thrown)).toEqual(["Rate", "0.004", "Note", "Empty text"]);
    expect(viewRaw(thrown)).not.toBeNull();
    expect(error).toHaveBeenCalledWith(
      "ag-ui-chat: formatToolPayload failed on the arguments of a call",
      expect.any(Error),
    );
  });
});

describe("requestConfirmation's formatPayload", () => {
  function ask(args: Record<string, unknown>, formatPayload: ToolPayloadFormatter): HTMLElement {
    const node = document.createElement("div");
    document.body.append(node);
    void requestConfirmation(node, { toolName: "x", args }, { formatPayload });
    return node;
  }

  it("spells out a control character in a returned string, and sets it as text", () => {
    const card = ask({ to: "a\u0007b" }, (payload) =>
      payload.kind === "arguments" ? `<b>${payload.args["to"]}</b>` : null,
    );
    expect(region(card)?.textContent).toBe(String.raw`<b>a\u0007b</b>`);
  });

  it("gets a copy, so changing it changes neither the call, the list nor View raw", () => {
    const args = { rate: 0.004 };
    const card = ask(args, (payload) => {
      if (payload.kind === "arguments") {
        payload.args["rate"] = 1;
      }
      return null;
    });
    expect(args).toEqual({ rate: 0.004 });
    expect(labels(card)).toEqual(["Rate", "0.004"]);
  });

  it("is not asked about a call with no arguments", () => {
    const format = vi.fn<ToolPayloadFormatter>(() => "host");
    ask({}, format);
    expect(format).not.toHaveBeenCalled();
  });
});

describe.each([WIDGET_TAG, WIDGETS_TAG])("the arguments <%s> asks about", (tag) => {
  const displays = parseArgumentDisplays({
    rate: { title: "Tarief" },
    state: { oneOf: [{ const: "p", title: "Betaald" }] },
    trace: { "x-hidden": true },
  });

  it("read by the host's displays for that tool, and View raw keeps a hidden one", async () => {
    const card = await asking(
      tag,
      (element) => {
        element.argumentDisplays = new Map(
          displays === undefined ? [] : [["set_invoice_status", displays]],
        );
      },
      { rate: 2, state: "p", trace: "t-1" },
    );
    expect(labels(card)).toEqual(["Tarief", "2", "State", "Betaald"]);
    viewRaw(card)?.click();
    expect(region(card)?.textContent).toContain('"trace": "t-1"');
  });

  it("with the seconds of a date-time", async () => {
    document.documentElement.lang = "en-GB";
    const timed: ArgumentDisplays = new Map([["at", { format: "date-time" }]]);
    const card = await asking(
      tag,
      (element) => {
        element.argumentDisplays = new Map([["set_invoice_status", timed]]);
      },
      { at: "2026-08-14T10:00:07" },
    );
    expect(labels(card)).toEqual(["At", "14 Aug 2026, 10:00:07"]);
  });

  it("keep a link the host drew there the host's: no ag-ui-link is fired for it", async () => {
    const link = document.createElement("a");
    link.href = "#own";
    const heard = vi.fn();
    const card = await asking(tag, (element) => {
      element.formatToolPayload = () => link;
      element.addEventListener("ag-ui-link", heard);
    });
    expect(card.contains(link)).toBe(true);
    link.click();
    expect(heard).not.toHaveBeenCalled();
  });

  it("read in the nearest lang, as the chat's do", async () => {
    document.documentElement.lang = "de";
    expect(labels(await asking(tag, () => {}))).toContain("0,004");
  });
});

describe("<ag-ui-widgets> and the cards it has drawn", () => {
  it("hands them a formatter and displays set later", async () => {
    let list: AgUiWidgets | undefined;
    await asking(WIDGETS_TAG, (element) => {
      list = element;
    });
    const format: ToolPayloadFormatter = () => null;
    const displays = new Map();
    Object.assign(list as AgUiWidgets, { formatToolPayload: format, argumentDisplays: displays });
    const card = list?.shadowRoot?.querySelector(WIDGET_TAG) as AgUiWidget;
    expect([card.formatToolPayload, card.argumentDisplays]).toEqual([format, displays]);
    expect([list?.formatToolPayload, list?.argumentDisplays]).toEqual([format, displays]);
  });
});

describe("the state parts of a readable list", () => {
  it("say exact text is shown where every argument is hidden from the list", () => {
    const node = document.createElement("div");
    const hidden = new Map([["trace", { hidden: true }]]);
    const request = { toolName: "x", args: { trace: "t-1" } };
    void requestConfirmation(node, request, { display: { arguments: hidden } });
    expect(region(node)?.getAttribute("part")).toBe("confirm-args confirm-args-raw");
  });

  it("name View raw on a view's question as on a confirmation", async () => {
    expect(viewRaw(await viewAsks(() => null))?.getAttribute("part")).toBe(
      "tool-card-raw-toggle confirm-raw-toggle",
    );
  });

  it("names each kind of value a host may style apart, and whether raw text is shown", async () => {
    const deep = Array.from({ length: 21 }).reduce((inside) => ({ next: inside }), { c: 1 });
    const args = { note: null, paid: true, sealed: { id: 1 }, deep, tags: ["x", null], n: 1 };
    // An object whose every field is hidden is the one still counted on a card that asks.
    const sealed = { properties: new Map([["id", { hidden: true }]]) };
    const node = document.createElement("div");
    const display = { arguments: new Map([["sealed", sealed]]) };
    void requestConfirmation(node, { toolName: "x", args }, { display });
    const parts = (name: string) => node.querySelectorAll(`[part~="${name}"]`).length;
    expect(parts("tool-card-field-value-empty")).toBe(1);
    expect(parts("tool-card-field-value-boolean")).toBe(1);
    expect(parts("tool-card-field-value-count")).toBe(1);
    expect(parts("tool-card-field-value-json")).toBe(1);
    expect(parts("tool-card-field-item-empty")).toBe(1);
    expect(region(node)?.getAttribute("part")).toBe("confirm-args confirm-args-formatted");
    node.querySelector<HTMLButtonElement>('[part~="confirm-raw-toggle"]')?.click();
    expect(region(node)?.getAttribute("part")).toBe("confirm-args confirm-args-raw");
  });

  it("are forwarded by the list of widgets, with every other part of the question", async () => {
    let list: AgUiWidgets | undefined;
    const card = await asking(WIDGETS_TAG, (element) => {
      list = element;
    });
    const named = (root: ParentNode) =>
      [...root.querySelectorAll("[part]")].flatMap((e) => e.getAttribute("part")?.split(" ") ?? []);
    const drawn = named(card);
    viewRaw(card)?.click();
    drawn.push(...named(card));
    expect(drawn).toContain("consent-raw-toggle");
    expect(drawn).toContain("consent-arguments-formatted");
    expect(drawn).toContain("consent-arguments-raw");
    const forwarded = list?.shadowRoot?.querySelector(WIDGET_TAG)?.getAttribute("exportparts");
    expect(forwarded?.split(", ")).toContain("tool-card-field-value-json");
    expect(drawn.filter((part) => !forwarded?.split(", ").includes(part))).toEqual([]);
  });
});
