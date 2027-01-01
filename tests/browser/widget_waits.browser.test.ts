import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import { type AgUiAnswer, defineAnswer } from "../../src/answer.js";
import { ANSWER_TAG } from "../../src/constants.js";
import {
  type AgUiWidget,
  type AgUiWidgets,
  chartComponent,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";

/**
 * What a saved widget, their list and an answer show while they wait: where the lines stand, and
 * that none of it is on paper, neither on a widget's own nor where the whole page is printed.
 */

const BASE = "/agent/widgets/";
const CATALOG_ID = "https://waits.test/catalog";
const PAPER = "ag-ui-print";
const PREPARING = "Preparing to print...";

type Body = Record<string, unknown>;

const row = (id: string): Body => ({
  id,
  title: `Report ${id}`,
  scope: "personal",
  mode: "live",
  pinned: true,
});
const detail = (id: string): Body => ({
  ...row(id),
  catalogId: CATALOG_ID,
  operations: [
    {
      version: "1.0",
      createSurface: {
        surfaceId: "s",
        catalogId: CATALOG_ID,
        components: [
          { id: "root", component: "Column", children: ["count", "photo"] },
          { id: "count", component: "Text", text: { "@path": "/count" } },
          {
            id: "photo",
            component: "Image",
            url: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
          },
        ],
        dataModel: { count: 1 },
      },
    },
  ],
  paths: [{ path: "/count", binding: "bound" }],
  actions: [],
  minRefreshSeconds: 0,
});

let routes: Record<string, () => unknown>;
/** What the page shows of the wait as each dialog opens. */
let opened: { busy: string | null; line: string; paper: string }[];
let watched: { button: HTMLElement; line: HTMLElement } | null;
/** Lets the images that hold a print back arrive. */
let arrive: () => void;

function part(element: Element, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}
const spinner = (within: ParentNode) => within.querySelector<HTMLElement>('[part="spinner"]');
const settled = () => new Promise((resolve) => setTimeout(resolve));
const media = (name: "print" | "") => cdp().send("Emulation.setEmulatedMedia", { media: name });
const shows = (element: Element) => getComputedStyle(element).display !== "none";
const paperText = () =>
  [...document.querySelectorAll(PAPER)].map((each) => each.shadowRoot?.textContent).join("|");

function place<T extends HTMLElement>(tag: string, attributes: Record<string, string>): T {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  if (tag !== ANSWER_TAG) {
    Object.assign(element, { catalog: { ...chartComponent(), catalogId: CATALOG_ID } });
  }
  document.body.append(element);
  return element as T;
}

async function widget(): Promise<AgUiWidget> {
  const element = place<AgUiWidget>(WIDGET_TAG, { "data-widgets-url": BASE, "widget-id": "1" });
  await vi.waitFor(() => expect(part(element, "surface").textContent).toContain("8"));
  await settled();
  return element;
}

beforeEach(() => {
  defineWidgets();
  defineAnswer();
  routes = {};
  opened = [];
  watched = null;
  vi.stubGlobal("print", () => {
    opened.push({
      busy: watched?.button.getAttribute("aria-busy") ?? null,
      line: watched?.line.textContent ?? "",
      paper: paperText(),
    });
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = url.startsWith(BASE) ? url.slice(BASE.length) : url;
    const route = `${init.method} ${path}`;
    const usual = () =>
      path === "" || path.startsWith("?")
        ? { widgets: [row("1"), row("2")] }
        : path.endsWith("refresh/")
          ? { paths: [{ path: "/count", status: "ok", value: 8 }] }
          : detail(path.slice(0, -1));
    const answer = await (routes[route] ?? usual)();
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer));
  });
});

