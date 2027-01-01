import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateBody } from "../src/conformance/validate.js";
import { WIDGET_LOADED_EVENT, WIDGET_TAG, WIDGETS_TAG } from "../src/constants.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import type { AgUiWidgets } from "../src/widget/ag_ui_widgets.js";
import { defineWidget } from "../src/widget/define_widget.js";
import { defineWidgets } from "../src/widget/define_widgets.js";
import recorded from "./fixtures/widget_sharing.json";

type Body = Record<string, unknown>;

/** What a released django-ag-ui answers for widget 8, which Northwind manages, and for its list. */
const FETCHED = recorded.answers.fetchManaged.body as Body;
const LIST = recorded.answers.listManaged.body.widgets as readonly Body[];
const MANAGED = FETCHED["managed"] as Body;
const BASE = "/agent/widgets/";

let rows: readonly Body[];
let details: Record<string, Body>;

beforeEach(() => {
  defineWidget();
  defineWidgets();
  rows = LIST;
  details = { "8": FETCHED };
  vi.stubGlobal("fetch", async (url: string) => {
    const id = /(\w+)\/$/.exec(url.slice(BASE.length))?.[1];
    if (id === undefined) {
      return Response.json({ widgets: rows });
    }
    const { managed: _managed, ...plain } = FETCHED;
    return Response.json(details[id] ?? { ...plain, id });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

const CATALOG = { catalogId: FETCHED["catalogId"] as string, components: {}, renderers: {} };

async function widget(): Promise<AgUiWidget> {
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", BASE);
  element.setAttribute("widget-id", "8");
  element.catalog = CATALOG;
  document.body.append(element);
  await settle();
  return element;
}

async function list(): Promise<AgUiWidgets> {
  const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  element.setAttribute("data-widgets-url", BASE);
  element.catalog = CATALOG;
  document.body.append(element);
  await settle();
  return element;
}

const mark = (element: Element) =>
  (element.shadowRoot as ShadowRoot).querySelector<HTMLElement>('[part~="managed-mark"]');
const card = (element: AgUiWidgets, id: string) =>
  (element.shadowRoot as ShadowRoot).querySelector(`[widget-id="${id}"]`) as AgUiWidget;

function logo(slot: string): HTMLElement {
  const image = document.createElement("img");
  image.slot = slot;
  return image;
}

describe("<ag-ui-widget> with a widget that someone manages", () => {
  it("is recorded in the contract's shapes", () => {
    expect(validateBody("widgets.schema.json", "list", { widgets: LIST }).errors).toEqual([]);
    expect(validateBody("widgets.schema.json", "detail", FETCHED).errors).toEqual([]);
  });

  it("says who under the title, and hands the page what the server said", async () => {
    const element = document.createElement(WIDGET_TAG) as AgUiWidget;
    expect(element.managed).toBeNull();
    const shown = await widget();
    expect(mark(shown)?.textContent).toBe("Managed by Northwind");
    expect(mark(shown)?.previousElementSibling?.classList.contains("header")).toBe(true);
    expect(shown.managed).toStrictEqual(MANAGED);
    (shown.managed?.custom as Body)["templateId"] = "changed";
    expect(shown.managed).toStrictEqual(MANAGED);
  });

  it("has it to read by the time it says the widget is loaded", async () => {
    const heard: unknown[] = [];
    document.body.addEventListener(
      WIDGET_LOADED_EVENT,
      (event) => heard.push((event.target as AgUiWidget).managed),
      { once: true },
    );
    await widget();
    expect(heard).toEqual([MANAGED]);
  });

  it("says it in the page's words, and nothing in none", async () => {
    const element = await widget();
    element.strings = { managedBy: "Gerido por {name}" };
    expect(mark(element)?.textContent).toBe("Gerido por Northwind");
    element.strings = { managedBy: " " };
    expect(mark(element)?.hidden).toBe(true);
    element.append(logo("managed-mark"));
    await settle();
    expect(mark(element)?.hidden).toBe(false);
  });

  it("is not there for an ordinary widget, nor once the server says nobody manages it", async () => {
    const element = await widget();
    expect(mark(element)).not.toBeNull();
    const { managed: _managed, ...plain } = FETCHED;
    details = { "8": plain };
    element.reload();
    await settle();
    expect(mark(element)).toBeNull();
    expect(element.managed).toBeNull();
  });

  it("drops a link that is a script and keeps who manages it", async () => {
    const link = { url: "javascript:alert(1)", label: "Go" };
    details = { "8": { ...FETCHED, managed: { by: "N", link } } };
    expect((await widget()).managed).toStrictEqual({ by: "N" });
  });
});

describe("<ag-ui-widgets> with a widget that someone manages", () => {
  it("says who on that card alone, and in its list of widgets", async () => {
    const element = await list();
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.filter(({ id }) => mark(card(element, id as string)) !== null)).toEqual([
      expect.objectContaining({ id: "8" }),
    ]);
    const told = element.widgets.filter((each) => "managed" in each);
    expect(told).toStrictEqual([
      { id: "8", title: "Renewals, sent and locked", shared: true, managed: MANAGED },
    ]);
    (told[0]?.managed?.custom as Body)["templateId"] = "changed";
    expect(element.widgets.find(({ id }) => id === "8")?.managed).toStrictEqual(MANAGED);
  });

  it("shows what the page gives for a widget in that widget's card, and the words again without it", async () => {
    const element = await list();
    const given = logo("managed-mark-8");
    element.append(given);
    await settle();
    const slot = mark(card(element, "8"))?.querySelector("slot") as HTMLSlotElement;
    expect(slot.assignedNodes({ flatten: true })).toEqual([given]);
    given.remove();
    await settle();
    expect(slot.assignedElements()).toEqual([]);
    expect(slot.textContent).toBe("Managed by Northwind");
  });
});
