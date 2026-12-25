import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_LOADED_EVENT,
  WIDGETS_TAG,
} from "../../src/widget.js";
import widgets from "../fixtures/widgets.json";

/**
 * Which row of a card each of its buttons is in, in a real engine: what is laid out,
 * where Tab goes, and that a move keeps the focus and asks the server nothing.
 */
const BASE = "/agent/widgets/";
const BUTTONS = ["pin", "refresh", "print", "chat-about", "share", "delete"];
const ROW = {
  id: "1",
  title: "Open invoices",
  scope: "personal",
  mode: "live",
  pinned: true,
  savedAt: "2026-12-01T09:00:00Z",
  savedBy: null,
  scopes: ["shared"],
};

let asked: string[];
let widgetStatus: number;

const part = (element: HTMLElement, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
const top = (element: HTMLElement) => part(element, name("top")).getBoundingClientRect().top;
const name = (row: "top" | "under") => (row === "top" ? "header" : "footer");
/** The buttons laid out in a row, in the order they are seen: line by line, then left to right. */
const seen = (element: HTMLElement, row: "top" | "under") =>
  [...part(element, name(row)).children]
    .filter((each) => each.matches("button") && each.checkVisibility())
    .map((each) => ({ name: each.getAttribute("part"), box: each.getBoundingClientRect() }))
    .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
    .map((each) => each.name);
const rows = (element: HTMLElement) => [seen(element, "top"), seen(element, "under")];

async function mountOne(attributes: Record<string, string> = {}): Promise<AgUiWidget> {
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("widget-id", "1");
  return mount(element, attributes, () => element);
}

async function mountList(attributes: Record<string, string> = {}): Promise<AgUiWidgets> {
  const list = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  const loaded = new Promise((resolve) => list.addEventListener(WIDGETS_LOADED_EVENT, resolve));
  const drawn = mount(list, attributes, () => cardOf(list));
  await loaded;
  return drawn;
}

const cardOf = (list: AgUiWidgets) => part(list, "widgets").firstElementChild as AgUiWidget;

async function mount<T extends AgUiWidget | AgUiWidgets>(
  element: T,
  attributes: Record<string, string>,
  card: () => AgUiWidget | null,
): Promise<T> {
  element.setAttribute("data-widgets-url", BASE);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  element.catalog = {
    catalogId: widgets.detail.body.catalogId,
    components: {},
    renderers: {},
  };
  element.style.width = "360px";
  document.body.append(element);
  await vi.waitFor(() => {
    const shown = card();
    expect(shown).not.toBeNull();
    const settled = widgetStatus === 200 ? "title" : "retry";
    expect(part(shown as AgUiWidget, settled).checkVisibility()).toBe(true);
  });
  return element;
}

beforeEach(() => {
  defineWidgets();
  asked = [];
  widgetStatus = 200;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(`${init.method} ${url.slice(BASE.length)}`);
    if (url === BASE) {
      return new Response(JSON.stringify({ widgets: [ROW] }));
    }
    if (init.method === "DELETE") {
      return new Response("{}", { status: 403 });
    }
    const { body } = url.endsWith("refresh/") ? widgets.secondLeg : widgets.detail;
    return new Response(JSON.stringify({ ...body, minRefreshSeconds: 0 }), {
      status: url === `${BASE}1/` ? widgetStatus : 200,
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("where a card's buttons are", () => {
  it.each<[string, string | null, string[]]>([
    ["Pin alone beside the title where nothing is set", null, ["pin"]],
    ["the ones named beside the title", "delete refresh", ["refresh", "delete"]],
    ["every one beside the title", BUTTONS.join(" "), BUTTONS],
    ["every one under the surface for an empty value", "", []],
    ["no place for a name that is no button's", "  title\n pin surface ", ["pin"]],
  ])("puts %s", async (_, value, above) => {
    const set: Record<string, string> = value === null ? {} : { "data-header-buttons": value };
    const list = await mountList({ "chat-about": "", ...set });
    const under = BUTTONS.filter((each) => !above.includes(each));
    expect(rows(cardOf(list))).toEqual([above, under]);
    const one = await mountOne({ "chat-about": "", ...set });
    const own = (names: string[]) => names.filter((each) => !["share", "delete"].includes(each));
    expect(rows(one)).toEqual([own(above), own(under)]);
    for (const card of [cardOf(list), one]) {
      const surface = part(card, "surface").getBoundingClientRect();
      expect(top(card)).toBeLessThan(surface.top);
      if (under.length > 0) {
        const footer = part(card, "footer").getBoundingClientRect();
        expect(footer.top).toBeGreaterThanOrEqual(surface.bottom);
      }
    }
  });

  it("moves them in cards that are drawn, with the focus kept and nothing asked", async () => {
    const list = await mountList({ "chat-about": "" });
    const card = cardOf(list);
    const before = asked.length;
    for (const each of ["delete", "refresh"]) {
      const button = part(card, each);
      button.focus();
      list.setAttribute("data-header-buttons", BUTTONS.join(" "));
      expect(rows(card)).toEqual([BUTTONS, []]);
      expect(card.shadowRoot?.activeElement).toBe(button);
      list.removeAttribute("data-header-buttons");
      expect(rows(card)).toEqual([["pin"], BUTTONS.slice(1)]);
      expect(card.shadowRoot?.activeElement).toBe(button);
    }
    expect(asked.length).toBe(before);
    expect(cardOf(list)).toBe(card);
  });

  it("takes no focus from the page when they move", async () => {
    const list = await mountList();
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    list.setAttribute("data-header-buttons", "");
    expect(document.activeElement).toBe(field);
  });

  it("gives Tab the order that is seen", async () => {
    const list = await mountList({ "chat-about": "", "data-header-buttons": "pin delete" });
    const card = cardOf(list);
    const surface = part(card, "surface");
    const order: string[] = [];
    part(card, "pin").focus();
    for (let step = 0; step < 30 && card.shadowRoot?.activeElement; step += 1) {
      const held = card.shadowRoot.activeElement as HTMLElement;
      const at = surface.contains(held) ? "surface" : (held.getAttribute("part") as string);
      if (order.at(-1) !== at) {
        order.push(at);
      }
      await userEvent.tab();
    }
    expect(order).toEqual(["pin", "delete", "surface", "refresh", "print", "chat-about", "share"]);
  });

  it.each(["delete", "share"])(
    "asks and answers %s beside its button in both rows",
    async (each) => {
      const list = await mountList();
      const card = cardOf(list);
      const frame = part(card, "widget");
      const next = (row: string) => {
        // A line that says nothing is laid out, for a screen reader, and takes no room.
        const all = [...frame.children].filter(
          (child) => child.checkVisibility() && child.textContent !== "",
        );
        return all[all.indexOf(part(card, row)) + 1]?.getAttribute("part");
      };
      part(card, each).click();
      expect(next("footer")).toBe(`${each}-question`);
      const agree = part(card, `${each}-agree`);
      agree.focus();
      list.setAttribute("data-header-buttons", `pin ${each}`);
      expect(next("header")).toBe(`${each}-question`);
      expect(card.shadowRoot?.activeElement).toBe(agree);
      vi.stubGlobal("fetch", async () => new Response("{}", { status: 403 }));
      agree.click();
      await vi.waitFor(() => expect(part(card, `${each}-question`).hidden).toBe(true));
      expect(next("header")).toBe(`${each}-status ${each}-status-failed`);
      expect(part(card, `${each}-status`).textContent).not.toBe("");
      list.removeAttribute("data-header-buttons");
      expect(next("footer")).toBe(`${each}-status ${each}-status-failed`);
    },
  );

  it.each([
    [null, "footer", "header"],
    ["delete share", "header", "footer"],
  ])("offers the list's own on a widget that cannot be drawn (%s)", async (value, row, empty) => {
    widgetStatus = 404;
    const list = await mountList(value === null ? {} : { "data-header-buttons": value });
    const card = cardOf(list);
    expect(part(card, "delete").parentElement).toBe(part(card, row));
    expect(part(card, "delete").checkVisibility()).toBe(true);
    expect(part(card, empty).checkVisibility()).toBe(false);
    part(card, "delete").click();
    expect(part(card, "delete-question").checkVisibility()).toBe(true);
  });

  it("lays out no empty row", async () => {
    const all = await mountOne({ "data-header-buttons": BUTTONS.join(" ") });
    expect(part(all, "footer").checkVisibility()).toBe(false);
    // The last of them turned off, with none of them moved.
    const one = await mountOne({ "data-header-buttons": "pin refresh" });
    expect(part(one, "footer").checkVisibility()).toBe(true);
    const tall = one.offsetHeight;
    one.setAttribute("data-print-button", "false");
    expect(part(one, "footer").checkVisibility()).toBe(false);
    expect(one.offsetHeight).toBeLessThan(tall);
    widgetStatus = 404;
    const gone = await mountOne();
    expect([part(gone, "header"), part(gone, "footer")].map((row) => row.hidden)).toEqual([
      true,
      true,
    ]);
  });

  it("leaves a host's own component of the same class where it is", async () => {
    const one = await mountOne();
    const surface = part(one, "surface");
    const own = document.createElement("div");
    own.className = "footer";
    own.innerHTML = '<button class="print">Mine</button>';
    surface.prepend(own);
    one.setAttribute("data-header-buttons", "print");
    expect(surface.contains(own.firstElementChild)).toBe(true);
    expect(rows(one)).toEqual([["print"], ["pin", "refresh"]]);
  });

  it("prints neither row", async () => {
    const one = await mountOne({ "chat-about": "" });
    const texts: string[] = [];
    vi.spyOn(window, "print").mockImplementation(() => {
      const paper = document.querySelector("ag-ui-print")?.shadowRoot as ShadowRoot;
      texts.push(...[...paper.children].map((each) => each.className));
      expect(paper.querySelector(".header, .footer, .frame-button")).toBeNull();
      window.dispatchEvent(new Event("afterprint"));
    });
    await one.print();
    expect(texts).toContain("surface");
    vi.restoreAllMocks();
  });
});
