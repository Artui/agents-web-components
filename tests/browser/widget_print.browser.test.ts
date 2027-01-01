import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { printOnPaper } from "../../src/widget/print_on_paper.js";
import { WIDGET_STYLES } from "../../src/widget/widget_styles.js";
import {
  type AgUiWidget,
  type AgUiWidgets,
  chartComponent,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";

/**
 * Printing a widget in a real engine: what goes onto the paper and how it looks
 * there, and that the card and the page are as they were once it is over. What a
 * PDF then holds is `tests/print_widget_pdf.test.ts`, which needs a page of its own.
 */

type Body = Record<string, unknown>;

const BASE = "/agent/widgets/";
const CATALOG_ID = "https://print.test/catalog";
const PAPER = "ag-ui-print";

/** A component that keeps its value in a property and draws it in a tree of its own, with a box that scrolls. */
class FedGauge extends HTMLElement {
  given: unknown = null;
  connected = 0;
  connectedCallback(): void {
    this.connected += 1;
    if (this.shadowRoot === null) {
      const box = document.createElement("div");
      box.style.cssText = "height: 40px; width: 80px; overflow: auto";
      const field = document.createElement("input");
      const tall = document.createElement("div");
      tall.style.height = "400px";
      tall.textContent = `Fed ${this.given}`;
      box.append(field, tall);
      this.attachShadow({ mode: "open" }).append(box);
    }
  }
}

const text = (id: string, value: unknown) => ({ id, component: "Text", text: value });
const COMPONENTS: Body[] = [
  text("count", { "@path": "/count" }),
  { id: "field", component: "TextField", label: "Remark", value: { "@path": "/remark" } },
  { id: "long", component: "TextField", variant: "longText", value: { "@path": "/essay" } },
  { id: "secret", component: "TextField", variant: "obscured", value: { "@path": "/secret" } },
  {
    id: "pick",
    component: "ChoicePicker",
    filterable: true,
    options: ["Red", "Green"].map((value) => ({ value, label: value })),
    value: { "@path": "/picked" },
  },
  { id: "gauge", component: "Gauge" },
  { id: "pay", component: "Button", child: "pay-label", action: { event: { name: "pay" } } },
  text("pay-label", "Pay now"),
];

let sent: { route: string; body: unknown }[];
let routes: Record<string, () => unknown>;
/** Everything a print is waiting on: each call of the dialog, none of which says that it is over. */
let dialogs: number;

function detail(id: string, components = COMPONENTS, change: Body = {}): Body {
  const children = components.map((each) => each["id"]).filter((each) => each !== "pay-label");
  return {
    id,
    title: `Report ${id}`,
    scope: "personal",
    mode: "live",
    pinned: false,
    catalogId: CATALOG_ID,
    operations: [
      {
        version: "1.0",
        createSurface: {
          surfaceId: "s",
          catalogId: CATALOG_ID,
          components: [{ id: "root", component: "Column", children }, ...components],
          dataModel: { count: 1, remark: "", essay: "One\nTwo", secret: "hush", picked: ["Red"] },
        },
      },
    ],
    paths: [{ path: "/count", binding: "bound" }],
    actions: [{ name: "pay", binding: "bound" }],
    minRefreshSeconds: 0,
    ...change,
  };
}

const read = (count: number) => ({ paths: [{ path: "/count", status: "ok", value: count }] });
const refused = (status: number) => new Response("{}", { status });

function catalog() {
  const { components, renderers } = chartComponent();
  return {
    catalogId: CATALOG_ID,
    components: { ...components, Gauge: { properties: {} } },
    renderers: {
      ...renderers,
      Gauge: () => Object.assign(document.createElement("fed-gauge"), { given: 42 }),
    },
  };
}

function part(element: Element, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}
const component = (element: AgUiWidget, id: string) =>
  part(element, "surface")?.querySelector(`[data-a2ui-id="${id}"]`) as HTMLElement;
const field = (element: AgUiWidget, id: string) =>
  component(element, id).querySelector("[data-a2ui-control]") as HTMLInputElement;
const gauge = (within: ParentNode) => within.querySelector("fed-gauge") as FedGauge;

const paper = () => document.querySelector<HTMLElement>(PAPER);
const onPaper = (selector: string) =>
  (paper()?.shadowRoot?.querySelector(selector) ?? null) as HTMLElement;
/** Whether the card has its surface, and nothing of a print is left on the page. */
const isBack = (element: AgUiWidget) =>
  part(element, "surface") !== null && paper() === null && document.adoptedStyleSheets.length === 0;
const say = (type: string) => window.dispatchEvent(new Event(type));
const settled = () => new Promise((resolve) => setTimeout(resolve));

async function mount(id = "1", parent: ParentNode = document.body): Promise<AgUiWidget> {
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", BASE);
  element.setAttribute("widget-id", id);
  element.catalog = catalog();
  const ready = new Promise((resolve) =>
    element.addEventListener("ag-ui-widget-refreshed", resolve, { once: true }),
  );
  parent.append(element);
  await ready;
  return element;
}

/** Use the print rules on screen, to read what they come to. */
const media = (name: "print" | "") => cdp().send("Emulation.setEmulatedMedia", { media: name });

beforeEach(() => {
  defineWidgets();
  if (customElements.get("fed-gauge") === undefined) {
    customElements.define("fed-gauge", FedGauge);
  }
  sent = [];
  dialogs = 0;
  routes = {
    "GET 1/": () => detail("1"),
    "GET 2/": () => detail("2"),
    "POST 1/refresh/": () => read(8),
    "POST 2/refresh/": () => read(8),
  };
  vi.stubGlobal("print", () => {
    dialogs += 1;
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url.slice(BASE.length)}`;
    sent.push({ route, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const answer = await routes[route]?.();
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer));
  });
  document.title = "The page";
});

afterEach(async () => {
  vi.useRealTimers();
  document.body.replaceChildren();
  say("afterprint");
  await settled();
  document.documentElement.removeAttribute("style");
  await media("");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("printing a widget", () => {
  it("gives back the card with what was typed, a component's own data, its buttons and the page's title", async () => {
    const element = await mount();
    await userEvent.fill(field(element, "field"), "Typed by hand");
    const own = gauge(part(element, "surface"));
    await userEvent.click(part(element, "print"));

    expect(dialogs).toBe(1);
    expect(document.title).toBe("Report 1");
    expect(part(element, "surface")).toBeNull();
    expect(onPaper(".surface fed-gauge")).toBe(own);
    expect(own.shadowRoot?.textContent).toBe("Fed 42");
    expect(paper()?.parentElement).toBe(document.body);

    say("afterprint");
    await settled();
    expect(isBack(element)).toBe(true);
    expect(document.title).toBe("The page");
    expect(field(element, "field").value).toBe("Typed by hand");
    expect(gauge(part(element, "surface"))).toBe(own);
    expect([own.given, own.connected]).toEqual([42, 3]);
    expect(part(element, "surface").querySelector(".written")).toBeNull();
    expect(part(element, "surface").nextElementSibling?.className).toBe("asking");

    routes["POST 1/refresh/"] = () => read(9);
    routes["POST 1/actions/"] = () => ({ status: "ok", operations: [] });
    await userEvent.click(part(element, "refresh"));
    await vi.waitFor(() => expect(component(element, "count").textContent).toBe("9"));
    await userEvent.click(field(element, "pay"));
    await vi.waitFor(() => expect(sent.at(-1)?.route).toBe("POST 1/refresh/"));
    expect(sent.filter(({ route }) => route === "POST 1/actions/")).toHaveLength(1);
  });

  it("gives back the focus and how far a box was scrolled, in a component's own tree too", async () => {
    const element = await mount();
    const own = gauge(part(element, "surface"));
    const box = own.shadowRoot?.firstElementChild as HTMLElement;
    const inner = own.shadowRoot?.querySelector("input") as HTMLInputElement;
    inner.focus({ preventScroll: true });
    box.scrollTop = 120;
    const height = element.offsetHeight;
    void element.print();
    expect(own.shadowRoot?.activeElement).toBeNull();
    // What stands in for it keeps the page from closing up.
    expect(element.offsetHeight).toBe(height);
    say("afterprint");
    expect(own.shadowRoot?.activeElement).toBe(inner);
    expect(box.scrollTop).toBe(120);
  });

  it("gives back how far a box was scrolled sideways alone", async () => {
    const element = await mount();
    const own = gauge(part(element, "surface"));
    const wide = document.createElement("div");
    wide.style.cssText = "height: 40px; width: 80px; overflow: auto";
    const long = document.createElement("div");
    long.style.cssText = "height: 10px; width: 400px";
    wide.append(long);
    own.shadowRoot?.append(wide);
    wide.scrollLeft = 120;
    expect([wide.scrollLeft, wide.scrollTop]).toEqual([120, 0]);
    void element.print();
    say("afterprint");
    expect([wide.scrollLeft, wide.scrollTop]).toEqual([120, 0]);
  });

  it("takes no focus from what the viewer went to, nor from its own button", async () => {
    const element = await mount();
    const elsewhere = document.body.appendChild(document.createElement("input"));
    field(element, "field").focus();
    void element.print();
    elsewhere.focus();
    say("afterprint");
    expect(document.activeElement).toBe(elsewhere);
    await settled();

    part(element, "print").focus();
    part(element, "print").click();
    say("afterprint");
    expect(element.shadowRoot?.activeElement).toBe(part(element, "print"));
    await settled();

    // Nor is it given back once the viewer has left it.
    void element.print();
    part(element, "print").blur();
    say("afterprint");
    expect(document.activeElement).toBe(document.body);
  });

  it("draws what a refresh and an action bring meanwhile, and gives that back", async () => {
    const element = await mount();
    let release = (_: unknown): void => {};
    routes["POST 1/actions/"] = () => new Promise((resolve) => (release = resolve));
    field(element, "pay").click();
    await vi.waitFor(() => expect(sent.at(-1)?.route).toBe("POST 1/actions/"));
    await settled();
    void element.print();
    routes["POST 1/refresh/"] = () => read(11);
    // It draws the surface anew.
    const components = [{ id: "pay-label", component: "Text", text: "Paid" }];
    const updateComponents = { surfaceId: "s", components };
    release({ status: "ok", operations: [{ version: "1.0", updateComponents }] });
    await vi.waitFor(() => expect(onPaper(".surface [data-a2ui-id=count]").textContent).toBe("11"));
    say("afterprint");
    await settled();
    expect(isBack(element)).toBe(true);
    expect(component(element, "count").textContent).toBe("11");
    expect(component(element, "pay").textContent).toContain("Paid");
  });

  it("prints one thing at a time, and the next once that is over", async () => {
    const first = await mount();
    const second = await mount("2");
    void first.print();
    await first.print();
    await second.print();
    expect(dialogs).toBe(1);
    expect(part(second, "surface")).not.toBeNull();
    say("afterprint");
    await settled();
    void second.print();
    expect(dialogs).toBe(2);
    expect(onPaper(".title").textContent).toBe("Report 2");
  });

  it.each([
    ["it leaves the page", (element: AgUiWidget) => element.remove()],
    ["it shows another", (element: AgUiWidget) => element.setAttribute("widget-id", "2")],
    [
      "its viewer lost access",
      (element: AgUiWidget) => {
        routes["POST 1/refresh/"] = () => refused(403);
        return element.refresh();
      },
    ],
  ])("ends the print of a widget when %s", async (_, change) => {
    const element = await mount();
    const print = element.print();
    await change(element);
    await print;
    expect(isBack(element)).toBe(true);
    expect(document.title).toBe("The page");
    expect(part(element, "surface").querySelector("[data-a2ui-id=gauge]")).toBeNull();
  });

  it("keeps the print of a widget that is moved within the page", async () => {
    const element = await mount();
    void element.print();
    document.body.appendChild(document.createElement("section")).append(element);
    await settled();
    expect(onPaper(".surface")).not.toBeNull();
    say("afterprint");
    await settled();
    expect(isBack(element)).toBe(true);
  });

  it("leaves in its place what was dropped in the task that the print ended in", async () => {
    const element = document.body.appendChild(document.createElement("div"));
    const surface = element.appendChild(document.createElement("p"));
    const life = new AbortController();
    vi.stubGlobal("print", () => {
      life.abort();
      say("afterprint");
    });
    await printOnPaper(
      "Report",
      [
        {
          element,
          pending: () => null,
          surface: () => surface,
          lines: () => [],
          signal: () => life.signal,
        },
      ],
      null,
      "en",
      () => undefined,
    );
    await settled();
    // Not laid out again on a paper that is gone, which would keep it.
    expect(surface.parentNode).toBe(element);
    expect(paper()).toBeNull();
  });
});

describe("a dialog that does not say it is over", () => {
  /** Print where the dialog opens and print() returns at once. */
  async function opened(): Promise<AgUiWidget> {
    const element = await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    void element.print();
    say("beforeprint");
    await vi.advanceTimersByTimeAsync(600_000);
    expect(part(element, "surface")).toBeNull();
    return element;
  }

  it("is over once the viewer presses somewhere on the page", async () => {
    const element = await opened();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(part(element, "surface")).not.toBeNull();
    expect(isBack(element)).toBe(true);
  });

  it("is over once the viewer presses a key, but not by the one held down since", async () => {
    const element = await opened();
    const press = (repeat: boolean) =>
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", repeat }));
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true }),
    );
    expect(part(element, "surface")).toBeNull();
    press(false);
    expect(part(element, "surface")).not.toBeNull();
  });

  /** Print where no dialog opens, until that has been noticed. */
  async function refusedPrint(): Promise<AgUiWidget> {
    const element = await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const print = element.print();
    await vi.advanceTimersByTimeAsync(999);
    expect(part(element, "surface")).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await print;
    expect(part(element, "surface")).not.toBeNull();
    expect([document.title, document.adoptedStyleSheets.length]).toEqual(["The page", 0]);
    return element;
  }

  /** Whether the page's own print, from the browser's menu, would be the page. */
  function printsThePage(element: AgUiWidget): boolean {
    say("beforeprint");
    return isBack(element) && document.title === "The page";
  }

  it("gives the card back after a second where none opened, and lays it out again for a late one", async () => {
    const element = await refusedPrint();
    await vi.advanceTimersByTimeAsync(29_999);
    say("beforeprint");
    expect(onPaper(".surface")).not.toBeNull();
    expect(document.title).toBe("Report 1");
    // That one has begun, however long it stays open.
    await vi.advanceTimersByTimeAsync(600_000);
    await element.print();
    expect(dialogs).toBe(1);
    expect(onPaper(".surface")).not.toBeNull();
    say("afterprint");
    expect(isBack(element)).toBe(true);
    expect(printsThePage(element)).toBe(true);
  });

  it("waits half a minute for a late one, and leaves the page's own print alone after that", async () => {
    const element = await refusedPrint();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(isBack(element)).toBe(true);
    expect(printsThePage(element)).toBe(true);
  });

  it.each([
    ["a press", new PointerEvent("pointerdown", { bubbles: true })],
    ["a key", new KeyboardEvent("keydown", { key: "Tab", bubbles: true })],
  ])("waits for no late one after %s", async (_, event) => {
    const element = await refusedPrint();
    document.body.dispatchEvent(event);
    expect(isBack(element)).toBe(true);
    expect(printsThePage(element)).toBe(true);
  });

  it("prints again at once where none opened, the same widget or another", async () => {
    const first = await refusedPrint();
    vi.useRealTimers();
    const second = await mount("2");
    for (const [at, element] of [first, second, first].entries()) {
      void element.print();
      expect(dialogs).toBe(at + 2);
      expect(document.querySelectorAll(PAPER)).toHaveLength(1);
      expect(onPaper(".title").textContent).toBe(`Report ${element.getAttribute("widget-id")}`);
      expect(onPaper(".surface")).not.toBeNull();
      expect(part(element === first ? second : first, "surface")).not.toBeNull();
      await new Promise((resolve) => setTimeout(resolve, 1050));
    }
    // Only the last one is left for a late dialog.
    say("beforeprint");
    expect(onPaper(".title").textContent).toBe("Report 1");
    expect(part(second, "surface")).not.toBeNull();
    say("afterprint");
    expect([isBack(first), isBack(second)]).toEqual([true, true]);
  });

  it("leaves nothing to wait for where print() returns once the dialog is closed", async () => {
    vi.stubGlobal("print", () => {
      say("beforeprint");
      say("afterprint");
    });
    const element = await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await element.print();
    expect(isBack(element)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(printsThePage(element)).toBe(true);
  });

  it("gives the card back, and tells the console, where the browser throws", async () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    vi.stubGlobal("print", () => {
      throw new DOMException("no", "NotSupportedError");
    });
    const element = await mount();
    await element.print();
    expect(isBack(element)).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "ag-ui-widget: the browser did not print",
      expect.any(DOMException),
    );
  });
});

describe("the images of a widget that is printed", () => {
  const ONE = [
    { id: "photo", component: "Image", url: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" },
  ];
  let arrive: () => void;
  let asked: HTMLImageElement[];

  beforeEach(() => {
    asked = [];
    routes["GET 1/"] = () => detail("1", ONE);
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(false);
    vi.spyOn(HTMLImageElement.prototype, "decode").mockImplementation(function (
      this: HTMLImageElement,
    ) {
      asked.push(this);
      return new Promise((_, reject) => {
        arrive = () => reject(new DOMException("broken", "EncodingError"));
      });
    });
  });

  it("are waited for before the dialog opens, there or not, and asked for now", async () => {
    const element = await mount();
    const image = component(element, "photo") as HTMLImageElement;
    image.loading = "lazy";
    void element.print();
    await settled();
    expect([dialogs, asked, image.loading]).toEqual([0, [image], "eager"]);
    // The card stays whole until then, and another print waits its turn.
    expect(part(element, "surface")).not.toBeNull();
    await element.print();
    expect(dialogs).toBe(0);
    arrive();
    await settled();
    expect(dialogs).toBe(1);
  });

  it("are waited for no longer than three seconds", async () => {
    const element = await mount();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    void element.print();
    await vi.advanceTimersByTimeAsync(2999);
    expect(dialogs).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(dialogs).toBe(1);
  });

  it("open no dialog for a widget that is gone by then", async () => {
    const element = await mount();
    const print = element.print();
    element.remove();
    await print;
    expect([dialogs, paper()]).toEqual([0, null]);
  });

  it("hold the dialog back only while one is on its way", async () => {
    vi.restoreAllMocks();
    const element = await mount();
    await (component(element, "photo") as HTMLImageElement).decode().catch(() => {});
    void element.print();
    expect(dialogs).toBe(1);
  });
});

describe("a widget on paper", () => {
  const style = (selector: string) => getComputedStyle(onPaper(selector));

  it("is written out: a long text whole, a picked choice though filtered away, no button and no secret", async () => {
    const element = await mount();
    const essay = Array.from({ length: 30 }, (_, at) => `Line ${at}`).join("\n");
    await userEvent.fill(field(element, "long"), essay);
    const filter = part(element, "surface").querySelector('[part~="a2ui-choice-picker-filter"]');
    await userEvent.fill(filter as HTMLInputElement, "green");
    void element.print();
    await media("print");
    const written = onPaper("[data-a2ui-id=long] .written");
    expect(written.textContent).toBe(essay);
    expect(written.scrollHeight).toBe(written.clientHeight);
    expect(written.clientHeight).toBeGreaterThan(400);
    const [red] = [...(onPaper("[data-a2ui-id=pick]").querySelectorAll("label") ?? [])];
    expect(red?.textContent).toBe("Red");
    expect(red?.offsetHeight).toBeGreaterThan(0);
    for (const gone of [
      "[data-a2ui-id=long] textarea",
      "[data-a2ui-id=pay]",
      '[part~="a2ui-choice-picker-filter"]',
    ]) {
      expect(style(gone).display, gone).toBe("none");
    }
    expect(style("[data-a2ui-id=secret] input").display).not.toBe("none");
    expect(paper()?.shadowRoot?.textContent).not.toContain("hush");
  });

  it("is alone on the page, whatever the page says is important, and white on a dark one", async () => {
    const sheet = document.createElement("style");
    sheet.textContent = `
      html { color-scheme: dark; background: #101014; height: 100%; overflow: hidden !important }
      body { display: flex !important; height: 100%; overflow: hidden; background: #222 }
      #menu, body > div { display: block !important }
      body::before { content: "Before" }
      ${PAPER} { display: none; color: #eee !important; opacity: 0.2 !important }`;
    document.head.append(sheet);
    const menu = document.body.appendChild(document.createElement("nav"));
    menu.id = "menu";
    menu.textContent = "Menu";
    const stubborn = document.body.appendChild(document.createElement("nav"));
    stubborn.style.setProperty("display", "block", "important");
    stubborn.style.fontSize = "16px";
    stubborn.textContent = "Stubborn";
    const element = await mount();
    void element.print();
    // On screen it is laid out for a component that measures itself, and not seen.
    expect(onPaper(".surface").offsetWidth).toBeGreaterThan(600);
    expect(style(".title").visibility).toBe("hidden");
    expect(getComputedStyle(menu).display).toBe("block");

    await media("print");
    expect(getComputedStyle(menu).display).toBe("none");
    expect([stubborn.offsetHeight, getComputedStyle(stubborn).opacity]).toEqual([0, "0"]);
    const [html, body] = [document.documentElement, document.body].map((each) =>
      getComputedStyle(each),
    );
    expect([html?.overflow, html?.backgroundColor]).toEqual(["visible", "rgb(255, 255, 255)"]);
    expect([body?.overflow, body?.display, body?.fontSize]).toEqual(["visible", "block", "0px"]);
    expect(getComputedStyle(document.body, "::before").content).toBe("none");
    const look = getComputedStyle(paper() as HTMLElement);
    expect([look.display, look.opacity, look.visibility]).toEqual(["block", "1", "visible"]);
    expect([look.color, look.colorScheme]).toEqual(["rgb(27, 27, 29)", "light"]);
    expect(look.printColorAdjust).toBe("exact");
    expect(document.documentElement.scrollHeight).toBeGreaterThan(400);
    sheet.remove();
  });

  it("takes every token of the widget's: the sizes as they are, the colours fit for white paper", async () => {
    const tokens = [...new Set(WIDGET_STYLES.match(/--ag-ui-[\w-]+/g))];
    const around = document.body.appendChild(document.createElement("div"));
    around.style.cssText = "direction: rtl; font-family: Papyrus, fantasy";
    const sizes =
      /(radius|font|text-..|leading|space|pad|max-width|control-size-..|opacity|duration|spinner-size)$/;
    for (const name of tokens.filter((each) => !sizes.test(each))) {
      around.style.setProperty(name, "#eeeeef");
    }
    around.style.setProperty("--ag-ui-space", "23px");
    around.style.setProperty("--ag-ui-chart-3", "#0055ff");
    const element = await mount("1", around);
    void element.print();
    const look = getComputedStyle(paper() as HTMLElement);
    expect([look.direction, look.fontFamily]).toEqual(["rtl", "Papyrus, fantasy"]);
    expect(look.getPropertyValue("--ag-ui-space")).toBe("23px");
    const lightness = (name: string): number => {
      const probe = onPaper(".title");
      probe.style.color = `oklch(from var(${name.replace("--ag-ui-", "--_")}) l c h)`;
      return Number(/oklch\((\S+)/.exec(getComputedStyle(probe).color)?.[1]);
    };
    const paperOnes = ["bg", "wash", "hover", "input-bg", "line", "line-strong", "border"];
    const colors = tokens.filter((each) => !sizes.test(each));
    expect(colors.length).toBeGreaterThan(18);
    for (const name of colors) {
      const short = name.replace("--ag-ui-", "");
      if (paperOnes.includes(short)) {
        expect(lightness(name), name).toBeGreaterThan(0.8);
      } else if (!short.startsWith("on-")) {
        expect(lightness(name), name).toBeLessThanOrEqual(0.701);
      }
    }
    expect(lightness("--ag-ui-chart-3")).toBeCloseTo(0.54, 1);
  });

  it("leaves a colour as it is where the browser cannot tell how light it is", async () => {
    vi.spyOn(CSS, "supports").mockReturnValue(false);
    document.documentElement.style.setProperty("--ag-ui-accent", "#eeeeef");
    const element = await mount();
    void element.print();
    expect(paper()?.style.getPropertyValue("--ag-ui-accent")).toBe("#eeeeef");
  });

  it("draws a chart as on the card: its lines, bars and the swatches of its legend", async () => {
    const chart = {
      id: "chart",
      component: "Chart",
      kind: "bar",
      title: "By month",
      rows: { "@path": "/count" },
      category: "month",
      series: [{ field: "a" }, { field: "b" }],
    };
    routes["GET 1/"] = () => detail("1", [chart]);
    const rows = [
      { month: "Jan", a: 1, b: 2 },
      { month: "Feb", a: 3, b: 4 },
    ];
    routes["POST 1/refresh/"] = () => ({ paths: [{ path: "/count", status: "ok", value: rows }] });
    const element = await mount();
    void element.print();
    await media("print");
    const swatch = style(".chart-legend-swatch");
    expect(swatch.printColorAdjust).toBe("exact");
    expect(swatch.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
    const block = onPaper(".chart-block");
    expect(block.offsetWidth).toBe(480);
    expect(style(".chart-block").color).toBe("rgb(27, 27, 29)");
    const shapes = [...block.querySelectorAll("svg rect, svg path")].map(
      (each) => getComputedStyle(each).fill,
    );
    expect(shapes).toContain("rgb(27, 27, 29)");
  });

  it("wraps a horizontal list", async () => {
    const items = Array.from({ length: 5 }, (_, at) =>
      text(`in${at}`, `Item ${"wide ".repeat(9)}`),
    );
    const list = {
      id: "list",
      component: "List",
      direction: "horizontal",
      children: items.map(({ id }) => id),
    };
    const drawn = detail("1", [list]);
    const [operation] = drawn["operations"] as [{ createSurface: { components: unknown[] } }];
    operation.createSurface.components.push(...items);
    routes["GET 1/"] = () => drawn;
    const element = await mount();
    void element.print();
    await media("print");
    const box = onPaper("[data-a2ui-id=list]");
    expect(box.scrollWidth).toBe(box.clientWidth);
    expect(style("[data-a2ui-id=list]").overflow).toBe("visible");
    expect(box.children).toHaveLength(5);
    expect(new Set([...box.children].map((each) => (each as HTMLElement).offsetTop)).size).toBe(2);
  });
});

describe("the Print button", () => {
  it.each([
    ["light", "header"],
    ["dark", "header"],
    ["light", "footer"],
    ["dark", "footer"],
  ])("fits a card 320px wide with every other button (%s, in the %s)", async (theme, row) => {
    document.documentElement.style.colorScheme = theme;
    await page.viewport(360, 800);
    routes["GET ?pinned=1"] = () => ({ widgets: [{ ...detail("1"), operations: undefined }] });
    const list = document.createElement(WIDGETS_TAG) as AgUiWidgets;
    list.style.width = "320px";
    for (const [name, value] of Object.entries({
      "data-widgets-url": BASE,
      pinned: "",
      "chat-about": "",
      "data-header-buttons": row === "header" ? "pin refresh print chat-about delete" : "",
    })) {
      list.setAttribute(name, value);
    }
    list.catalog = catalog();
    document.body.append(list);
    await vi.waitFor(() => expect(sent.at(-1)?.route).toBe("POST 1/refresh/"));
    const card = list.shadowRoot?.querySelector(WIDGET_TAG) as AgUiWidget;
    const header = part(card, row);
    await vi.waitFor(() => expect(part(card, "print").offsetWidth).toBeGreaterThan(0));
    const shown = [...header.children].filter((each) => !(each as HTMLElement).hidden);
    expect(shown.map((each) => each.getAttribute("part"))).toEqual([
      ...(row === "header" ? ["title"] : []),
      "pin",
      "refresh",
      "print",
      "chat-about",
      "delete",
    ]);
    const box = header.getBoundingClientRect();
    for (const each of shown) {
      const { left, right, height } = each.getBoundingClientRect();
      expect(left).toBeGreaterThanOrEqual(box.left);
      expect(right).toBeLessThanOrEqual(box.right + 0.5);
      expect(height).toBeLessThan(40);
    }
    list.setAttribute("data-print-button", "false");
    expect(part(card, "print").offsetWidth).toBe(0);
    await page.viewport(1280, 800);
  });

  it("prints a widget that stands in another element's own tree", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = host.attachShadow({ mode: "open" });
    const element = await mount("1", root);
    part(element, "print").click();
    expect(onPaper(".title").textContent).toBe("Report 1");
    say("afterprint");
    await settled();
    expect(isBack(element)).toBe(true);
  });
});
