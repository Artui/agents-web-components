import { afterEach, describe, expect, it, vi } from "vitest";
import type { ArgumentDisplays } from "../src/tools/parse_argument_displays.js";
import { ToolCallCard, type ToolPayloadFormatter } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const ARGS = { customer_ref: "C-9", trace_id: "t-1" };
const CATALOG: ArgumentDisplays = new Map([
  ["customer_ref", { title: "Customer" }],
  ["trace_id", { hidden: true }],
]);

const labels = (card: ToolCallCard) =>
  [...card.element.querySelectorAll(".tool-call-args .tool-call-field-label")].map(
    (label) => label.textContent,
  );
const argsToggle = (card: ToolCallCard) =>
  card.element.querySelector<HTMLButtonElement>(".tool-call-section--args .tool-call-raw-toggle");

function card(formatPayload?: ToolPayloadFormatter, args: Record<string, unknown> = ARGS) {
  return new ToolCallCard(
    "file_ticket",
    args,
    "File ticket",
    DEFAULT_UI_STRINGS,
    formatPayload === undefined ? {} : { formatPayload },
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ToolCallCard.relabel", () => {
  it("replaces the head's label and leaves the ordinal beside it", () => {
    const drawn = card();
    const repeat = document.createElement("span");
    repeat.className = "tool-call-repeat";
    drawn.element.querySelector(".tool-call-name")?.after(repeat);
    drawn.relabel("File a ticket");
    expect(drawn.element.querySelector(".tool-call-name")?.textContent).toBe("File a ticket");
    expect(drawn.element.querySelector(".tool-call-repeat")).toBe(repeat);
  });
});

describe("ToolCallCard.refreshArguments", () => {
  it("redraws the arguments under displays that landed after the card", () => {
    const drawn = card();
    expect(labels(drawn)).toEqual(["Customer ref", "Trace id"]);
    drawn.refreshArguments(CATALOG);
    expect(labels(drawn)).toEqual(["Customer"]);
    expect(
      drawn.element.querySelectorAll(".tool-call-section--args .tool-call-raw-toggle"),
    ).toHaveLength(1);
  });

  it("keeps a reader on the raw view there, with the toggle back to the new list", () => {
    const drawn = card();
    argsToggle(drawn)?.click();
    drawn.refreshArguments(CATALOG);
    expect(argsToggle(drawn)?.getAttribute("aria-pressed")).toBe("true");
    expect(drawn.element.querySelector(".tool-call-args")?.textContent).toContain('"trace_id"');
    argsToggle(drawn)?.click();
    expect(labels(drawn)).toEqual(["Customer"]);
  });

  it("draws the plain list again when the displays go away", () => {
    const drawn = card();
    drawn.refreshArguments(CATALOG);
    drawn.refreshArguments(undefined);
    expect(labels(drawn)).toEqual(["Customer ref", "Trace id"]);
  });

  it("leaves equal displays alone, even as a fresh map", () => {
    const drawn = card();
    drawn.refreshArguments(CATALOG);
    const list = drawn.element.querySelector(".tool-call-args > *");
    drawn.refreshArguments(new Map(CATALOG));
    expect(drawn.element.querySelector(".tool-call-args > *")).toBe(list);
  });

  it("compares displays JSON cannot write by identity, and draws them", () => {
    const big: ArgumentDisplays = new Map([["n", { choices: [{ const: 1n, title: "One" }] }]]);
    const drawn = new ToolCallCard("count", { n: 1 }, undefined, DEFAULT_UI_STRINGS, {
      display: { arguments: big },
    });
    const list = drawn.element.querySelector(".tool-call-args > *");
    drawn.refreshArguments(big);
    expect(drawn.element.querySelector(".tool-call-args > *")).toBe(list);
    drawn.refreshArguments(new Map(big));
    expect(drawn.element.querySelector(".tool-call-args > *")).not.toBe(list);
  });

  it("redraws when only a nested node changed, and not when an equal one lands", () => {
    const nested = (title: string): ArgumentDisplays =>
      new Map([["address", { properties: new Map([["city", { title }]]) }]]);
    const drawn = new ToolCallCard(
      "file_ticket",
      { address: { city: "Lyon" } },
      undefined,
      DEFAULT_UI_STRINGS,
      { display: { arguments: nested("City") } },
    );
    expect(labels(drawn)).toEqual(["Address", "City"]);
    drawn.refreshArguments(nested("Town"));
    expect(labels(drawn)).toEqual(["Address", "Town"]);
    const list = drawn.element.querySelector(".tool-call-args > *");
    drawn.refreshArguments(nested("Town"));
    expect(drawn.element.querySelector(".tool-call-args > *")).toBe(list);
  });

  it("leaves a card with no arguments alone", () => {
    const drawn = card(undefined, {});
    drawn.refreshArguments(CATALOG);
    expect(drawn.element.querySelector(".tool-call-args")?.textContent).toBe("{}");
  });

  it("does not redraw, nor ask the formatter again, for a card whose arguments region is hidden", () => {
    const format = vi.fn<ToolPayloadFormatter>(() => null);
    const drawn = card(format, {});
    expect(format).toHaveBeenCalledTimes(1);
    drawn.refreshArguments(CATALOG);
    expect(format).toHaveBeenCalledTimes(1);
  });

  it("leaves a region the host's formatter drew to the host", () => {
    const format = vi.fn<ToolPayloadFormatter>(() => "host");
    const drawn = card(format);
    drawn.refreshArguments(CATALOG);
    expect(format).toHaveBeenCalledTimes(1);
    expect(drawn.element.querySelector(".tool-call-args")?.textContent).toBe("host");
  });

  it("hands the region to a formatter that starts drawing it, and asks it no more", () => {
    let host = false;
    const format = vi.fn<ToolPayloadFormatter>(() => (host ? "host" : null));
    const drawn = card(format);
    host = true;
    drawn.refreshArguments(CATALOG);
    expect(drawn.element.querySelector(".tool-call-args")?.textContent).toBe("host");
    drawn.refreshArguments(undefined);
    expect(format).toHaveBeenCalledTimes(2);
  });

  it("logs a formatter that throws on the redraw rather than throwing", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let fail = false;
    const drawn = card(() => {
      if (fail) {
        throw new Error("boom");
      }
      return null;
    });
    fail = true;
    expect(() => drawn.refreshArguments(CATALOG)).not.toThrow();
    expect(error).toHaveBeenCalledWith(
      "ag-ui-chat: formatToolPayload failed on the arguments of a call",
      expect.any(Error),
    );
  });

  it("logs a redraw that fails for a reason other than the formatter", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const drawn = card();
    vi.spyOn(
      drawn.element.querySelector(".tool-call-args") as Element,
      "querySelector",
    ).mockImplementation(() => {
      throw new Error("boom");
    });
    expect(() => drawn.refreshArguments(CATALOG)).not.toThrow();
    expect(error).toHaveBeenCalledWith(
      "ag-ui-chat: a tool card's arguments could not be redrawn",
      expect.any(Error),
    );
  });

  it("names its View raw control and its regions by their own parts alone", () => {
    const drawn = card();
    expect(argsToggle(drawn)?.getAttribute("part")).toBe("tool-card-raw-toggle");
    drawn.settle("done", "plain text");
    expect(drawn.element.querySelector(".tool-call-result")?.getAttribute("part")).toBe(
      "tool-card-result tool-card-result-raw",
    );
  });
});

