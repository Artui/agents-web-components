import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResultDisplay } from "../src/tools/parse_result_display.js";
import { ToolCallCard, type ToolPayloadFormatter } from "../src/ui/progress/tool_call_card.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

const LOGGED = "ag-ui-chat: formatToolPayload failed on the result of a call";

const INVOICES: ResultDisplay = { rows: "items", fields: { number: { role: "label" } } };

const failingOnResults: ToolPayloadFormatter = (payload) => {
  if (payload.kind === "result") {
    throw new Error("formatter broke");
  }
  return null;
};

afterEach(() => {
  vi.restoreAllMocks();
});

/** A card whose catalog display arrives only when `land` is called. */
function card(formatPayload: ToolPayloadFormatter) {
  let display: ResultDisplay | undefined;
  const drawn = new ToolCallCard("list_invoices", {}, undefined, DEFAULT_UI_STRINGS, {
    formatPayload,
    resultDisplay: () => display,
  });
  const section = () => drawn.element.querySelector(".tool-call-section--result") as HTMLElement;
  return {
    drawn,
    section,
    body: () => drawn.element.querySelector(".tool-call-result") as HTMLElement,
    toggles: () => section().querySelectorAll<HTMLButtonElement>(".tool-call-raw-toggle"),
    land: () => {
      display = INVOICES;
    },
  };
}

describe("ToolCallCard under a formatter that throws on a result", () => {
  it("shows the built-in list, openable, and logs the error once", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { drawn, section, body, toggles } = card(failingOnResults);

    drawn.settle("done", JSON.stringify({ count: 3 }));

    expect(section().hidden).toBe(false);
    expect(drawn.element.hasAttribute("data-has-result")).toBe(true);
    expect(body().querySelector('[data-key="count"] dd')?.textContent).toBe("3");
    expect(toggles()).toHaveLength(1);
    expect(error.mock.calls).toEqual([[LOGGED, expect.any(Error)]]);
  });

  it("shows a result that is not JSON as its text", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { drawn, section, body } = card(failingOnResults);

    drawn.settle("error", "no such order");

    expect(section().hidden).toBe(false);
    expect(body().textContent).toBe("no such order");
  });

  it("redraws under the catalog with the built-in rows, and logs the error once", () => {
    let throwing = false;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { drawn, body, toggles, land } = card((payload) =>
      throwing ? failingOnResults(payload) : null,
    );
    drawn.settle("done", JSON.stringify({ items: [{ number: "INV-1" }] }));
    throwing = true;
    land();

    drawn.refreshResult();

    expect(body().querySelector(".tool-call-row-title")?.textContent).toBe("INV-1");
    expect(toggles()).toHaveLength(1);
    expect(error.mock.calls).toEqual([[LOGGED, expect.any(Error)]]);
  });

  it("logs a built-in redraw that fails, rather than throwing", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { drawn, body, land } = card(() => null);
    // A label with its own `toString` key that is no function cannot be written as a title.
    drawn.settle("done", '{"items":[{"number":{"toString":1}}]}');
    land();

    expect(() => drawn.refreshResult()).not.toThrow();

    expect(body().querySelector(".tool-call-field")).not.toBeNull();
    expect(error.mock.calls).toEqual([
      ["ag-ui-chat: a tool card's result could not be redrawn", expect.any(TypeError)],
    ]);
  });
});
