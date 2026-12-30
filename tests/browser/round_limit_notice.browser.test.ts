import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { pageCall, says, scriptedRounds } from "../helpers/scripted_rounds.js";

/** Where the round limit's notice is laid out, and where its button leaves the focus: an engine says both. */

const LONG = Array.from({ length: 40 }, (_, at) => `Line ${at}.`).join("\n\n");

async function atTheLimit(width: number): Promise<{ el: AgUiChat; button: HTMLButtonElement }> {
  const { el } = scriptedRounds(
    (fetch) => vi.stubGlobal("fetch", fetch),
    (at) => (at === 0 ? [...says(LONG), ...pageCall("c1")] : says("All filled.")),
    { "data-max-tool-rounds": "1" },
    (el) => {
      el.style.cssText = `width: ${width}px; --ag-ui-height: 400px`;
      el.registerTool({
        name: "fill_field",
        description: "Fill a field",
        parameters: { type: "object" },
        handler: () => "filled",
      });
    },
  );
  await el.sendMessage("Fill the form.");
  await vi.waitFor(() => {
    expect(el.shadowRoot?.querySelector(".run-notice--round-limit")).not.toBeNull();
  });
  const button = el.shadowRoot?.querySelector(".run-notice--round-limit button");
  return { el, button: button as HTMLButtonElement };
}

const focused = (el: AgUiChat): Element | null => el.shadowRoot?.activeElement ?? null;

const answered = (el: AgUiChat): Promise<void> =>
  vi.waitFor(() => {
    expect(el.shadowRoot?.textContent).toContain("All filled.");
    expect(el.running).toBe(false);
  });

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("the round limit's notice", () => {
  it.each([240, 375])(
    "is in view with its button inside it, in a panel %i pixels wide",
    async (width) => {
      const { el, button } = await atTheLimit(width);
      const messages = el.shadowRoot?.querySelector(".messages") as HTMLElement;
      const list = messages.getBoundingClientRect();
      const notice = (button.parentElement as HTMLElement).getBoundingClientRect();
      const inner = button.getBoundingClientRect();

      expect(notice.bottom).toBeLessThanOrEqual(list.bottom);
      expect(notice.right).toBeLessThanOrEqual(list.right);
      expect(inner.width).toBeGreaterThan(0);
      expect(inner.left).toBeGreaterThanOrEqual(notice.left);
      expect(inner.right).toBeLessThanOrEqual(notice.right);
      // On one line, however the words beside it wrap.
      expect(inner.height).toBeLessThan(40);
    },
  );

  it("leaves a keyboard's focus in the composer when the run takes its button away", async () => {
    const { el, button } = await atTheLimit(375);
    await userEvent.tab();
    button.focus();
    expect(button.matches(":focus-visible")).toBe(true);
    await userEvent.keyboard("{Enter}");
    await answered(el);

    expect(focused(el)?.matches(".input")).toBe(true);
  });

  it("leaves a keyboard's focus in the composer, and Continue usable, when no run starts", async () => {
    const { el, button } = await atTheLimit(375);
    el.getContext = () => {
      throw new Error("no page");
    };
    await userEvent.tab();
    button.focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => {
      expect(button.disabled).toBe(false);
    });

    expect(button.isConnected).toBe(true);
    expect(focused(el)?.matches(".input")).toBe(true);
  });

  it("does not put a pointer's focus in the composer, which opens a phone's keyboard", async () => {
    const { el, button } = await atTheLimit(375);
    await userEvent.click(button);
    await answered(el);

    expect(focused(el)).toBeNull();
  });
});
