import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { pageCall, refused, says, scriptedRounds } from "../helpers/scripted_rounds.js";

/** Where the round limit's notice is laid out, and where its button leaves the focus: an engine says both. */

const LONG = Array.from({ length: 40 }, (_, at) => `Line ${at}.`).join("\n\n");

async function atTheLimit(
  width: number,
  failures = 0,
): Promise<{ el: AgUiChat; button: HTMLButtonElement }> {
  const { el } = scriptedRounds(
    (fetch) => vi.stubGlobal("fetch", fetch),
    (at) => {
      if (at === 0) {
        return [...says(LONG), ...pageCall("c1")];
      }
      return at <= failures ? refused() : says("All filled.");
    },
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

/** The button under the failure of the run Continue started, once that one is on screen. */
async function failed(el: AgUiChat): Promise<HTMLButtonElement> {
  await vi.waitFor(() => {
    expect(el.shadowRoot?.querySelector("[part=run-error-continue]")).not.toBeNull();
    expect(el.running).toBe(false);
  });
  return el.shadowRoot?.querySelector("[part=run-error-continue]") as HTMLButtonElement;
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
      expect(inner.bottom).toBeLessThanOrEqual(list.bottom);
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

  it("does not put a pointer's focus in the composer, which opens a phone's keyboard", async () => {
    const { el, button } = await atTheLimit(375);
    await userEvent.click(button);
    await answered(el);

    expect(focused(el)).toBeNull();
  });
});

describe("Continue under the failure of the run it started", () => {
  it.each([240, 375])("is in view under the failure, in a panel %i pixels wide", async (width) => {
    const { el, button } = await atTheLimit(width, 1);
    // By script: Playwright now and then scrolls the list before a press, which ends the following.
    button.click();
    const again = await failed(el);
    const box = (selector: string): DOMRect =>
      (el.shadowRoot as ShadowRoot).querySelector(selector)?.getBoundingClientRect() as DOMRect;
    const list = box(".messages");
    const row = box(".message--failed + .message-actions");
    const inner = again.getBoundingClientRect();

    expect(inner.top).toBeGreaterThanOrEqual(row.bottom);
    expect(inner.bottom).toBeLessThanOrEqual(list.bottom);
    expect(inner.left).toBeGreaterThanOrEqual(list.left);
    expect(inner.right).toBeLessThanOrEqual(list.right);
    // On one line, tall enough to press, and no wider than its word asks.
    expect(inner.height).toBeGreaterThanOrEqual(24);
    expect(inner.height).toBeLessThan(40);
    expect(inner.width).toBeLessThan(150);
  });

  it("leaves a keyboard's focus in the composer each time, a few Shift+Tab from the button", async () => {
    const { el, button } = await atTheLimit(375, 2);
    await userEvent.tab();
    button.focus();
    await userEvent.keyboard("{Enter}");
    const first = await failed(el);
    expect(focused(el)?.matches(".input")).toBe(true);

    first.focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => {
      expect(first.isConnected).toBe(false);
    });
    const second = await failed(el);
    expect(focused(el)?.matches(".input")).toBe(true);
    for (let step = 0; step < 5 && focused(el) !== second; step += 1) {
      await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    }
    expect(focused(el)).toBe(second);

    await userEvent.keyboard("{Enter}");
    await answered(el);
    expect(focused(el)?.matches(".input")).toBe(true);
  });

  it("does not put a pointer's focus in the composer", async () => {
    const { el, button } = await atTheLimit(375, 1);
    await userEvent.click(button);
    await userEvent.click(await failed(el));
    await answered(el);

    expect(focused(el)).toBeNull();
  });
});
