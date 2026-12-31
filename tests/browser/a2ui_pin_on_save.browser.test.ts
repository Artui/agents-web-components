/** `pinOnSave` beside a real pinned list, and the line of a pin that failed, as they are laid out. */

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { WIDGETS_TAG } from "../../src/constants.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineWidgets } from "../../src/widget/define_widgets.js";
import { drawn, WIDGETS } from "../helpers/saving_chat.js";

beforeAll(() => {
  defineChat();
  defineWidgets();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("pinOnSave", () => {
  it.each([
    ["shows", true, ["22"]],
    ["does not show, without the option,", false, []],
  ])("a pinned list of the same URL %s the widget that was saved", async (_, pinOnSave, ids) => {
    const chat = await drawn({ pinOnSave });
    const list = document.createElement(WIDGETS_TAG);
    list.setAttribute("data-widgets-url", WIDGETS);
    list.setAttribute("pinned", "");
    const reads = () => chat.asked.filter(({ url }) => url.endsWith("?pinned=1")).length;
    document.body.append(list);
    await vi.waitUntil(() => reads() === 1);
    await chat.press();
    await vi.waitUntil(() => chat.heard.length === ids.length + 1);
    await vi.waitUntil(() => reads() === ids.length + 1);

    await vi.waitFor(() => {
      const cards = [...(list.shadowRoot?.querySelectorAll("ag-ui-widget") ?? [])];
      expect(cards.map((card) => card.getAttribute("widget-id"))).toEqual(ids);
    });
  });

  it("wraps the line of a failed pin inside a narrow chat, below what the save said", async () => {
    const chat = await drawn(
      { pinOnSave: true },
      { pin: () => new Response("{}", { status: 404 }) },
    );
    chat.el.style.cssText = "display: block; width: 320px; height: 560px";
    await chat.press(`Orders${"-of-a-very-long-name".repeat(6)}`);
    const line = chat.unpinned() as HTMLElement;
    await vi.waitUntil(() => line.textContent !== "");

    const box = line.getBoundingClientRect();
    const status = (chat.part("status") as HTMLElement).getBoundingClientRect();
    const frame = chat.el.getBoundingClientRect();
    expect(box.height).toBeGreaterThan(0);
    expect(box.top).toBeGreaterThanOrEqual(status.bottom + 5);
    expect(box.right).toBeLessThanOrEqual(frame.right);
    expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
    const danger = getComputedStyle(line).color;
    expect(danger).not.toBe(getComputedStyle(chat.part("status") as HTMLElement).color);
  });

  it("takes no room while there is nothing to say", async () => {
    const chat = await drawn({ pinOnSave: true });
    await chat.press();

    expect(chat.unpinned()?.getClientRects()).toHaveLength(0);
  });
});
