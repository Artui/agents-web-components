import { afterEach, describe, expect, it, vi } from "vitest";
import { CATALOG_COMPONENTS } from "../src/a2ui/catalog_components.js";
import type { ComponentRenderer } from "../src/a2ui/core/component_renderer.js";
import { Surface } from "../src/a2ui/core/surface.js";
import type { SurfaceScope } from "../src/a2ui/core/surface_scope.js";
import { chartComponent } from "../src/a2ui.js";
import { drawSurface } from "./helpers/a2ui_surface.js";

const offered = (title: string) => ({ title, columns: [], rows: [] });

/** Offers its own title, read when it is asked for. */
const Table: ComponentRenderer = ({ title }, scope) => {
  scope.offer(() => offered(String(scope.resolve(title))));
  return document.createElement("table");
};
const renderers = { ...CATALOG_COMPONENTS, ...chartComponent().renderers, Table };
const titles = (surface: Surface) => surface.offers.map((read) => read()?.title);

afterEach(() => document.body.replaceChildren());

describe("SurfaceScope.offer", () => {
  it("is read when it is asked for, in the order of the components, a list's items among them", () => {
    const { surface, model } = drawSurface({
      renderers,
      data: { first: "A", items: [{ name: "B" }, { name: "C" }] },
      components: [
        { id: "root", component: "Column", children: ["one", "list", "last"] },
        { id: "one", component: "Table", title: { "@path": "/first" } },
        { id: "list", component: "List", children: { componentId: "item", path: "/items" } },
        { id: "item", component: "Table", title: { "@path": "name" } },
        { id: "last", component: "Table", title: "D" },
      ],
    });
    expect(titles(surface)).toEqual(["A", "B", "C", "D"]);
    model.set("/first", "Z");
    expect(titles(surface)).toEqual(["Z", "B", "C", "D"]);
    // Drawn again, or gone: what they offered is dropped with them.
    model.set("/items", [{ name: "E" }]);
    expect(titles(surface)).toEqual(["Z", "E", "D"]);
    surface.define([{ id: "root", component: "Table", title: "Only" }]);
    document.body.replaceChildren(surface.draw());
    expect(titles(surface)).toEqual(["Only"]);
    surface.dispose();
    expect(titles(surface)).toEqual([]);
  });

  it("holds one offer for each component, the last, and none of an element taken off the page", () => {
    let scope = null as SurfaceScope | null;
    const { surface, byId } = drawSurface({
      renderers: {
        ...renderers,
        Late: (_, its) => {
          scope = its;
          return document.createElement("div");
        },
      },
      components: [
        { id: "root", component: "Column", children: ["late", "table"] },
        { id: "late", component: "Late" },
        { id: "table", component: "Table", title: "T" },
      ],
    });
    expect(titles(surface)).toEqual(["T"]);
    scope?.offer(() => offered("first"));
    scope?.offer(() => offered("second"));
    expect(titles(surface)).toEqual(["second", "T"]);
    byId("late").remove();
    expect(titles(surface)).toEqual(["T"]);
  });

  it("tells the surface's owner of an offer and of each change of the data", () => {
    const onOffer = vi.fn();
    const surface = new Surface({
      surfaceId: "s",
      catalogId: "c",
      components: renderers,
      functions: {},
      live: true,
      onAction: () => {},
      onError: () => {},
      onOffer,
    });
    surface.define([{ id: "root", component: "Table", title: { "@path": "/t" } }]);
    surface.draw();
    expect(onOffer).toHaveBeenCalledTimes(1);
    surface.model.set("/t", "A");
    expect(onOffer).toHaveBeenCalledTimes(2);
  });
});

describe("what a chart offers", () => {
  const chart = (change: Record<string, unknown>, rows: unknown) => {
    const { surface } = drawSurface({
      renderers,
      data: { rows },
      components: [
        {
          id: "root",
          component: "Chart",
          title: { "@path": "/none" },
          rows: { "@path": "/rows" },
          category: "year",
          series: [
            { label: "Total", field: "total" },
            { label: "Paid", field: "paid" },
          ],
          ...change,
        },
      ],
    });
    return surface.offers[0]?.();
  };
  const YEAR = { key: "year", label: "year" };
  const TOTAL = { key: "total", label: "Total" };
  const PAID = { key: "paid", label: "Paid" };

  it("names its category and its series, and a pie the one series it draws", () => {
    const rows = [{ year: 2026, total: 5, paid: 2 }];
    expect(chart({}, rows)).toEqual({ title: "", columns: [YEAR, TOTAL, PAID], rows });
    expect(chart({ kind: "pie", title: "Share" }, rows)).toEqual({
      title: "Share",
      columns: [YEAR, TOTAL],
      rows,
    });
  });

  it("offers rows it cannot draw, such as a decimal sent as text", () => {
    const rows = [{ year: 2026, total: "12.50", paid: "1.00" }];
    expect(chart({}, rows)?.rows).toEqual(rows);
  });

  it("takes any value an agent may have sent", () => {
    expect(chart({ category: 7, series: "total" }, "none")).toEqual({
      title: "",
      columns: [],
      rows: [],
    });
    expect(chart({ series: [null, { label: "No field" }, TOTAL_ENTRY] }, [null, 3])).toEqual({
      title: "",
      columns: [YEAR, TOTAL],
      rows: [],
    });
  });
});

const TOTAL_ENTRY = { label: "Total", field: "total" };
