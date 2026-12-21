import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { type AgUiWidget, defineWidget, WIDGET_TAG } from "../../src/widget.js";
import fixture from "../fixtures/a2ui_chart.json" with { type: "json" };
import { CHART_CATALOG } from "../helpers/a2ui_chart.js";
import { type Emit, makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * The Chart component where each of the two elements draws it, from the surface the server sent.
 * In a browser because a chart with no rules looks right to happy-dom: its lines have no stroke,
 * its swatches no width and its block no cap, and only a layout engine says so.
 */

type Json = Record<string, unknown>;

const OPERATIONS = fixture.surface.content.a2ui_operations;
const MONTHS = OPERATIONS[2]?.updateDataModel?.value.months ?? [];

let outcome: Json;

beforeEach(() => {
  defineChat();
  defineWidget();
  outcome = { status: "ok", value: MONTHS };
});

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.style.colorScheme = "";
  vi.unstubAllGlobals();
});

function column(width: number): HTMLElement {
  const parent = document.createElement("div");
  parent.style.cssText = `width: ${width}px`;
  document.body.append(parent);
  return parent;
}

/** The server's surface with other components, and other data where a test gives some. */
function drawing(components?: Json[], months: unknown = MONTHS): Json[] {
  const operations = structuredClone(OPERATIONS) as unknown as Json[];
  if (components !== undefined) {
    (operations[1]?.["updateComponents"] as Json)["components"] = components;
  }
  (operations[2]?.["updateDataModel"] as Json)["value"] = { months };
  return operations;
}

/** The surface in a chat `width` wide, and in its shadow root whatever a test looks for. */
async function inChat(width: number, operations = drawing()): Promise<HTMLElement> {
  const { agent } = makeFakeAgent({
    script: (emit: Emit) => {
      emit.runStart();
      emit.activity("a2ui-surface", { a2ui_operations: operations }, "a2ui-surface-1");
      emit.runEnd();
    },
  });
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  // The widget follows the page's scheme by itself; a chat is told its own.
  chat.setAttribute("theme", document.documentElement.style.colorScheme || "light");
  chat.style.cssText = "width: 100%; height: 640px";
  chat.agentFactory = () => agent;
  registerA2ui(chat, { catalog: CHART_CATALOG });
  column(width).append(chat);
  void chat.sendMessage("a chart");
  return surfaceOf(chat);
}

function detail(operations: Json[]): Json {
  return {
    id: "1",
    title: "Invoices",
    scope: "personal",
    mode: "live",
    pinned: false,
    catalogId: CHART_CATALOG.catalogId,
    operations,
    paths: [{ path: "/months", binding: "bound" }],
    actions: [],
    minRefreshSeconds: 0,
  };
}

/** The same surface saved, in a widget `width` wide that has refreshed once with `outcome`. */
async function inWidget(width: number, operations = drawing()): Promise<HTMLElement> {
  vi.stubGlobal("fetch", (_: string, { method }: RequestInit) =>
    Promise.resolve(
      Response.json(
        method === "GET" ? detail(operations) : { paths: [{ path: "/months", ...outcome }] },
      ),
    ),
  );
  const widget = document.createElement(WIDGET_TAG) as AgUiWidget;
  widget.setAttribute("data-widgets-url", "/widgets/");
  widget.setAttribute("widget-id", "1");
  widget.catalog = CHART_CATALOG;
  const refreshed = new Promise((resolve) => {
    widget.addEventListener("ag-ui-widget-refreshed", resolve, { once: true });
  });
  column(width).append(widget);
  await refreshed;
  return surfaceOf(widget);
}

async function surfaceOf(element: HTMLElement): Promise<HTMLElement> {
  const find = () => element.shadowRoot?.querySelector<HTMLElement>('[part~="a2ui-surface"]');
  await vi.waitUntil(find);
  // A chart is drawn for the width it has once it was measured.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  return find() as HTMLElement;
}

