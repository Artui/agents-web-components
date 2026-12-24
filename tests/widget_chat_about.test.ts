/**
 * The widget's "Chat about this" button: where it shows, and what its event
 * says. The chat's half is tests/ag_ui_chat_about_widget.test.ts, and the two
 * together tests/browser/widget_chat_about.browser.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import recorded from "./fixtures/widgets.json";

const BASE = "/agent/widgets/";
const EVENT = "ag-ui-chat-about";
const DETAIL = recorded.detail.body;
const CATALOG = { catalogId: DETAIL.catalogId, components: {}, renderers: {} };

let heard: { detail: unknown; composed: boolean; bubbles: boolean }[];
let fetched: string[];
let title: string;
const listen = (event: Event): void => {
  const { detail, composed, bubbles } = event as CustomEvent;
  heard.push({ detail, composed, bubbles });
};

beforeEach(() => {
  defineWidgets();
  heard = [];
  fetched = [];
  title = "Open invoices";
  document.addEventListener(EVENT, listen);
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    const body = url.endsWith("?pinned=1")
      ? { widgets: [{ id: "1", title }] }
      : url.endsWith("refresh/")
        ? recorded.secondLeg.body
        : url.endsWith("/3/")
          ? recorded.detailSnapshot.body
          : { ...DETAIL, title };
    return new Response(JSON.stringify(body), { status: url.endsWith("/gone/") ? 404 : 200 });
  });
});

afterEach(() => {
  document.removeEventListener(EVENT, listen);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(id: string, chatAbout: string | null): Promise<AgUiWidget> {
  const element = document.createElement("ag-ui-widget") as AgUiWidget;
  element.setAttribute("data-widgets-url", BASE);
  element.setAttribute("widget-id", id);
  if (chatAbout !== null) {
    element.setAttribute("chat-about", chatAbout);
  }
  element.catalog = CATALOG;
  document.body.append(element);
  await vi.waitFor(() =>
    expect(find(element, "header")?.hidden && find(element, "retry")?.hidden).toBe(false),
  );
  return element;
}

const find = (element: Element, part: string) =>
  element.shadowRoot?.querySelector<HTMLElement>(`[part~="${part}"]`) ?? null;
/** Whether the button is on the card for a person to press. */
const shown = (element: Element) => {
  const button = find(element, "chat-about");
  return button !== null && !button.hidden && find(element, "header")?.hidden === false;
};

describe("the Chat about this button", () => {
  it("shows only where the host asks for it, and follows the attribute without a fetch", async () => {
    const element = await mount("1", null);
    expect(shown(element)).toBe(false);
    const before = fetched.length;
    element.setAttribute("chat-about", "");
    expect(shown(element)).toBe(true);
    expect(find(element, "chat-about")?.textContent).toBe("Chat about this");
    element.strings = { chatAbout: "Conversar sobre isto" };
    expect(find(element, "chat-about")?.textContent).toBe("Conversar sobre isto");
    element.removeAttribute("chat-about");
    expect(shown(element)).toBe(false);
    await Promise.resolve();
    expect(fetched).toHaveLength(before);
  });

  it("says which widget and what of it, and nothing else: no data, no version", async () => {
    const element = await mount("1", "");
    expect(shown(element)).toBe(true);
    find(element, "chat-about")?.click();
    expect(heard).toEqual([
      {
        detail: { id: "1", title: "Open invoices", include: "both" },
        bubbles: true,
        composed: true,
      },
    ]);
    expect(Object.keys(heard[0]?.detail as object)).toEqual(["id", "title", "include"]);
  });

  it.each([
    ["widget", "widget"],
    ["data", "data"],
    ["both", "both"],
    ["", "both"],
    ["everything", "both"],
  ])("takes what to start from out of the attribute: %j is %s", async (value, include) => {
    const element = await mount("1", value);
    expect(shown(element)).toBe(true);
    find(element, "chat-about")?.click();
    expect(heard[0]?.detail).toMatchObject({ include });
  });

  it("is on a snapshot too, which has data to ask about", async () => {
    const element = await mount("3", "");
    expect(shown(element)).toBe(true);
    find(element, "chat-about")?.click();
    expect(heard[0]?.detail).toMatchObject({ id: "3" });
  });

  it("names a widget with no title by its id, as the list does", async () => {
    title = "";
    const element = await mount("1", "");
    expect(shown(element)).toBe(true);
    find(element, "chat-about")?.click();
    expect(heard[0]?.detail).toMatchObject({ title: "1" });
  });

  it("is not on a widget that could not be loaded", async () => {
    const element = await mount("gone", "");
    expect(find(element, "retry")?.hidden).toBe(false);
    expect(shown(element)).toBe(false);
  });

  it("says nothing when a script clicks it on a card that holds no widget", async () => {
    const element = await mount("gone", "");
    const thrown = vi.fn((event: ErrorEvent) => event.preventDefault());
    window.addEventListener("error", thrown);
    find(element, "chat-about")?.click();
    window.removeEventListener("error", thrown);
    expect(thrown).not.toHaveBeenCalled();
    expect(heard).toEqual([]);
  });

  it("is passed on by the list, as it is and as it changes, and heard outside it", async () => {
    const list = document.createElement("ag-ui-widgets") as AgUiWidgets;
    list.setAttribute("data-widgets-url", BASE);
    list.setAttribute("pinned", "");
    list.setAttribute("chat-about", "data");
    list.catalog = CATALOG;
    document.body.append(list);
    const card = () => list.shadowRoot?.querySelector("ag-ui-widget") as AgUiWidget;
    await vi.waitFor(() => expect(find(card(), "header")?.hidden).toBe(false));
    expect(shown(card())).toBe(true);
    find(card(), "chat-about")?.click();
    expect(heard[0]?.detail).toEqual({ id: "1", title: "Open invoices", include: "data" });
    expect(card().getAttribute("exportparts")).toContain("chat-about");
    list.removeAttribute("chat-about");
    expect(shown(card())).toBe(false);
  });
});
