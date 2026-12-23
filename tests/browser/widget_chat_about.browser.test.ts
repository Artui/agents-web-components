import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { defineChat } from "../../src/chat.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { type AgUiWidgets, defineWidgets } from "../../src/widget.js";
import recorded from "../fixtures/widgets.json";
import { settleChunks } from "../helpers/settle_chunks.js";

/**
 * From a widget's Chat about this to the chip in a chat, as a page wires them;
 * then both measured where they are narrow, the button in the widget's header
 * and the chip in the composer's tool row.
 */

const DETAIL = recorded.detail.body;
const LONG = "Open invoices of every customer in the northern region, oldest first";

beforeEach(() => {
  defineWidgets();
  defineChat();
  vi.stubGlobal("fetch", async (url: string) => {
    const body = url.endsWith("?pinned=1")
      ? { widgets: [{ id: "1", title: LONG }] }
      : url.endsWith("refresh/")
        ? recorded.secondLeg.body
        : { ...DETAIL, title: LONG };
    return new Response(JSON.stringify(body), { status: 200 });
  });
});

afterEach(async () => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  await page.viewport(1280, 800);
});

const part = (element: Element, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;

function mountChat(width: string, attributes: Record<string, string> = {}): AgUiChat {
  const chat = document.createElement("ag-ui-chat") as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  chat.setAttribute("data-attachments-url", "/upload/");
  chat.setAttribute("data-transcribe-url", "/transcribe/");
  for (const [name, value] of Object.entries(attributes)) {
    chat.setAttribute(name, value);
  }
  const box = document.createElement("div");
  box.style.cssText = `width: ${width}; height: 500px`;
  box.append(chat);
  document.body.append(box);
  return chat;
}

/** The pinned list at `width`, its one card drawn. */
async function mountList(width: string): Promise<Element> {
  const list = document.createElement("ag-ui-widgets") as AgUiWidgets;
  list.style.width = width;
  list.setAttribute("data-widgets-url", "/agent/widgets/");
  list.setAttribute("pinned", "");
  list.setAttribute("chat-about", "");
  list.catalog = { catalogId: DETAIL.catalogId, components: {}, renderers: {} };
  document.body.append(list);
  const card = () => list.shadowRoot?.querySelector("ag-ui-widget") as Element;
  await vi.waitFor(() => expect(part(card(), "header").hidden).toBe(false));
  return card();
}

function expectInside(inner: DOMRect, outer: DOMRect, name: string): void {
  expect(inner.left, name).toBeGreaterThanOrEqual(outer.left - 0.5);
  expect(inner.right, name).toBeLessThanOrEqual(outer.right + 0.5);
  expect(inner.top, name).toBeGreaterThanOrEqual(outer.top - 0.5);
  expect(inner.bottom, name).toBeLessThanOrEqual(outer.bottom + 0.5);
}

const overlaps = (a: DOMRect, b: DOMRect) =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;

describe("Chat about this, from a widget to a chat", () => {
  it("emits ag-ui-chat-about on a click, out of the list, and the chat shows the chip", async () => {
    const chat = mountChat("400px");
    const card = await mountList("400px");
    const details: unknown[] = [];
    document.addEventListener(
      "ag-ui-chat-about",
      (event) => {
        details.push((event as CustomEvent).detail);
        chat.chatAbout((event as CustomEvent).detail);
      },
      { once: true },
    );
    expect(part(card, "chat-about")).not.toBeNull();
    await userEvent.click(part(card, "chat-about"));
    expect(details).toEqual([{ id: "1", title: LONG, include: "both" }]);
    expect(part(chat, "reference").checkVisibility()).toBe(true);
    expect(part(chat, "reference-label").textContent).toBe(LONG);
    expect(chat.shadowRoot?.activeElement).toBe(part(chat, "input"));

    await userEvent.selectOptions(part(chat, "reference-include"), "data");
    expect((part(chat, "reference-include") as HTMLSelectElement).value).toBe("data");
    await userEvent.click(part(chat, "reference-remove"));
    expect(part(chat, "reference").checkVisibility()).toBe(false);
  });
});

describe("the button in a widget's rows", () => {
  it.each(
    ["240px", "320px", "600px"].flatMap((width) => [
      { width, row: "footer", value: "pin", names: ["refresh", "chat-about"] },
      {
        width,
        row: "header",
        value: "pin refresh chat-about",
        names: ["title", "pin", "refresh", "chat-about"],
      },
    ]),
  )(
    "stays inside the $row of the card beside the others at $width",
    async ({ width, row, value, names }) => {
      const card = await mountList(width);
      card.setAttribute("data-header-buttons", value);
      const header = part(card, row).getBoundingClientRect();
      expectInside(header, part(card, "widget").getBoundingClientRect(), row);
      const all = names.map((name) => part(card, name));
      all.forEach((element, at) => {
        const rect = element.getBoundingClientRect();
        expectInside(rect, header, element.className);
        expect(element.scrollWidth, element.className).toBeLessThanOrEqual(element.clientWidth);
        for (const other of all.slice(at + 1)) {
          expect(overlaps(rect, other.getBoundingClientRect())).toBe(false);
        }
      });
    },
  );

  it("is not laid out where the host does not ask for it", async () => {
    const card = await mountList("400px");
    card.removeAttribute("chat-about");
    expect(part(card, "chat-about").getBoundingClientRect().width).toBe(0);
  });
});

describe("the chip in the composer's tool row", () => {
  const PLACE = { label: "Purchase order #48213 for Northwind Traders", detail: "Procurement" };

  it.each([
    ["240px", true],
    ["280px", true],
    ["366px", true],
    ["600px", true],
    ["240px", false],
    ["366px", false],
  ])("fits with everything beside it at %s, a place read: %s", async (width, placed) => {
    const chat = mountChat(width);
    chat.getPlace = () => (placed ? PLACE : null);
    await settleChunks();
    chat.refreshPlace();
    chat.chatAbout({ id: "1", title: LONG, include: "both" });
    const tools = part(chat, "composer-tools").getBoundingClientRect();
    expectInside(tools, part(chat, "composer-surface").getBoundingClientRect(), "tools");
    const names = ["attach-button", "voice-button", "reference", "send"];
    const row = (placed ? [...names, "place"] : names).map((name) => part(chat, name));
    row.forEach((element, at) => {
      const rect = element.getBoundingClientRect();
      expectInside(rect, tools, element.className);
      expect(rect.width, element.className).toBeGreaterThan(20);
      for (const other of row.slice(at + 1)) {
        expect(overlaps(rect, other.getBoundingClientRect()), element.className).toBe(false);
      }
    });
    const chip = part(chat, "reference").getBoundingClientRect();
    for (const name of ["reference-icon", "reference-label", "reference-include"]) {
      expectInside(part(chat, name).getBoundingClientRect(), chip, name);
    }
    expectInside(part(chat, "reference-remove").getBoundingClientRect(), chip, "remove");
    expect(part(chat, "reference-remove").offsetWidth).toBe(22);
    // The title is cut short, and some of it can be read.
    expect(part(chat, "reference-label").clientWidth).toBeGreaterThan(30);
    expect(part(chat, "reference-include").clientWidth).toBeGreaterThan(40);
    // Send closes the row on the right, on whichever line it is.
    expect(part(chat, "send").getBoundingClientRect().right).toBeGreaterThan(tools.right - 1);
  });

  it("takes no space, and leaves the row on one line, while the chat is about nothing", async () => {
    const chat = mountChat("366px");
    chat.getPlace = () => PLACE;
    await settleChunks();
    chat.refreshPlace();
    const height = part(chat, "composer-tools").offsetHeight;
    expect(getComputedStyle(part(chat, "reference")).display).toBe("none");
    chat.chatAbout({ id: "1", title: "Stock", include: "both" });
    chat.chatAbout(null);
    expect(part(chat, "composer-tools").offsetHeight).toBe(height);
    expect(getComputedStyle(part(chat, "composer-tools")).flexWrap).toBe("nowrap");
  });

  it("draws its list without the wide padding of the panel's other selects", () => {
    const chat = mountChat("366px");
    chat.chatAbout({ id: "1", title: "Stock", include: "both" });
    const style = getComputedStyle(part(chat, "reference-include"));
    expect(style.paddingRight).toBe("16px");
    expect(style.appearance).toBe("none");
  });
});