const one = (surface: HTMLElement, selector: string) =>
  surface.querySelector(selector) as HTMLElement;
const all = (surface: HTMLElement, selector: string) => [...surface.querySelectorAll(selector)];
const chartOf = (surface: HTMLElement) => one(surface, '[data-a2ui-id="chart"]');
const wordsOf = (surface: HTMLElement) =>
  all(surface, "svg text").map(({ textContent }) => textContent);

/** What a person sees of the chart that a sheet decides. */
function look(surface: HTMLElement) {
  const block = one(surface, '[part="chart-block"]');
  const title = getComputedStyle(one(surface, '[part="chart-title"]'));
  const legend = getComputedStyle(one(surface, '[part="chart-legend"]'));
  return {
    width: block.getBoundingClientRect().width,
    strokes: all(surface, "polyline").map((line) => getComputedStyle(line).stroke),
    swatches: all(surface, ".chart-legend-swatch").map((swatch) => {
      const { width, height } = swatch.getBoundingClientRect();
      return [width, height, getComputedStyle(swatch).backgroundColor];
    }),
    title: [title.fontWeight, title.opacity],
    legend: [legend.display, legend.columnGap, legend.opacity],
    drawn: one(surface, "svg").outerHTML,
  };
}

const PLACES = [
  ["<ag-ui-chat>", inChat],
  ["<ag-ui-widget>", inWidget],
] as const;

describe.each(PLACES)("the Chart component in %s", (_, place) => {
  it("paints its lines and its legend in the page's series colours, no wider than the cap", async () => {
    document.body.style.cssText = "--ag-ui-chart-1: rgb(1, 2, 3); --ag-ui-chart-2: rgb(4, 5, 6)";
    const surface = await place(900);
    const seen = look(surface);
    document.body.style.cssText = "";
    expect(seen.strokes).toEqual(["rgb(1, 2, 3)", "rgb(4, 5, 6)"]);
    expect(seen.swatches).toEqual([
      [9, 9, "rgb(1, 2, 3)"],
      [9, 9, "rgb(4, 5, 6)"],
    ]);
    expect(seen.legend[0]).toBe("flex");
    expect(seen.title[0]).toBe("600");
    expect([seen.width, chartOf(surface).getBoundingClientRect().width]).toEqual([480, 480]);
  });

  it("fits a phone, with labels at the size they have anywhere", async () => {
    const surface = await place(375);
    const block = one(surface, '[part="chart-block"]').getBoundingClientRect();
    const room = surface.getBoundingClientRect();
    expect(block.width).toBeGreaterThan(250);
    expect(block.right).toBeLessThanOrEqual(room.right + 0.5);
    expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth + 1);
    const drawn = one(surface, "svg").getBoundingClientRect().width;
    const units = Number(one(surface, "svg").getAttribute("viewBox")?.split(" ")[2]);
    expect(Math.abs(drawn / units - 1)).toBeLessThan(0.03);
  });

  it("puts two in a Row side by side where both have room, else under each other", async () => {
    const chart = fixture.surface.content.a2ui_operations[1]?.updateComponents?.components[2];
    const pair = (align: string) =>
      drawing([
        { id: "root", component: "Row", align, children: ["chart", "other"] },
        chart as Json,
        { ...chart, id: "other" },
      ]);
    const boxes = (surface: HTMLElement) =>
      ["chart", "other"].map((id) =>
        one(surface, `[data-a2ui-id="${id}"]`).getBoundingClientRect(),
      ) as [DOMRect, DOMRect];
    const [left, right] = boxes(await place(800, pair("stretch")));
    expect(right.top).toBe(left.top);
    expect(right.left).toBeGreaterThan(left.right);
    expect(right.width).toBeCloseTo(left.width, 0);
    expect(left.width).toBeGreaterThan(300);

    const narrow = await place(375, pair("start"));
    const [first, second] = boxes(narrow);
    expect(second.top).toBeGreaterThan(first.bottom);
    expect(second.left).toBe(first.left);
    expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth + 1);
  });

  it("is as wide in a Column that aligns to the start, with a long name kept inside", async () => {
    const word = "Reembolsointernacionalextraordinario".repeat(3);
    const chart = fixture.surface.content.a2ui_operations[1]?.updateComponents?.components[2];
    const series = [
      { label: word, field: "total" },
      { label: "Paid", field: "paid" },
    ];
    const surface = await place(
      375,
      drawing([
        { id: "root", component: "Column", align: "start", children: ["chart"] },
        { ...chart, title: word, series } as Json,
      ]),
    );
    expect(chartOf(surface).getBoundingClientRect().width).toBe(
      surface.getBoundingClientRect().width,
    );
    const roomy = await place(
      900,
      drawing([
        { id: "root", component: "Column", align: "start", children: ["chart"] },
        chart as Json,
      ]),
    );
    expect(chartOf(roomy).getBoundingClientRect().width).toBe(480);
    expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth + 1);
    expect(chartOf(surface).scrollWidth).toBeLessThanOrEqual(chartOf(surface).clientWidth + 1);
  });
});

