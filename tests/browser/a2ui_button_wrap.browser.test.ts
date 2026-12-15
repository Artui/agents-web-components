import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type AgUiWidget, defineWidgets, WIDGET_TAG } from "../../src/widget.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * Buttons side by side in a Row, laid out in a real engine: no label is broken
 * inside a word, no button leaves the card, and a Row without a button is as it
 * was. Every width below is the content width of the surface frame, the box the
 * drawn components fill, which the host's width is tuned until it measures.
 */
const BASE = "/agent/widgets/";
const CATALOG_ID =
  "https://raw.githubusercontent.com/Artui/agents-web-components/main/a2ui/v1/catalog.json";
const HOST_ID = "https://example.test/catalogs/buttons/v1";
const WIDTHS = [240, 200, 170];
const WIDE_WORD = "Supercalifragilisticexpialidociousextraordinarily";

const label = (id: string, text: string) => ({ id, component: "Text", text });
const button = (id: string, text: string, extra: Record<string, unknown> = {}) => [
  { id, component: "Button", child: `${id}-label`, action: { event: { name: id } }, ...extra },
  label(`${id}-label`, text),
];

const COMPONENTS = [
  {
    id: "root",
    component: "Column",
    children: ["pair", "invoice", "wide", "weighted", "mixed", "gated", "plain", "nested"],
  },
  { id: "pair", component: "Row", children: ["remind", "archive"] },
  ...button("remind", "Send reminders"),
  ...button("archive", "Archive"),
  {
    id: "invoice",
    component: "Row",
    align: "center",
    justify: "spaceBetween",
    children: ["line", "pay"],
  },
  { id: "line", component: "Column", children: ["who", "total"] },
  label("who", "Almada Books"),
  label("total", "310 EUR"),
  ...button("pay", "Mark paid"),
  { id: "wide", component: "Row", children: ["huge"] },
  ...button("huge", WIDE_WORD),
  { id: "weighted", component: "Row", children: ["approve", "decline"] },
  ...button("approve", "Approve invoice", { weight: 1 }),
  ...button("decline", "Decline invoice", { weight: 2 }),
  { id: "mixed", component: "Row", children: ["note", "settle"] },
  label("note", "Invoice 1012 is overdue by nine days"),
  ...button("settle", "Pay now"),
  { id: "gated", component: "Row", children: ["send", "later"] },
  ...button("send", "Send reminders", {
    "@checks": [
      {
        condition: { "@call": "required", args: { value: { "@path": "/empty" } } },
        message: "Write the reminder text before sending anything at all.",
      },
    ],
  }),
  ...button("later", "Later"),
  { id: "plain", component: "Row", children: ["p1", "p2", "p3"] },
  label("p1", "alpha beta gamma delta"),
  label("p2", "epsilon zeta eta theta"),
  label("p3", "iota kappa lambda mu"),
  { id: "nested", component: "Row", children: ["column"] },
  { id: "column", component: "Column", children: ["inside"] },
  ...button("inside", "Inside a column"),
];

const DATA = { empty: "" };

const OPERATIONS = [
  { version: "1.0", createSurface: { surfaceId: "s1", catalogId: CATALOG_ID } },
  { version: "1.0", updateComponents: { surfaceId: "s1", components: COMPONENTS } },
  { version: "1.0", updateDataModel: { surfaceId: "s1", path: "/", value: DATA } },
];

interface Place {
  readonly host: HTMLElement;
  readonly frame: HTMLElement;
  /** The element of this component id, in the frame. */
  at(id: string): HTMLElement;
}

const labelOf = (place: Place, id: string) =>
  place.at(id).querySelector('[part~="a2ui-button-control"] [part~="a2ui-text"]') as HTMLElement;

/** Retune the host's width until the frame is `width` wide: the card's content container. */
function tune(place: Place, width: number): void {
  let host = place.host.getBoundingClientRect().width;
  for (let tries = 0; tries < 6; tries++) {
    const off = place.frame.getBoundingClientRect().width - width;
    if (Math.abs(off) < 0.01) {
      return;
    }
    host -= off;
    place.host.style.width = `${host}px`;
  }
  throw new Error(`the frame is ${place.frame.getBoundingClientRect().width}px, not ${width}`);
}

