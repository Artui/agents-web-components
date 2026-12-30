import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { says, scriptedRounds } from "../helpers/scripted_rounds.js";

/**
 * The composer's Stop while it waits for a page tool, in Chromium: it keeps its size and its
 * focus, the ring stands in the middle of it, and the words show in each way cards are drawn.
 */

/** A call with an argument, so that the folded row has a card to open onto. */
const CALL = [
  { type: "TOOL_CALL_START", toolCallId: "c1", toolCallName: "fill_field" },
  { type: "TOOL_CALL_ARGS", toolCallId: "c1", delta: '{"value":"Ada"}' },
  { type: "TOOL_CALL_END", toolCallId: "c1" },
];

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 60));

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function running(attributes: Readonly<Record<string, string>> = {}) {
  let done: (result: string) => void = () => {};
  const { el } = scriptedRounds(
    (fetch) => vi.stubGlobal("fetch", fetch),
    (at) => (at === 0 ? CALL : says("Done.")),
    attributes,
    (el: AgUiChat) => {
      el.registerTool({
        name: "fill_field",
        description: "Fill a field",
        parameters: { type: "object" },
        handler: () =>
          new Promise<string>((resolve) => {
            done = resolve;
          }),
      });
    },
  );
  el.sendMessage("go");
  await settle();
  const root = el.shadowRoot as ShadowRoot;
  const send = root.querySelector(".send") as HTMLButtonElement;
  const find = (selector: string) => root.querySelector(selector) as HTMLElement;
  return { el, root, send, find, end: () => done("filled") };
}

const box = (element: HTMLElement) => element.getBoundingClientRect();

const middle = (element: HTMLElement) => {
  const { x, y, width, height } = box(element);
  return [x + width / 2, y + height / 2];
};

const shown = (element: Element | null): boolean =>
  element !== null && element.getClientRects().length > 0;

describe("the composer's Stop while it waits", () => {
  it("is the same circle, with the ring in its middle and no glyph", async () => {
    const { send, find, end } = await running();
    const size = [send.offsetWidth, send.offsetHeight];
    const at = middle(send);

    await userEvent.click(send);
    await settle();

    expect(send.getAttribute("aria-label")).toBe("Stopping");
    expect([send.offsetWidth, send.offsetHeight]).toEqual(size);
    expect(middle(send)[0]).toBeCloseTo(at[0] as number, 0);
    expect(middle(send)[1]).toBeCloseTo(at[1] as number, 0);
    const ring = find(".send .busy-spinner");
    expect(ring.offsetWidth).toBe(ring.offsetHeight);
    expect(ring.offsetWidth).toBe(Number.parseFloat(getComputedStyle(ring).fontSize));
    // The ring turns, so its rect is its turned box: that box's middle is still the ring's.
    const [x, y] = middle(ring);
    expect(x).toBeCloseTo(at[0] as number, 0);
    expect(y).toBeCloseTo(at[1] as number, 0);
    expect(shown(send.querySelector(".send-stop svg"))).toBe(false);
    expect(shown(send.querySelector(".send-send svg"))).toBe(false);
    expect(getComputedStyle(send).cursor).toBe("progress");
    // The press leaves the pointer on it, and it eases back from its hover size.
    await expect.poll(() => getComputedStyle(send).transform).toBe("none");
    end();
  });

  it("keeps the focus from the press to the end of the run", async () => {
    const { send, root, end } = await running();

    send.focus();
    await userEvent.keyboard("{Enter}");
    await settle();
    expect(send.getAttribute("aria-busy")).toBe("true");
    expect(root.activeElement).toBe(send);
    await userEvent.keyboard("{Enter}");

    end();
    await settle();
    expect(root.activeElement).toBe(send);
    expect(send.getAttribute("aria-label")).toBe("Send");
    expect(shown(send.querySelector(".send-send svg"))).toBe(true);
    expect(root.querySelector(".busy-spinner")).toBeNull();
    expect(root.querySelector(".pending")).toBeNull();
  });

  it("says it on the folded row, and on the card once the row is open", async () => {
    const { send, find, root, end } = await running();

    await userEvent.click(send);
    await settle();

    expect(shown(find(".tool-group-note--stopping"))).toBe(true);
    expect(shown(find(".tool-call-stopping"))).toBe(false);

    await userEvent.click(find(".tool-group-head"));

    expect(shown(find(".tool-call-stopping"))).toBe(true);
    expect(shown(find(".tool-group-note--stopping"))).toBe(false);
    expect(shown(find(".tool-group-meta"))).toBe(false);
    end();
    await settle();
    expect(root.querySelector(".tool-group-note--stopping, .tool-call-stopping")).toBeNull();
  });

  it.each(["inline", "minimal", "compact", "full"])("says it on a %s card", async (display) => {
    const { send, find, end } = await running({ "data-tool-display": display });

    await userEvent.click(send);
    await settle();

    const line = find(".tool-call-stopping");
    expect(shown(line)).toBe(true);
    const card = find(".tool-call");
    expect(box(line).right).toBeLessThanOrEqual(box(card).right);
    expect(box(line).bottom).toBeLessThanOrEqual(box(card).bottom);
    end();
  });
});