describe("the Chart component in both", () => {
  it.each(["light", "dark"])("is the same chart, drawn and styled, in %s", async (scheme) => {
    document.documentElement.style.colorScheme = scheme;
    const saved = look(await inWidget(900));
    expect(saved).toEqual(look(await inChat(900)));
    expect(new Set(saved.strokes).size).toBe(2);
    expect(saved.strokes).not.toContain("none");
  });
});

describe("a widget's refresh of the chart", () => {
  it("draws the rows it read, not the ones that were saved", async () => {
    outcome = {
      status: "ok",
      value: [
        { month: "Apr", total: 700, paid: 10 },
        { month: "May", total: 640, paid: 20 },
      ],
    };
    const surface = await inWidget(480);
    expect(wordsOf(surface)).toEqual(["0", "700", "Apr", "May"]);
    expect(one(surface, "polyline").getAttribute("points")?.split(" ")).toHaveLength(2);

    outcome = { status: "ok", value: [{ month: "Jun", total: 1250, paid: 30 }] };
    const widget = (surface.getRootNode() as ShadowRoot).host as AgUiWidget;
    await widget.refresh();
    expect(wordsOf(await surfaceOf(widget))).toEqual(["0", "1250", "Jun"]);
  });

  const EMPTY = "This chart has no data to show.";
  const UNDRAWABLE = "This data cannot be drawn as a chart.";
  it.each<[string, Json, string]>([
    ["was refused", { status: "refused" }, EMPTY],
    ["failed", { status: "failed" }, EMPTY],
    ["was emptied", { status: "ok", value: [] }, EMPTY],
    ["lacks a field", { status: "ok", value: [{ month: "Apr", total: 7 }] }, UNDRAWABLE],
    [
      "holds text for an amount",
      { status: "ok", value: [{ month: "Apr", total: "$12.345", paid: 1 }] },
      UNDRAWABLE,
    ],
  ])("says so in the chart's place when the data %s, and draws the rest", async (_, read, said) => {
    outcome = read;
    const surface = await inWidget(375);
    const line = one(surface, '[part="a2ui-notice"]');
    expect(line.textContent).toBe(said);
    expect(chartOf(surface).contains(line)).toBe(true);
    expect(line.getBoundingClientRect().height).toBeGreaterThan(10);
    expect(one(surface, "svg")).toBeNull();
    const title = one(surface, '[part="chart-title"]');
    expect([title.textContent, getComputedStyle(title).fontWeight]).toEqual([
      "Invoiced per month",
      "600",
    ]);
    expect(one(surface, '[data-a2ui-id="title"]').textContent?.trim()).toBe("Invoices");

    outcome = { status: "ok", value: MONTHS };
    const widget = (surface.getRootNode() as ShadowRoot).host as AgUiWidget;
    await widget.refresh();
    expect(all(await surfaceOf(widget), "polyline")).toHaveLength(2);
  });
});