/** The words of an element's text that a line break cuts in two. */
function brokenWords(element: HTMLElement): string[] {
  const broken: string[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    for (const word of (node.textContent ?? "").matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      if (range.getClientRects().length > 1) {
        broken.push(word[0]);
      }
    }
  }
  return broken;
}

function inside(place: Place, element: HTMLElement): boolean {
  const card = place.frame.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  return box.left >= card.left - 0.5 && box.right <= card.right + 0.5;
}

const flexWrap = (element: HTMLElement) => getComputedStyle(element).flexWrap;
const top = (element: Element) => Math.round(element.getBoundingClientRect().top);

function suite(name: string, mount: () => Promise<Place>): void {
  describe(`${name}: buttons in a Row`, () => {
    let place: Place;
    beforeEach(async () => {
      place = await mount();
    });

    it.each(WIDTHS)(
      "breaks no word of the three labels at %ipx and keeps the buttons in",
      (width) => {
        tune(place, width);
        for (const id of ["remind", "archive", "pay"]) {
          expect(brokenWords(labelOf(place, id)), `${id} at ${width}`).toEqual([]);
          expect(inside(place, place.at(id)), `${id} inside at ${width}`).toBe(true);
          expect(inside(place, labelOf(place, id)), `${id} label inside at ${width}`).toBe(true);
        }
      },
    );

    it("wraps a Row that holds a button onto another line when they do not fit", () => {
      tune(place, 170);
      expect(flexWrap(place.at("pair"))).toBe("wrap");
      expect(top(place.at("archive"))).toBeGreaterThan(top(place.at("remind")));
      tune(place, 400);
      expect(top(place.at("archive"))).toBe(top(place.at("remind")));
    });

    it.each(WIDTHS)("keeps a label of one word wider than the card inside it at %ipx", (width) => {
      tune(place, width);
      expect(inside(place, place.at("huge"))).toBe(true);
      expect(inside(place, labelOf(place, "huge"))).toBe(true);
      expect(place.at("huge").getBoundingClientRect().width).toBeLessThanOrEqual(width + 0.5);
    });

    it.each(WIDTHS)("never sizes a button under its longest word at %ipx", (width) => {
      tune(place, width);
      const words = (id: string) => (place.at(id).textContent ?? "").split(/\s+/);
      for (const id of ["remind", "archive", "pay"]) {
        const box = labelOf(place, id).getBoundingClientRect();
        const probe = document.createElement("span");
        probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font:inherit";
        labelOf(place, id).append(probe);
        const longest = Math.max(
          ...words(id).map((word) => {
            probe.textContent = word;
            return probe.getBoundingClientRect().width;
          }),
        );
        probe.remove();
        expect(box.width, id).toBeGreaterThanOrEqual(longest - 0.5);
      }
    });

    it.each(WIDTHS)("lays out weighted buttons and a Text beside a button at %ipx", (width) => {
      tune(place, width);
      for (const id of ["approve", "decline", "settle"]) {
        expect(brokenWords(labelOf(place, id)), `${id} at ${width}`).toEqual([]);
        expect(inside(place, place.at(id)), `${id} inside at ${width}`).toBe(true);
      }
      expect(brokenWords(place.at("note"))).toEqual([]);
      expect(inside(place, place.at("note"))).toBe(true);
    });

    it.each(WIDTHS)(
      "keeps a button with a message line, and its neighbour, whole at %ipx",
      (width) => {
        tune(place, width);
        const message = place
          .at("send")
          .querySelector('[part~="a2ui-button-message"]') as HTMLElement;
        expect(message.hidden).toBe(false);
        for (const id of ["send", "later"]) {
          expect(brokenWords(labelOf(place, id)), `${id} at ${width}`).toEqual([]);
          expect(inside(place, place.at(id)), `${id} inside at ${width}`).toBe(true);
        }
        expect(inside(place, message)).toBe(true);
      },
    );

    it("shares a line by weight when the weighted buttons fit on it", () => {
      tune(place, 400);
      const approve = place.at("approve").getBoundingClientRect();
      const decline = place.at("decline").getBoundingClientRect();
      expect(top(place.at("approve"))).toBe(top(place.at("decline")));
      expect(decline.width).toBeGreaterThan(approve.width);
      expect(decline.right).toBeCloseTo(place.frame.getBoundingClientRect().right, 0);
    });

    it("leaves the Row of a button and a Text, and the label's own wrapping, as the rules say", () => {
      tune(place, 240);
      expect(flexWrap(place.at("mixed"))).toBe("wrap");
      expect(getComputedStyle(labelOf(place, "pay")).overflowWrap).toBe("break-word");
      expect(getComputedStyle(place.at("note")).overflowWrap).toBe("anywhere");
      expect(getComputedStyle(labelOf(place, "inside")).overflowWrap).toBe("anywhere");
    });

    it.each(WIDTHS)("leaves a Row without a button as it was at %ipx", (width) => {
      tune(place, width);
      for (const id of ["plain", "nested", "line"]) {
        expect(flexWrap(place.at(id)), id).toBe("nowrap");
      }
      const row = place.at("plain");
      const children = [...row.children] as HTMLElement[];
      expect(new Set(children.map(top)).size).toBe(1);
      const gap = Number.parseFloat(getComputedStyle(row).columnGap);
      const total = children.reduce((sum, each) => sum + each.getBoundingClientRect().width, 0);
      expect(total + gap * (children.length - 1)).toBeCloseTo(width, 0);
      for (const child of children) {
        expect(getComputedStyle(child).overflowWrap).toBe("anywhere");
        expect(getComputedStyle(child).minWidth).toBe("0px");
      }
      expect(getComputedStyle(place.at("inside")).minWidth).toBe("0px");
      expect(getComputedStyle(labelOf(place, "inside")).overflowWrap).toBe("anywhere");
    });
  });
}