afterEach(async () => {
  vi.useRealTimers();
  document.body.replaceChildren();
  window.dispatchEvent(new Event("afterprint"));
  await settled();
  await media("");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Hold the images of every surface back until {@link arrive} is called. */
function holdImages(): void {
  const come = new Promise<void>((resolve) => (arrive = resolve));
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
  vi.spyOn(HTMLImageElement.prototype, "decode").mockReturnValue(come);
}

describe.each([
  ["a widget's Print", "print", "print-status"],
  ["a list's Print all", "widgets-print", "widgets-print-status"],
])("%s that waits for an image", (_, name, status) => {
  async function mount(): Promise<HTMLElement> {
    const element =
      name === "print"
        ? await widget()
        : place<AgUiWidgets>(WIDGETS_TAG, { "data-widgets-url": BASE });
    await vi.waitFor(() => {
      const cards = [...(element.shadowRoot?.querySelectorAll(WIDGET_TAG) ?? [])];
      expect(cards.length === 2 || name === "print").toBe(true);
      for (const card of cards) {
        expect(part(card, "surface").textContent).toContain("8");
      }
    });
    await settled();
    watched = { button: part(element, name), line: part(element, status) };
    return element;
  }

  it("is busy at once at its own width, says so, and is itself again as the dialog opens", async () => {
    const element = await mount();
    holdImages();
    const [button, line] = [part(element, name), part(element, status)];
    const [width, label] = [button.offsetWidth, button.textContent];
    button.focus();
    button.click();
    expect([button.getAttribute("aria-busy"), line.textContent]).toEqual(["true", ""]);
    expect(spinner(button)).not.toBeNull();
    expect([button.offsetWidth, getComputedStyle(button).opacity]).toEqual([width, "1"]);
    await vi.waitFor(() => expect(line.textContent).toBe(PREPARING));
    expect([spinner(line) !== null, shows(line), line.offsetHeight > 0]).toEqual([
      true,
      true,
      true,
    ]);
    expect(element.shadowRoot?.activeElement).toBe(button);
    // A second press asks for nothing.
    button.click();
    expect(opened).toEqual([]);
    arrive();
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    expect([opened[0]?.busy, opened[0]?.line]).toEqual(["false", ""]);
    expect(opened[0]?.paper).toContain("Report 1");
    expect(opened[0]?.paper).not.toContain(PREPARING);
    expect([button.textContent, spinner(button)]).toEqual([label, null]);
  });

  it("can be pressed again after a print that was cancelled, and after one that failed", async () => {
    const element = await mount();
    holdImages();
    const button = part(element, name);
    button.click();
    arrive();
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    window.dispatchEvent(new Event("afterprint"));
    await settled();
    expect([button.getAttribute("aria-disabled"), paperText()]).toEqual(["false", ""]);

    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const print = vi.fn(() => {
      throw new Error("no dialogs here");
    });
    vi.stubGlobal("print", print);
    button.click();
    expect(button.getAttribute("aria-busy")).toBe("true");
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    await settled();
    expect([button.getAttribute("aria-busy"), part(element, status).textContent]).toEqual([
      "false",
      "",
    ]);
    button.click();
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(2));
  });

  it("keeps its spinner and its line in new words that come meanwhile", async () => {
    const element = (await mount()) as AgUiWidget | AgUiWidgets;
    holdImages();
    const [button, line] = [part(element, name), part(element, status)];
    button.click();
    await vi.waitFor(() => expect(line.textContent).toBe(PREPARING));
    element.strings = { print: "Imprimir", printAll: "Imprimir", printPreparing: "A preparar" };
    expect([button.textContent, spinner(button) !== null]).toEqual(["Imprimir", true]);
    await vi.waitFor(() => expect(line.textContent).toBe("A preparar"));
    arrive();
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    expect(spinner(button)).toBeNull();
  });

  it("shows nothing of it where the page itself is printed meanwhile", async () => {
    const element = await mount();
    holdImages();
    const [button, line] = [part(element, name), part(element, status)];
    button.click();
    await vi.waitFor(() => expect(line.textContent).toBe(PREPARING));
    await media("print");
    expect([shows(line), shows(spinner(button) as HTMLElement)]).toEqual([false, false]);
    arrive();
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    // On its own paper there is the paper alone, and the element is not laid out at all.
    expect(element.getClientRects()).toHaveLength(0);
    for (const sheet of document.querySelectorAll(PAPER)) {
      expect(sheet.shadowRoot?.querySelector('.print-wait, [part="spinner"], button')).toBeNull();
    }
  });
});

describe("the room of a line that comes late", () => {
  it("is there from the start on a widget, and the line stands in it", async () => {
    routes["GET 1/"] = () => new Promise(() => {});
    const element = place<AgUiWidget>(WIDGET_TAG, { "data-widgets-url": BASE, "widget-id": "1" });
    await settled();
    expect(part(element, "status").textContent).toBe("");
    const height = element.offsetHeight;
    await vi.waitFor(() => expect(part(element, "status").textContent).toContain("Loading"));
    expect(element.offsetHeight).toBe(height);
  });

  it("is there from the start on a list", async () => {
    routes["GET ?pinned=true"] = () => new Promise(() => {});
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const list = place<AgUiWidgets>(WIDGETS_TAG, { "data-widgets-url": BASE });
    await settled();
    const height = list.offsetHeight;
    await vi.waitFor(() => expect(part(list, "widgets-status").textContent).toContain("Loading"));
    expect(list.offsetHeight).toBe(height);
  });

  it("is there from the start on an answer, and its ring and Try again are not printed", async () => {
    let come: (response: Response) => void = () => undefined;
    vi.stubGlobal("fetch", () => new Promise((resolve) => (come = resolve)));
    const answer = place<AgUiAnswer>(ANSWER_TAG, {
      src: "/a/",
      skill: "s",
      subject: "1",
      open: "",
    });
    await settled();
    const [panel, status] = [part(answer, "panel"), part(answer, "status")];
    const height = panel.offsetHeight;
    await vi.waitFor(() => expect(status.textContent).toBe("Loading the answer..."));
    expect(panel.offsetHeight).toBe(height);
    await media("print");
    expect(shows(spinner(status) as HTMLElement)).toBe(false);
    await media("");
    come(new Response("{}", { status: 500 }));
    await vi.waitFor(() => expect(answer.state).toBe("failed"));
    const retry = part(answer, "retry");
    expect(shows(retry)).toBe(true);
    expect(retry.getBoundingClientRect().right).toBeLessThan(panel.getBoundingClientRect().right);
    await media("print");
    expect(shows(retry)).toBe(false);
  });
});
