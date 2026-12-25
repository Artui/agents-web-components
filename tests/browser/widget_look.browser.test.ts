import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type AgUiWidget, defineWidgets, WIDGET_TAG } from "../../src/widget.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * The widget's card in a real engine: the Pin button's layout in both states, its icon as a part, and
 * what the card's line-breaking does to a surface drawn inside it. Each width is the host element's.
 */
const BASE = "/agent/widgets/";
const CATALOG_ID =
  "https://raw.githubusercontent.com/Artui/agents-web-components/main/a2ui/v1/catalog.json";
const HOST_ID = "https://example.test/catalogs/look/v1";
const LONG_WORD = "Supercalifragilisticexpialidociousextraordinarilyunbreakable";
const AMOUNTS = ["12,345.67", "98,765.43", "11,222.33", "44,555.66", "77,888.99"];

function body(title: string, components: unknown[], extra: Record<string, unknown> = {}) {
  return {
    id: "1",
    title,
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
          components,
          dataModel: { empty: "" },
        },
      },
    ],
    paths: [],
    actions: [],
    minRefreshSeconds: 0,
    ...extra,
  };
}

function answer(status: number, content: unknown): Response {
  return new Response(JSON.stringify(content), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const part = (element: AgUiWidget, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;

async function mount(
  content: unknown,
  width = "320px",
  parent: HTMLElement = document.body,
  prepare: (element: AgUiWidget) => void = () => undefined,
): Promise<AgUiWidget> {
  vi.stubGlobal("fetch", async () =>
    content === null ? answer(404, { detail: "none" }) : answer(200, content),
  );
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", BASE);
  element.setAttribute("widget-id", "1");
  element.style.width = width;
  element.catalog = { catalogId: HOST_ID, components: {}, renderers: {} };
  prepare(element);
  parent.append(element);
  await vi.waitFor(() => {
    const drawn = element.shadowRoot?.querySelector('[part~="a2ui-surface"]') !== null;
    const failed = !part(element, "retry").hidden;
    expect(content === null ? failed : drawn && part(element, "title").textContent !== "").toBe(
      true,
    );
  });
  return element;
}

const PLAIN = [{ id: "root", component: "Text", text: "Hello" }];

beforeEach(() => {
  defineWidgets();
  defineChat();
});

const MASK = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 2 2'><circle cx='1' cy='1' r='1'/></svg>")`;

/** A rule of the page's own, gone with the body after each test. */
function pageRules(css: string): void {
  const sheet = document.createElement("style");
  sheet.textContent = css;
  document.body.append(sheet);
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
});

/** The box of what a path draws: its sampled points on the screen, as a tilted pin's own box is wider. */
function drawnBox(path: SVGGeometryElement): {
  left: number;
  right: number;
  top: number;
  bottom: number;
} {
  const matrix = path.getScreenCTM() as DOMMatrix;
  const points = Array.from({ length: 400 }, (_, at) =>
    path.getPointAtLength((path.getTotalLength() * at) / 399),
  ).map((point) => point.matrixTransform(matrix));
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

/** Where the pin's drawn shape and its label sit, in the button's own frame. */
function pinLook(element: AgUiWidget) {
  const pin = part(element, "pin");
  const label = pin.querySelector("span:last-child") as HTMLElement;
  const shape = drawnBox(pin.querySelector("svg path") as SVGGeometryElement);
  const button = pin.getBoundingClientRect();
  const text = label.getBoundingClientRect();
  const rtl = getComputedStyle(pin).direction === "rtl";
  const middle = (box: { top: number; bottom: number }) => (box.top + box.bottom) / 2;
  return {
    button,
    pin,
    iconMiddle: middle(shape),
    textMiddle: middle(text),
    buttonMiddle: middle(button),
    before: rtl ? button.right - shape.right : shape.left - button.left,
    after: rtl ? text.left - button.left : button.right - text.right,
  };
}

describe("the Pin button's layout", () => {
  describe.each(["ltr", "rtl"])("in a %s page", (direction) => {
    it.each([true, false])(
      "centres the drawn pin on its text and leaves as much room before the icon as after the text (pinned: %s)",
      async (pinned) => {
        const holder = document.createElement("div");
        holder.dir = direction;
        document.body.append(holder);
        const element = await mount(body("Open invoices", PLAIN, { pinned }), "320px", holder);
        const look = pinLook(element);
        expect(look.pin.getAttribute("aria-pressed")).toBe(String(pinned));
        expect(Math.abs(look.iconMiddle - look.textMiddle)).toBeLessThanOrEqual(1);
        expect(Math.abs(look.before - look.after)).toBeLessThanOrEqual(1);
      },
    );
  });

  it("keeps the button the same size whether it is pinned or not", async () => {
    const element = await mount(body("Open invoices", PLAIN, { pinned: false }));
    const pin = part(element, "pin");
    const size = () => [pin.offsetWidth, pin.offsetHeight];
    const off = size();
    pin.setAttribute("aria-pressed", "true");
    expect(size()).toEqual(off);
    expect(off[0]).toBeGreaterThan(40);
    expect(off[1]).toBeGreaterThan(15);
  });

  it.each(["light", "dark"])(
    "keeps a long label's button in the card and the icon in its middle (%s)",
    async (theme) => {
      document.documentElement.style.colorScheme = theme;
      const label = "Épingler cette visualisation à votre tableau de bord personnel";
      const element = await mount(body("Open invoices", PLAIN), "240px", document.body, (each) => {
        each.strings = { pin: label };
      });
      const { button, iconMiddle, buttonMiddle } = pinLook(element);
      const card = part(element, "widget").getBoundingClientRect();
      expect(button.right).toBeLessThanOrEqual(card.right);
      expect(button.left).toBeGreaterThanOrEqual(card.left);
      expect(Math.abs(iconMiddle - buttonMiddle)).toBeLessThanOrEqual(1);
    },
  );

  it("stays hidden on a card with nothing to pin", async () => {
    const element = await mount(null);
    const pin = part(element, "pin");
    expect(pin.hidden).toBe(true);
    expect(getComputedStyle(pin).display).toBe("none");
    expect(pin.getBoundingClientRect().height).toBe(0);
  });
});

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

/** A table a host draws, as a host component would, with an amount in every column. */
function hostTable(): HTMLTableElement {
  const table = document.createElement("table");
  table.style.width = "100%";
  const head = AMOUNTS.map((_, at) => `<th>Q${at + 1}</th>`).join("");
  const cells = AMOUNTS.map((amount) => `<td>${amount}</td>`).join("");
  table.innerHTML = `<tr>${head}</tr><tr>${cells}</tr><tr>${cells}</tr>`;
  return table;
}

describe("the card's line-breaking", () => {
  it("lets a table a host draws keep its amounts whole and scroll sideways in a narrow widget", async () => {
    const element = await mount(body("Open invoices", PLAIN), "260px");
    const surface = part(element, "surface");
    surface.append(hostTable());
    expect(brokenWords(surface)).toEqual([]);
    expect(getComputedStyle(surface).overflowWrap).toBe("normal");
    expect(surface.scrollWidth).toBeGreaterThan(surface.clientWidth);
    expect(surface.getBoundingClientRect().right).toBeLessThanOrEqual(
      part(element, "widget").getBoundingClientRect().right,
    );
  });

  it("does the same for a table in a chat's surface, which inherits no break-anywhere", async () => {
    const handle = makeFakeAgent({
      script: (emit: Emit) => {
        emit.runStart();
        emit.activity(
          "a2ui-surface",
          {
            a2ui_operations: [
              { version: "1.0", createSurface: { surfaceId: "s1", catalogId: CATALOG_ID } },
              { version: "1.0", updateComponents: { surfaceId: "s1", components: PLAIN } },
            ],
          },
          "a2ui-surface-1",
        );
        emit.runEnd();
      },
    });
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/agent/");
    chat.setAttribute("placement", "embedded");
    chat.style.cssText = "width: 300px; height: 600px";
    chat.agentFactory = () => handle.agent;
    registerA2ui(chat);
    document.body.append(chat);
    void chat.sendMessage("the table");
    const selector = '[part~="a2ui-surface"]';
    await vi.waitUntil(() => chat.shadowRoot?.querySelector(selector));
    const frame = chat.shadowRoot?.querySelector(selector) as HTMLElement;
    frame.append(hostTable());
    expect(getComputedStyle(frame).overflowWrap).not.toBe("anywhere");
    expect(brokenWords(frame)).toEqual([]);
  });

  it("still breaks a long word in the title, the saved line and a Text inside the card", async () => {
    const text = { id: "root", component: "Text", text: LONG_WORD };
    const element = await mount(
      body(LONG_WORD, [text], { scope: "shared", savedBy: LONG_WORD, mode: "snapshot" }),
      "240px",
    );
    const card = part(element, "widget");
    for (const name of ["title"]) {
      const box = part(element, name);
      expect(getComputedStyle(box).overflowWrap, name).toBe("anywhere");
      expect(box.getBoundingClientRect().right, name).toBeLessThanOrEqual(
        card.getBoundingClientRect().right,
      );
      expect(box.getBoundingClientRect().height, name).toBeGreaterThan(25);
    }
    expect(getComputedStyle(part(element, "saved")).overflowWrap).toBe("anywhere");
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  });

  it("still breaks one long word in every basic component that draws text", async () => {
    const components = [
      {
        id: "root",
        component: "Column",
        children: ["text", "button", "gated", "check", "picker", "field"],
      },
      { id: "text", component: "Text", text: LONG_WORD },
      { id: "button", component: "Button", child: "label", action: { event: { name: "go" } } },
      { id: "label", component: "Text", text: LONG_WORD },
      {
        id: "gated",
        component: "Button",
        child: "label",
        action: { event: { name: "go" } },
        "@checks": [
          {
            condition: { "@call": "required", args: { value: { "@path": "/empty" } } },
            message: LONG_WORD,
          },
        ],
      },
      { id: "check", component: "CheckBox", label: LONG_WORD, value: false },
      {
        id: "picker",
        component: "ChoicePicker",
        label: LONG_WORD,
        variant: "multipleSelection",
        options: [{ label: LONG_WORD, value: "a" }],
        value: [],
      },
      { id: "field", component: "TextField", label: LONG_WORD, value: "" },
    ];
    const element = await mount(body("Words", components), "260px");
    const surface = part(element, "surface");
    const edge = surface.getBoundingClientRect().right;
    const texts = [
      '[data-a2ui-id="text"]',
      '[data-a2ui-id="button"] [part~="a2ui-button-control"]',
      '[data-a2ui-id="gated"] [part~="a2ui-button-message"]',
      '[part="a2ui-check-box-text"]',
      '[part="a2ui-choice-picker-label"]',
      '[part="a2ui-choice-picker-option-text"]',
      '[part~="a2ui-text-field-label"]',
    ];
    for (const selector of texts) {
      const found = surface.querySelector<HTMLElement>(selector);
      expect(found, selector).not.toBeNull();
      expect((found as HTMLElement).getBoundingClientRect().right, selector).toBeLessThanOrEqual(
        edge + 0.5,
      );
      expect((found as HTMLElement).getBoundingClientRect().height, selector).toBeGreaterThan(20);
    }
    expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth);
  });
});

describe("the Pin button's icon", () => {
  const holder = (element: AgUiWidget) =>
    part(element, "pin").querySelector('[part~="pin-icon"]') as HTMLElement;
  const paint = (element: AgUiWidget) => getComputedStyle(holder(element)).backgroundColor;

  it.each([true, false])(
    "takes a page's ::part() rule, which swaps it for a mask (pinned: %s)",
    async (pinned) => {
      pageRules(`${WIDGET_TAG}::part(pin-icon) {
        width: 20px;
        fill: none;
        stroke: none;
        background-color: rgb(1, 2, 3);
        mask: ${MASK} center / contain no-repeat;
      }`);
      const element = await mount(body("Open invoices", PLAIN, { pinned }));
      expect(holder(element)).not.toBeNull();
      expect(paint(element)).toBe("rgb(1, 2, 3)");
      expect(getComputedStyle(holder(element)).maskImage).toContain("data:image/svg");
      expect(holder(element).getBoundingClientRect().width).toBe(20);
      const { fill, stroke } = getComputedStyle(holder(element).querySelector("svg") as SVGElement);
      expect([fill, stroke]).toEqual(["none", "none"]);
    },
  );

  it("tells pinned from unpinned by its part name", async () => {
    pageRules(`
      ${WIDGET_TAG}::part(pin-icon) { background-color: rgb(1, 2, 3); }
      ${WIDGET_TAG}::part(pin-icon-pinned) { background-color: rgb(4, 5, 6); }
    `);
    const element = await mount(body("Open invoices", PLAIN, { pinned: false }));
    expect(holder(element)).not.toBeNull();
    expect(paint(element)).toBe("rgb(1, 2, 3)");
    vi.stubGlobal("fetch", async () => new Response(null, { status: 204 }));
    await userEvent.click(part(element, "pin"));
    expect(paint(element)).toBe("rgb(4, 5, 6)");
    await userEvent.click(part(element, "pin"));
    expect(paint(element)).toBe("rgb(1, 2, 3)");
  });

  it.each([true, false])(
    "draws with no page rule at its own size, shape and ink (pinned: %s)",
    async (pinned) => {
      const element = await mount(body("Open invoices", PLAIN, { pinned }));
      const pin = part(element, "pin");
      const icon = pin.querySelector("svg") as SVGElement;
      const style = getComputedStyle(icon);
      const em = Number.parseFloat(style.fontSize);
      const ink = getComputedStyle(pin).color;
      expect([style.fill, style.stroke, style.strokeWidth, style.overflow]).toEqual([
        pinned ? ink : "none",
        ink,
        "2px",
        "visible",
      ]);
      expect(style.rotate).toBe(pinned ? "none" : "45deg");
      expect(style.translate === "none").toBe(pinned);
      expect(Number.parseFloat(style.width)).toBeCloseTo(0.642 * em, 1);
      expect(Number.parseFloat(style.height)).toBeCloseTo(1.1 * em, 1);
    },
  );

  it("is left out of the button's name, whatever a page draws in it", async () => {
    pageRules(`${WIDGET_TAG}::part(pin-icon)::before { content: "star"; }`);
    const element = await mount(body("Open invoices", PLAIN));
    expect(page.getByRole("button", { name: "Pin", exact: true }).element()).toBe(
      part(element, "pin"),
    );
  });
});