describe("ToolCallCard.showExactArguments", () => {
  const rate = (card: ToolCallCard) =>
    card.element.querySelector(".tool-call-args [data-kind]")?.textContent;

  it("redraws the arguments exactly, once, under the displays they had", () => {
    const displays: ArgumentDisplays = new Map([["rate", { title: "Late fee" }]]);
    const drawn = card(undefined, { rate: 0.004 });
    drawn.refreshArguments(displays);
    expect(rate(drawn)).toBe("0");
    drawn.showExactArguments();
    expect(rate(drawn)).toBe("0.004");
    expect(labels(drawn)).toEqual(["Late fee"]);
    const list = drawn.element.querySelector(".tool-call-args > *");
    drawn.showExactArguments();
    expect(drawn.element.querySelector(".tool-call-args > *")).toBe(list);
  });

  it("stays exact when a catalog lands afterwards", () => {
    const drawn = card(undefined, { rate: 0.004 });
    drawn.showExactArguments();
    drawn.refreshArguments(new Map([["rate", { title: "Late fee" }]]));
    expect(labels(drawn)).toEqual(["Late fee"]);
    expect(rate(drawn)).toBe("0.004");
  });

  it("uses the displays the card was made with", () => {
    const drawn = new ToolCallCard("t", ARGS, "T", DEFAULT_UI_STRINGS, {
      display: { arguments: CATALOG },
    });
    drawn.showExactArguments();
    expect(labels(drawn)).toEqual(["Customer"]);
  });

  it("asks the host's formatter again over a region it drew, once, and says a person is asked", () => {
    const format = vi.fn<ToolPayloadFormatter>((payload) =>
      payload.kind === "arguments" && payload.asked ? "rate 0.004" : "rate 0",
    );
    const drawn = card(format, { rate: 0.004 });
    const region = drawn.element.querySelector(".tool-call-args");
    expect([region?.textContent, argsToggle(drawn)]).toEqual(["rate 0", null]);

    drawn.showExactArguments();
    drawn.showExactArguments();
    drawn.refreshArguments(CATALOG);
    expect(format.mock.calls).toEqual([
      [{ kind: "arguments", toolName: "file_ticket", args: { rate: 0.004 } }],
      [{ kind: "arguments", toolName: "file_ticket", args: { rate: 0.004 }, asked: true }],
    ]);
    expect(region?.textContent).toBe("rate 0.004");
    argsToggle(drawn)?.click();
    expect(region?.textContent).toBe('{\n  "rate": 0.004\n}');
  });

  it("draws the exact list when a formatter declines, or throws, once a person is asked", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const fail of [false, true]) {
      const drawn = card(
        (payload) => {
          if (payload.kind !== "arguments" || !payload.asked) {
            return "host";
          }
          if (fail) {
            throw new Error("boom");
          }
          return null;
        },
        { rate: 0.004 },
      );
      drawn.showExactArguments();
      expect(drawn.element.querySelector(".tool-call-args dd")?.textContent).toBe("0.004");
      expect(argsToggle(drawn)).not.toBeNull();
      expect(error).toHaveBeenCalledTimes(fail ? 1 : 0);
    }
    error.mockRestore();
  });

  it("leaves an empty region alone", () => {
    const none = vi.fn<ToolPayloadFormatter>(() => null);
    card(none, {}).showExactArguments();
    expect(none).toHaveBeenCalledTimes(1);
  });

  it("keeps the focus on View raw when the redraw replaces it, and takes it from nothing else", () => {
    const drawn = card(undefined, { rate: 0.004 });
    const other = document.createElement("button");
    document.body.append(drawn.element, other);
    argsToggle(drawn)?.focus();
    drawn.showExactArguments();
    expect(document.activeElement).toBe(argsToggle(drawn));
    other.focus();
    drawn.refreshArguments(CATALOG);
    expect(document.activeElement).toBe(other);
    drawn.element.remove();
    other.remove();
  });
});