describe("a Row of buttons in a real engine", () => {
  beforeAll(() => {
    defineChat();
    defineWidgets();
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  suite("a chat's drawn surface", async () => {
    const handle = makeFakeAgent({
      script: (emit: Emit) => {
        emit.runStart();
        emit.activity("a2ui-surface", { a2ui_operations: OPERATIONS }, "a2ui-surface-1");
        emit.runEnd();
      },
    });
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/agent/");
    chat.setAttribute("placement", "embedded");
    chat.style.cssText = "width: 400px; height: 900px";
    chat.agentFactory = () => handle.agent;
    registerA2ui(chat);
    document.body.append(chat);
    void chat.sendMessage("the buttons");
    const selector = '[part~="a2ui-surface"]';
    await vi.waitUntil(() => chat.shadowRoot?.querySelector(`${selector} [data-a2ui-id="pay"]`));
    const frame = chat.shadowRoot?.querySelector(selector) as HTMLElement;
    return {
      host: chat,
      frame,
      at: (id) => frame.querySelector(`[data-a2ui-id="${id}"]`) as HTMLElement,
    };
  });

  suite("an ag-ui-widget", async () => {
    const body = {
      id: "1",
      title: "Buttons",
      scope: "personal",
      mode: "live",
      pinned: false,
      catalogId: HOST_ID,
      operations: [
        {
          version: "1.0",
          createSurface: {
            surfaceId: "s1",
            catalogId: HOST_ID,
            components: COMPONENTS,
            dataModel: DATA,
          },
        },
      ],
      paths: [],
      actions: [],
      minRefreshSeconds: 0,
    };
    vi.stubGlobal("fetch", async () => {
      const reply = (answer: unknown) =>
        new Response(JSON.stringify(answer), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      return reply(body);
    });
    const widget = document.createElement(WIDGET_TAG) as AgUiWidget;
    widget.setAttribute("data-widgets-url", BASE);
    widget.setAttribute("widget-id", "1");
    widget.style.width = "400px";
    widget.catalog = { catalogId: HOST_ID, components: {}, renderers: {} };
    document.body.append(widget);
    const frame = () =>
      widget.shadowRoot?.querySelector('[part~="a2ui-surface"]') as HTMLElement | null;
    await vi.waitUntil(() => frame()?.querySelector('[data-a2ui-id="pay"]'));
    const drawn = frame() as HTMLElement;
    return {
      host: widget,
      frame: drawn,
      at: (id) => drawn.querySelector(`[data-a2ui-id="${id}"]`) as HTMLElement,
    };
  });
});
