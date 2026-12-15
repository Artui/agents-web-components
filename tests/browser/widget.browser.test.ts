import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { A2UI_STYLES } from "../../src/a2ui/a2ui_styles.js";
import {
  type AgUiWidget,
  type AgUiWidgets,
  type ClientTool,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";
import recorded from "../fixtures/widgets.json";

/**
 * `<ag-ui-widget>` and the list of them in a real engine, alone on the page: what is drawn, what is
 * sent, where focus goes and how it lays out. The answers are recorded ones;
 * a test changes a copy to show what the recorded surface does not draw.
 */

type Body = Record<string, unknown>;

interface Answer {
  readonly status: number;
  readonly retryAfter: string | null;
  readonly body: unknown;
}

const BASE = "/agent/widgets/";
const DETAIL = recorded.detail.body;
const SNAPSHOT = recorded.detailSnapshot.body;

let sent: { route: string; body: Body | undefined }[];
let routes: Record<string, Answer[]>;
/** What the page does while a request is on its way, by route; a promise holds the answer. */
let meanwhile: Record<string, () => unknown>;

const bodies = (route: string) =>
  sent.filter((each) => each.route === route).map(({ body }) => body);
const refreshes = () => bodies("POST 1/refresh/");

/** A copy of a fetched widget with more drawn on it, and other keys changed. */
function widget(
  from: typeof DETAIL | typeof SNAPSHOT,
  change: Body = {},
  drawn: Body[] = [],
): Answer {
  const body = structuredClone(from) as unknown as { operations: [{ createSurface: Body }] };
  const components = body.operations[0].createSurface["components"] as [{ children: unknown[] }];
  components[0].children.push(...drawn.filter(({ inRow }) => !inRow).map(({ id }) => id));
  components.push(...(drawn as never[]));
  return { status: 200, retryAfter: null, body: { ...body, ...change } };
}

const BUDGET = { id: "budget", component: "Text", text: { "@path": "/budget" } };
const RATE = { id: "rate", component: "Text", text: { "@path": "/rate" } };

/** Every bound path read, with as many invoices as `numbers`. */
function ok(...numbers: number[]): Answer {
  const paths = [
    { path: "/budget", status: "ok", value: 901 },
    { path: "/invoices", status: "ok", value: numbers.map((number) => ({ number, total: 1 })) },
    { path: "/rate", status: "ok", value: 1.5 },
  ];
  return { status: 200, retryAfter: null, body: { paths } };
}

function mount(id: string, attributes: Record<string, string> = {}, parent = document.body) {
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", BASE);
  element.setAttribute("widget-id", id);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  element.catalog = { catalogId: DETAIL.catalogId, components: {}, renderers: {} };
  parent.append(element);
  return element;
}

function part(element: AgUiWidget | AgUiWidgets, name: string): HTMLElement {
  return element.shadowRoot?.querySelector(`[part="${name}"]`) as HTMLElement;
}

function drawn(element: AgUiWidget, id: string): HTMLElement {
  return part(element, "surface").querySelector(`[data-a2ui-id="${id}"]`) as HTMLElement;
}

const control = (element: AgUiWidget, id: string) =>
  drawn(element, id).querySelector("[data-a2ui-control]") as HTMLButtonElement & HTMLInputElement;

/** Mount and wait until the first refresh has been drawn. */
async function refreshed(
  id: string,
  attributes: Record<string, string> = {},
  parent?: HTMLElement,
  tools: ClientTool[] = [],
): Promise<AgUiWidget> {
  const element = mount(id, attributes, parent);
  for (const tool of tools) {
    element.registerTool(tool);
  }
  await new Promise((resolve) =>
    element.addEventListener("ag-ui-widget-refreshed", resolve, { once: true }),
  );
  return element;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  defineWidgets();
  sent = [];
  meanwhile = {};
  routes = {
    "GET 1/": [widget(DETAIL, { minRefreshSeconds: 0 }, [BUDGET, RATE])],
    "GET 3/": [widget(SNAPSHOT)],
    "POST 1/refresh/": [ok(8)],
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url.slice(BASE.length)}`;
    sent.push({ route, body: init.body ? JSON.parse(String(init.body)) : undefined });
    await meanwhile[route]?.();
    const queue = routes[route] ?? [];
    const answer = queue.length > 1 ? queue.shift() : queue[0];
    if (answer === undefined) {
      throw new TypeError(`no answer for ${route}`);
    }
    return new Response(JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "Content-Type": "application/json" },
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
});

describe("<ag-ui-widget> in a browser", () => {
  it("draws a widget by its id with no chat on the page, and refreshes it on a click", async () => {
    routes["POST 1/refresh/"] = [ok(8), ok(9)];
    const element = await refreshed("1");
    expect(document.querySelector("ag-ui-chat")).toBeNull();
    expect(part(element, "title").textContent).toBe("Open invoices");
    expect(drawn(element, "row").textContent).toBe("8");
    expect(drawn(element, "budget").getBoundingClientRect().height).toBeGreaterThan(0);

    await userEvent.click(part(element, "refresh"));
    await vi.waitFor(() => expect(drawn(element, "row").textContent).toBe("9"));
    expect(part(element, "status").textContent).toBe("Refreshed.");
    expect(refreshes()).toEqual([{}, {}]);
  });

  it("refreshes on its interval", async () => {
    routes["POST 1/refresh/"] = [ok(8), ok(9)];
    const element = await refreshed("1", { "refresh-seconds": "1" });
    expect(drawn(element, "row").textContent).toBe("8");
    await vi.waitFor(() => expect(drawn(element, "row").textContent).toBe("9"), { timeout: 5000 });
  });

  it("shows a snapshot's time and saver, inert, and never refreshes it", async () => {
    routes["GET 3/"] = [
      widget(SNAPSHOT, { minRefreshSeconds: 0, paths: DETAIL.paths }, [
        { id: "note-field", component: "TextField", label: "Note", value: { "@path": "/memo" } },
      ]),
    ];
    const element = mount("3", { "refresh-seconds": "1" });
    await vi.waitFor(() => expect(part(element, "saved").textContent).toContain("Ana Sousa"));
    const saved = part(element, "saved") as HTMLTimeElement;
    expect(saved.dateTime).toBe(SNAPSHOT.savedAt);
    expect(saved.textContent).toContain(String(new Date(SNAPSHOT.savedAt).getFullYear()));
    expect(saved.getBoundingClientRect().height).toBeGreaterThan(0);
    expect(part(element, "refresh").getBoundingClientRect().height).toBe(0);
    expect(drawn(element, "row").textContent).toBe("7");
    for (const id of ["pay", "hide", "note-field"]) {
      expect(control(element, id).disabled, id).toBe(true);
    }
    control(element, "pay").click();
    await element.refresh();
    await pause(1300);
    expect(sent.map(({ route }) => route)).toEqual(["GET 3/"]);
  });

  it("names who saved a shared snapshot, and when", async () => {
    routes["GET 3/"] = [widget(SNAPSHOT, { scope: "shared", savedBy: "Rui Costa" })];
    const element = mount("3");
    await vi.waitFor(() =>
      expect(part(element, "saved").textContent).toMatch(/^Saved .*\d.* by Rui Costa$/),
    );
  });

  it("says that a refused path is withheld, and shows nothing of what it held", async () => {
    routes["POST 1/refresh/"] = [recorded.refresh, recorded.secondLeg];
    const element = await refreshed("1");
    expect(part(element, "withheld").getBoundingClientRect().height).toBeGreaterThan(0);
    expect(part(element, "unread").getBoundingClientRect().height).toBe(0);
    expect(drawn(element, "budget").textContent).toBe("");
    expect(part(element, "surface").textContent).not.toContain("900");
    expect(drawn(element, "rate").textContent).toBe("1.09");
  });

  it.each([
    ["does not say it is refreshable", {}, false],
    ["is destructive", { refreshable: true, parameters: { "x-destructive": true } }, false],
    ["says it is refreshable", { refreshable: true }, true],
  ])("ends both legs of a refresh whose tool %s", async (_, change, runs) => {
    const handler = vi.fn(() => 1.09);
    routes["POST 1/refresh/"] = [recorded.refresh, recorded.secondLeg];
    await refreshed("1", {}, undefined, [
      { name: "read_selection", description: "", parameters: {}, handler, ...change },
    ]);
    expect(handler.mock.calls).toEqual(runs ? [[{ scope: "page" }, "c3"]] : []);
    expect(refreshes()).toEqual([{}, { clientResults: runs ? { c3: 1.09 } : {} }]);
  });

  it("shows the tool and every argument before an action that writes, and posts what was agreed", async () => {
    const consent = {
      token: "consent-token-1",
      tool: "set_invoice_status",
      arguments: { invoice: 7, status: "paid", note: "n".repeat(400), tags: ["a", "b"] },
    };
    routes["POST 1/actions/"] = [
      { status: 200, retryAfter: null, body: { status: "consent", consent } },
      { status: 200, retryAfter: null, body: { status: "consent", consent } },
      recorded.actionOk,
    ];
    const element = await refreshed("1");
    const pay = control(element, "pay");
    const posts = () => bodies("POST 1/actions/");
    await userEvent.click(pay);
    await vi.waitFor(() => expect(part(element, "consent")).not.toBeNull());
    expect(element.shadowRoot?.activeElement).toBe(part(element, "consent"));
    expect(part(element, "consent-tool").textContent).toContain("set_invoice_status");
    const shown = part(element, "consent-arguments");
    expect(JSON.parse(shown.textContent ?? "")).toEqual(consent.arguments);
    expect(shown.scrollWidth).toBeLessThanOrEqual(shown.clientWidth);
    expect(shown.scrollHeight).toBeLessThanOrEqual(shown.clientHeight);
    expect(pay.disabled).toBe(true);

    await userEvent.click(part(element, "consent-decline"));
    expect(part(element, "consent")).toBeNull();
    expect(posts()).toHaveLength(1);
    expect(element.shadowRoot?.activeElement).toBe(pay);

    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(part(element, "consent")).not.toBeNull());
    await userEvent.click(part(element, "consent-agree"));
    await vi.waitFor(() => expect(part(element, "status").textContent).toBe("Done."));
    expect(posts()).toHaveLength(3);
    expect(posts()[1]).not.toHaveProperty("consent");
    expect(posts()[2]).toEqual({ ...posts()[1], consent: "consent-token-1" });
    expect(element.shadowRoot?.activeElement).toBe(pay);
  });

  it("takes an action the server answers ok at once, with no question, one post and one refresh", async () => {
    routes["POST 1/actions/"] = [recorded.actionOk];
    const element = await refreshed("1");
    const pay = control(element, "pay");
    const before = refreshes().length;
    let asked = false;
    const watch = new MutationObserver(() => {
      asked ||= part(element, "consent") !== null;
    });
    watch.observe(element.shadowRoot as ShadowRoot, { childList: true, subtree: true });
    let answer = (): void => {};
    meanwhile["POST 1/actions/"] = () => new Promise<void>((resolve) => (answer = resolve));
    pay.click();
    pay.click();
    expect(pay.disabled).toBe(true);
    await userEvent.click(pay, { force: true });
    answer();
    await vi.waitFor(() => expect(part(element, "status").textContent).toBe("Done."));
    await pause(50);
    watch.disconnect();
    expect(bodies("POST 1/actions/")).toHaveLength(1);
    expect(bodies("POST 1/actions/")[0]).not.toHaveProperty("consent");
    expect(asked).toBe(false);
    expect(refreshes()).toHaveLength(before + 1);
    expect(pay.disabled).toBe(false);
  });

  it("shows on another drawing of it what an action changed, once the floor lets it", async () => {
    routes["GET 1/"] = [widget(DETAIL, { minRefreshSeconds: 0 })];
    routes["POST 1/refresh/"] = [ok(1, 2), ok(1, 2), ok(2)];
    routes["POST 1/actions/"] = [recorded.actionOk];
    const [one, same] = [await refreshed("1"), await refreshed("1")];
    const rows = () => part(same, "surface").querySelectorAll('[data-a2ui-id="row"]').length;
    expect(rows()).toBe(2);
    await userEvent.click(part(one, "surface").querySelector("button") as HTMLElement);
    await vi.waitFor(() => expect(refreshes()).toHaveLength(4), { timeout: 3_000 });
    await vi.waitFor(() => expect(rows()).toBe(1));
  });

  it("takes no focus from the rest of the page, to ask or when it is done", async () => {
    routes["POST 1/actions/"] = [recorded.consent, recorded.actionOk];
    const element = await refreshed("1");
    const field = document.createElement("input");
    document.body.append(field);
    meanwhile["POST 1/actions/"] = () => field.focus();
    await userEvent.click(control(element, "pay"));
    await vi.waitFor(() => expect(part(element, "consent")).not.toBeNull());
    expect(document.activeElement).toBe(field);
    part(element, "consent-agree").click();
    await vi.waitFor(() => expect(part(element, "status").textContent).toBe("Done."));
    expect(document.activeElement).toBe(field);
  });

  it("keeps what is being typed, and the focus on it, through a refresh", async () => {
    const field = {
      id: "memo",
      component: "TextField",
      label: "Memo",
      value: { "@path": "/memo" },
    };
    routes["GET 1/"] = [widget(DETAIL, { minRefreshSeconds: 0 }, [field])];
    routes["POST 1/refresh/"] = [ok(8), ok(8, 9)];
    const element = await refreshed("1");
    const input = control(element, "memo");
    await userEvent.click(input);
    await userEvent.keyboard("half a th");
    await element.refresh();
    expect(drawn(element, "rows").textContent).toBe("89");
    await userEvent.keyboard("ought");
    expect(control(element, "memo")).toBe(input);
    expect(input.value).toBe("half a thought");
    expect(element.shadowRoot?.activeElement).toBe(input);
  });

  it("gives focus back to a control that a refresh drew again", async () => {
    const open = { event: { name: "mark_paid", context: {} } };
    routes["GET 1/"] = [
      widget(DETAIL, { minRefreshSeconds: 0 }, [
        {
          id: "list",
          component: "List",
          children: { componentId: "open", path: "/invoices" },
        },
        { id: "open", component: "Button", child: "t", action: open, inRow: true },
      ]),
    ];
    routes["POST 1/refresh/"] = [ok(1, 2), ok(1, 2, 3)];
    const element = await refreshed("1");
    const second = () =>
      part(element, "surface").querySelectorAll('[data-a2ui-id="open"] button')[1] as HTMLElement;
    const before = second();
    before.focus();
    expect(element.shadowRoot?.activeElement).toBe(before);
    await element.refresh();
    expect(before.isConnected).toBe(false);
    expect(element.shadowRoot?.activeElement).toBe(second());
  });

  it("leaves no blank space for what is empty, and keeps its live region there to speak", async () => {
    const space = 10;
    const inset = 17; // the frame's 16px padding and its border
    const box = (element: AgUiWidget, name: string) => part(element, name).getBoundingClientRect();

    const gone = mount("404");
    await vi.waitFor(() => expect(part(gone, "retry").hidden).toBe(false));
    expect(box(gone, "status").top - box(gone, "widget").top).toBeCloseTo(inset, 1);
    expect(box(gone, "retry").top - box(gone, "status").bottom).toBeCloseTo(space, 1);

    const snapshot = mount("3");
    await vi.waitFor(() => expect(drawn(snapshot, "pay")).not.toBeNull());
    expect(box(snapshot, "widget").bottom - box(snapshot, "surface").bottom).toBeCloseTo(inset, 1);
    const region = part(snapshot, "messages");
    expect(region.getAttribute("role")).toBe("status");
    expect(region.hidden).toBe(false);
    expect(region.checkVisibility({ visibilityProperty: true })).toBe(true);

    routes["POST 1/refresh/"] = [recorded.refresh, { ...recorded.refreshTooSoon, status: 500 }];
    const live = mount("1");
    await vi.waitFor(() => expect(part(live, "status").textContent).not.toBe(""));
    expect(box(live, "withheld").top - box(live, "surface").bottom).toBeCloseTo(space, 1);
    expect(box(live, "unread").top - box(live, "withheld").bottom).toBeCloseTo(0, 1);
    expect(box(live, "status").top - box(live, "unread").bottom).toBeCloseTo(0, 1);
    expect(box(live, "frozen").top - box(live, "status").bottom).toBeCloseTo(space, 1);
  });

  describe("a button's label on a narrow card", () => {
    /** The lines a button's label is drawn on, as the browser broke them. */
    function lines(button: HTMLElement): string[] {
      const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
      const text = walker.nextNode() as Text;
      const range = document.createRange();
      const rows = new Map<number, string>();
      for (const [index, char] of [...text.data].entries()) {
        range.setStart(text, index);
        range.setEnd(text, index + 1);
        const top = Math.round(range.getBoundingClientRect().top);
        rows.set(top, `${rows.get(top) ?? ""}${char}`);
      }
      return [...rows.values()].map((row) => row.trim());
    }

    async function narrow(width: number, label: string) {
      const column = document.createElement("div");
      column.style.width = `${width}px`;
      document.body.append(column);
      routes["GET 1/"] = [
        widget(DETAIL, { minRefreshSeconds: 0 }, [
          { id: "label", component: "Text", text: label, inRow: true },
          {
            id: "big",
            component: "Button",
            child: "label",
            action: { event: { name: "go" } },
          },
        ]),
      ];
      const element = await refreshed("1", { "chat-about": "" }, column);
      return { element, frame: part(element, "widget") };
    }

    it("sets a button's label to break inside a word only for a word wider than the card", async () => {
      const { element } = await narrow(190, "Archive invoices");
      for (const button of [part(element, "chat-about"), control(element, "big")]) {
        expect(getComputedStyle(button).overflowWrap).toBe("break-word");
      }
      const label = control(element, "big").querySelector('[part~="a2ui-text"]') as HTMLElement;
      expect(getComputedStyle(label).overflowWrap).toBe("break-word");
      expect(getComputedStyle(part(element, "title")).overflowWrap).toBe("anywhere");
    });

    it.each([160, 190, 240, 300])(
      "breaks between words, not inside one, at %ipx",
      async (width) => {
        const { element } = await narrow(width, "Archive invoices everywhere");
        const labels = new Map([
          [part(element, "chat-about"), "Chat about this"],
          [control(element, "big"), "Archive invoices everywhere"],
        ]);
        for (const [button, label] of labels) {
          const broken = lines(button).flatMap((row) => row.split(/\s+/));
          expect(broken, `${width} ${label}`).toEqual(label.split(" "));
        }
      },
    );

    it("still keeps a label with an unbroken run inside the card", async () => {
      const { element, frame } = await narrow(190, "unbroken".repeat(12));
      const card = frame.getBoundingClientRect();
      for (const button of [part(element, "chat-about"), control(element, "big")]) {
        const box = button.getBoundingClientRect();
        expect(box.right).toBeLessThanOrEqual(card.right + 0.5);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
    });
  });

  it.each(["light", "dark"])("fits a 280px column in the %s theme", async (theme) => {
    document.documentElement.style.colorScheme = theme;
    const column = document.createElement("div");
    column.style.width = "280px";
    document.body.append(column);
    const word = "unbroken".repeat(12);
    const paths = [...DETAIL.paths, { path: `/${word}`, binding: "frozen" }];
    const change = { title: `Invoices ${word}`, minRefreshSeconds: 0, paths };
    routes["GET 1/"] = [
      widget(DETAIL, change, [
        { id: "long", component: "Text", text: word },
        { id: "memo", component: "TextField", label: word, value: { "@path": "/memo" } },
      ]),
    ];
    routes["POST 1/refresh/"] = [recorded.refresh, recorded.secondLeg];
    const consent = { ...recorded.consent.body.consent, tool: word, prompt: word };
    routes["POST 1/actions/"] = [{ ...recorded.consent, body: { status: "consent", consent } }];
    const element = await refreshed("1", {}, column);
    await userEvent.click(control(element, "pay"));
    await vi.waitFor(() => expect(part(element, "consent")).not.toBeNull());

    const frame = part(element, "widget");
    const { left, right, width } = frame.getBoundingClientRect();
    expect(width).toBe(280);
    const inside = [...(element.shadowRoot?.querySelectorAll("[part]") ?? [])].filter(
      (each) => each.getBoundingClientRect().width > 0,
    );
    expect(inside.length).toBeGreaterThan(20);
    for (const each of inside) {
      const box = each.getBoundingClientRect();
      const name = each.getAttribute("part");
      expect(box.left, `${name} left`).toBeGreaterThanOrEqual(left);
      expect(box.right, `${name} right`).toBeLessThanOrEqual(right + 0.5);
      expect(each.scrollWidth, `${name} text`).toBeLessThanOrEqual(each.clientWidth + 1);
    }
    const style = getComputedStyle(frame);
    const [paper, ink] = [style.backgroundColor, style.color];
    expect(paper).toBe(theme === "light" ? "rgb(255, 255, 255)" : "rgb(22, 22, 24)");
    expect(ink).toBe(theme === "light" ? "rgb(27, 27, 29)" : "rgb(236, 236, 238)");
  });

  it("declares every alias the surface's own styles read, with no chat to do it", async () => {
    const element = await refreshed("1");
    const names = new Set(A2UI_STYLES.match(/(?<=var\()--_[a-z0-9-]+/g));
    expect(names.size).toBeGreaterThan(15);
    const style = getComputedStyle(element);
    for (const name of names) {
      expect(style.getPropertyValue(name), name).not.toBe("");
    }
  });

  it("keeps its own text size on a page with another, in the page's font", async () => {
    document.body.style.cssText = "font: 30px/3 monospace";
    const { fontFamily, fontSize } = getComputedStyle(await refreshed("1"));
    document.body.style.cssText = "";
    expect([fontFamily, fontSize]).toEqual(["monospace", "14px"]);
  });
});

describe("the Pin button", () => {
  it.each(["light", "dark"])(
    "shows a pin by its shape in the %s theme, under one name",
    async (theme) => {
      document.documentElement.style.colorScheme = theme;
      routes["DELETE 1/pin/"] = [{ status: 200, retryAfter: null, body: {} }];
      const element = await refreshed("1");
      const pin = part(element, "pin");
      const icon = pin.querySelector("svg") as SVGElement;
      const look = () => {
        const { fill, stroke, rotate } = getComputedStyle(icon);
        return [fill, stroke, rotate];
      };
      const ink = getComputedStyle(pin).color;
      expect(pin.getAttribute("aria-pressed")).toBe("true");
      expect(look()).toEqual([ink, ink, "none"]);
      expect(icon.getBoundingClientRect().width).toBeGreaterThan(10);
      expect(icon.getBoundingClientRect().right).toBeLessThanOrEqual(
        pin.getBoundingClientRect().right,
      );

      await userEvent.click(pin);
      expect(pin.getAttribute("aria-pressed")).toBe("false");
      expect(look()[0]).toBe("none");
      expect(look()[1]).toBe(getComputedStyle(pin).color);
      expect([pin.textContent, pin.ariaLabel, icon.ariaHidden]).toEqual(["Pin", null, "true"]);
    },
  );
});

describe("<ag-ui-widgets> in a browser", () => {
  const LIST = "GET ?pinned=1";
  const NOTE = { id: "memo", component: "TextField", label: "Memo", value: { "@path": "/memo" } };
  const unpinned = { status: 200, retryAfter: null, body: {} };
  const rows = (...ids: string[]): Answer => ({
    status: 200,
    retryAfter: null,
    body: {
      widgets: ids.map((id) => ({ id, title: `Widget ${id}`, scope: "personal", mode: "live" })),
    },
  });
  const cards = (list: AgUiWidgets) => [...part(list, "widgets").children] as AgUiWidget[];
  const ids = (list: AgUiWidgets) => cards(list).map((card) => card.getAttribute("widget-id"));
  const focused = (list: AgUiWidgets) => list.shadowRoot?.activeElement;

  /** A pinned list with each of its cards drawn and read. */
  async function pinnedList(...listed: string[]): Promise<AgUiWidgets> {
    for (const id of ["1", "2", "3", "4"]) {
      routes[`GET ${id}/`] = [widget(DETAIL, { title: `Widget ${id}` }, [NOTE])];
      routes[`POST ${id}/refresh/`] = [ok(8)];
      routes[`DELETE ${id}/pin/`] = [unpinned];
    }
    routes[LIST] = [rows(...listed)];
    const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
    element.setAttribute("data-widgets-url", BASE);
    element.setAttribute("pinned", "");
    element.catalog = { catalogId: DETAIL.catalogId, components: {}, renderers: {} };
    let read = 0;
    element.addEventListener("ag-ui-widget-refreshed", () => {
      read += 1;
    });
    document.body.append(element);
    await vi.waitFor(() => expect(read).toBe(listed.length));
    return element;
  }

  it("keeps the cards it has, what is typed in one and the focus on it, when their order changes", async () => {
    const element = await pinnedList("1", "2", "3");
    const [one, two, three] = cards(element) as [AgUiWidget, AgUiWidget, AgUiWidget];
    const fetched = ["1", "2", "3"].map((id) => bodies(`GET ${id}/`).length);
    await userEvent.fill(control(one, "memo"), "kept in one");
    const field = control(two, "memo");
    await userEvent.fill(field, "half typed");
    field.setSelectionRange(4, 4);
    let left = 0;
    field.addEventListener("blur", () => {
      left += 1;
    });

    routes[LIST] = [rows("4", "3", "2", "1")];
    await element.reload();
    expect(cards(element).slice(1)).toEqual([three, two, one]);
    expect(focused(element)).toBe(two);
    expect(two.shadowRoot?.activeElement).toBe(field);
    expect([field.value, field.selectionStart, left]).toEqual(["half typed", 4, 0]);
    expect(control(one, "memo").value).toBe("kept in one");
    await vi.waitFor(() => expect(bodies("POST 4/refresh/")).toHaveLength(1));
    expect(["1", "2", "3"].map((id) => bodies(`GET ${id}/`).length)).toEqual(fetched);
    expect(fetched).toEqual([1, 1, 1]);

    routes[LIST] = [rows("1", "2", "3", "4")];
    await element.reload();
    expect(ids(element)).toEqual(["1", "2", "3", "4"]);
    expect([focused(element), left]).toEqual([two, 0]);
  });

  it("keeps every card when the page moves the list, and still hears the page", async () => {
    const element = await pinnedList("1", "2");
    const before = cards(element);
    const other = document.createElement("main");
    document.body.append(other);
    other.append(element);
    await pause(20);
    expect(cards(element)).toEqual(before);
    expect([bodies(LIST).length, bodies("GET 1/").length]).toEqual([1, 1]);
    expect(drawn(before[0] as AgUiWidget, "memo")).not.toBeNull();
    routes[LIST] = [rows("1")];
    part(await refreshed("2"), "pin").click();
    await vi.waitFor(() => expect(cards(element)).toEqual([before[0]]));
  });

  it("moves focus on from a card that is unpinned: to the next, the one before, then the line", async () => {
    const element = await pinnedList("1", "2", "3");
    const [one, two, three] = cards(element) as [AgUiWidget, AgUiWidget, AgUiWidget];
    const on = (card: AgUiWidget) => [focused(element), card.shadowRoot?.activeElement];

    await userEvent.click(part(two, "pin"));
    await vi.waitFor(() => expect(ids(element)).toEqual(["1", "3"]));
    expect(on(three)).toEqual([three, part(three, "widget")]);
    await userEvent.click(part(three, "pin"));
    await vi.waitFor(() => expect(ids(element)).toEqual(["1"]));
    expect(on(one)).toEqual([one, part(one, "widget")]);
    await userEvent.click(part(one, "pin"));
    await vi.waitFor(() => expect(ids(element)).toEqual([]));
    const messages = part(element, "widgets-messages");
    expect(focused(element)).toBe(messages);
    expect(messages.textContent).toBe("No pinned widgets yet.");
    expect(messages.getBoundingClientRect().height).toBeGreaterThan(0);
    const heard = element.shadowRoot?.querySelector(".heard") as HTMLElement;
    expect([heard.getAttribute("role"), heard.textContent]).toEqual([
      "status",
      "Widget 1 is no longer pinned.",
    ]);
    expect(heard.checkVisibility({ visibilityProperty: true })).toBe(true);
  });

  it("leaves the focus alone when it was not in the card that goes", async () => {
    const element = await pinnedList("1", "2");
    const field = document.createElement("input");
    document.body.append(field);
    const [one, two] = cards(element) as [AgUiWidget, AgUiWidget];
    part(one, "pin").click();
    field.focus();
    await vi.waitFor(() => expect(ids(element)).toEqual(["2"]));
    expect(document.activeElement).toBe(field);
    const memo = control(two, "memo");
    memo.focus();
    routes[LIST] = [rows("3", "2")];
    await element.reload();
    expect(two.shadowRoot?.activeElement).toBe(memo);
  });

  it("moves focus on from a card that a reload takes away, and from Try again", async () => {
    const element = await pinnedList("1", "2");
    const [one] = cards(element) as [AgUiWidget];
    control(one, "memo").focus();
    routes[LIST] = [rows("3")];
    await element.reload();
    expect(focused(element)).toBe(cards(element)[0]);

    routes[LIST] = [{ ...rows(), status: 403 }];
    await element.reload();
    expect(focused(element)).toBe(part(element, "widgets-messages"));
    await userEvent.click(part(element, "widgets-retry"));
    expect(focused(element)).toBe(part(element, "widgets-messages"));
    await vi.waitFor(() => expect(part(element, "widgets-retry").hidden).toBe(false));
  });

  it("follows a widget on its own that is unpinned and pinned elsewhere on the page", async () => {
    const element = await pinnedList("1", "2");
    const [one, two] = cards(element) as [AgUiWidget, AgUiWidget];
    routes["PUT 2/pin/"] = [unpinned];
    const alone = await refreshed("2", {}, document.body);
    routes[LIST] = [rows("1")];
    part(alone, "pin").click();
    await vi.waitFor(() => expect(cards(element)).toEqual([one]));
    routes[LIST] = [rows("2", "1")];
    part(alone, "pin").click();
    await vi.waitFor(() => expect(ids(element)).toEqual(["2", "1"]));
    expect(cards(element)[1]).toBe(one);
    expect(cards(element)[0]).not.toBe(two);
    expect(bodies(LIST)).toHaveLength(3);
  });

  it.each(["light", "dark"])(
    "is one column at 280px in the %s theme, and scrolls nowhere",
    async (theme) => {
      document.documentElement.style.colorScheme = theme;
      const element = await pinnedList("1", "2", "3");
      const column = document.createElement("div");
      document.body.append(column);
      column.append(element);
      const grid = part(element, "widgets");
      const lefts = () => new Set(cards(element).map((card) => card.getBoundingClientRect().left));
      for (const [width, columns] of [
        [280, 1],
        [600, 1],
        [700, 2],
        [1100, 3],
      ] as const) {
        column.style.width = `${width}px`;
        expect(lefts().size, `${width}`).toBe(columns);
        const box = column.getBoundingClientRect();
        for (const each of [element, grid, ...cards(element)]) {
          expect(each.scrollWidth, `${width} ${each.className}`).toBeLessThanOrEqual(
            each.clientWidth,
          );
          expect(each.getBoundingClientRect().right).toBeLessThanOrEqual(box.right + 0.5);
          expect(each.getBoundingClientRect().left).toBeGreaterThanOrEqual(box.left);
        }
      }
      const [one, two] = cards(element) as [AgUiWidget, AgUiWidget];
      column.style.width = "280px";
      const gap = two.getBoundingClientRect().top - one.getBoundingClientRect().bottom;
      expect(gap).toBeCloseTo(16, 1);
      // The line under the cards leaves no blank space while it has nothing to say.
      expect(element.getBoundingClientRect().bottom).toBeCloseTo(
        grid.getBoundingClientRect().bottom,
        1,
      );
    },
  );

  it("shows why there is no list, with no blank space for what is not there", async () => {
    routes[LIST] = [{ ...rows(), status: 500 }];
    const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
    element.setAttribute("data-widgets-url", BASE);
    element.setAttribute("pinned", "");
    document.body.append(element);
    const box = (name: string) => part(element, name).getBoundingClientRect();
    await vi.waitFor(() => expect(box("widgets-retry").height).toBeGreaterThan(0));
    expect(box("widgets-status").top).toBeCloseTo(element.getBoundingClientRect().top, 1);
    expect(box("widgets-retry").top - box("widgets-status").bottom).toBeCloseTo(10, 1);
    expect(box("widgets").height).toBe(0);
    expect(box("widgets-retry").width).toBeLessThan(150);
  });

  it("lets the page style a card's parts through the list", async () => {
    const sheet = document.createElement("style");
    sheet.textContent = `${WIDGETS_TAG}::part(title) { color: rgb(1, 2, 3); }`;
    document.head.append(sheet);
    const element = await pinnedList("1");
    const [card] = cards(element) as [AgUiWidget];
    expect(getComputedStyle(part(card, "title")).color).toBe("rgb(1, 2, 3)");
    sheet.remove();
    const own = [...(card.shadowRoot?.querySelectorAll("[part]") ?? [])]
      .filter(
        (each) => each.closest('[part="surface"]') === null || each.matches('[part="surface"]'),
      )
      .map((each) => each.getAttribute("part"));
    expect(own.length).toBeGreaterThan(10);
    expect(
      own.filter(
        (name) =>
          !card
            .getAttribute("exportparts")
            ?.split(", ")
            .includes(name ?? ""),
      ),
    ).toEqual([]);
  });
});
