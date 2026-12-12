import type { Context } from "@ag-ui/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { A2UI_CATALOG } from "../src/a2ui/a2ui_catalog.js";
import { type A2uiHost, type A2uiHostCatalog, registerA2ui } from "../src/a2ui.js";
import type { ActivityRegistration } from "../src/core/activity_registration.js";
import type { CapabilitiesDocument } from "../src/core/capabilities_document.js";
import fixture from "./fixtures/a2ui_server.json" with { type: "json" };
import { GAUGE_CATALOG } from "./helpers/a2ui_gauge.js";

function host(getCapabilities?: A2uiHost["getCapabilities"]) {
  const registrations: ActivityRegistration[] = [];
  const providers: (() => Context[])[] = [];
  const chat: A2uiHost = {
    registerActivityRenderer: (registration) => registrations.push(registration),
    registerContext: (provider) => {
      providers.push(provider);
      return () => {};
    },
    run: () => Promise.resolve(true),
    ...(getCapabilities === undefined ? {} : { getCapabilities }),
  };
  const posted = () => providers[0]?.()[0]?.value ?? "";
  const render = (content: unknown) =>
    registrations[0]?.render(content, { messageId: "m", previous: null, live: true }) as Element;
  return { chat, registrations, providers, posted, render };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const part = (node: Element, name: string) => node.querySelector(`[part~="${name}"]`);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("registerA2ui with a host catalog", () => {
  it("posts one entry: the basic catalog and the host's components under the host's id", () => {
    const { chat, providers, posted } = host();
    registerA2ui(chat, { catalog: GAUGE_CATALOG });
    expect(providers[0]?.()).toHaveLength(1);
    expect(JSON.parse(posted())).toEqual(JSON.parse(fixture.host.catalog));
  });

  it("draws what the server rendered from that catalog, with the host's renderer", () => {
    const { chat, render } = host();
    const errors: unknown[] = [];
    registerA2ui(chat, { catalog: GAUGE_CATALOG, onError: (error) => errors.push(error) });
    const node = render(fixture.host.surface.content);
    expect(part(node, "a2ui-gauge")?.textContent).toBe("Disk");
    expect(part(node, "a2ui-text")?.textContent).toContain("Storage");
    expect(errors).toEqual([]);
  });

  it("records the server refusing a host component without a required property", () => {
    expect(fixture.host.refusal).toContain("missing required prop 'value'");
  });

  it("draws a surface under the basic id exactly as without a host catalog", () => {
    const basic = host();
    registerA2ui(basic.chat);
    const joined = host();
    registerA2ui(joined.chat, { catalog: GAUGE_CATALOG });
    const drawn = joined.render(fixture.surface.content);
    expect(part(drawn, "a2ui-notice")).toBeNull();
    expect(drawn.outerHTML).toBe(basic.render(fixture.surface.content).outerHTML);
  });

  it("draws a notice for a host component on a surface under the basic id", () => {
    const { chat, render } = host();
    registerA2ui(chat, { catalog: GAUGE_CATALOG, onError: () => {} });
    const content = structuredClone(fixture.host.surface.content);
    for (const operation of content.a2ui_operations) {
      if (operation.createSurface !== undefined) {
        operation.createSurface.catalogId = A2UI_CATALOG.catalogId;
      }
    }
    expect(part(render(content), "a2ui-notice")?.textContent).toContain("Gauge");
  });

  it("draws the notice for an id the host no longer registers", () => {
    const { chat, render } = host();
    const catalog = { ...GAUGE_CATALOG, catalogId: "https://host.example/a2ui/v2/catalog.json" };
    registerA2ui(chat, { catalog, onError: () => {} });
    expect(part(render(fixture.host.surface.content), "a2ui-notice")?.textContent).toContain(
      GAUGE_CATALOG.catalogId,
    );
  });

  const { Gauge } = GAUGE_CATALOG.components;
  const render = GAUGE_CATALOG.renderers["Gauge"];
  it.each<[string, object, string]>([
    ["an empty id", { catalogId: " " }, "needs a catalogId"],
    ["no id", { catalogId: undefined }, "needs a catalogId"],
    ["null components", { components: null }, "needs components"],
    ["no components", { components: undefined }, "needs components"],
    ["components that are an array", { components: [] }, "needs components"],
    ["null renderers", { renderers: null }, "needs renderers"],
    ["no renderers", { renderers: undefined }, "needs renderers"],
    ["the basic id", { catalogId: A2UI_CATALOG.catalogId }, "catalogId of its own"],
    [
      "a basic component's name",
      { components: { Text: Gauge }, renderers: { Text: render } },
      "component Text has the name of a basic one",
    ],
    [
      "a renderer alone under a basic component's name",
      { components: {}, renderers: { Card: render } },
      "component Card has the name of a basic one",
    ],
    ["a renderer without a schema", { components: {} }, "Gauge has a renderer and no schema"],
    ["a schema that is no object", { components: { Gauge: "x" } }, "Gauge has a renderer and no"],
    ["a schema without a renderer", { renderers: {} }, "Gauge has a schema and no renderer"],
    [
      "a name every object inherits, without a renderer",
      { components: { toString: Gauge }, renderers: {} },
      "toString has a schema and no renderer",
    ],
    ["a renderer that is no function", { renderers: { Gauge: {} } }, "Gauge has a schema and no"],
  ])("throws on %s, before it registers anything", (_, change, message) => {
    const { chat, registrations, providers } = host();
    const catalog = { ...GAUGE_CATALOG, ...change } as A2uiHostCatalog;
    expect(() => registerA2ui(chat, { catalog })).toThrow(message);
    expect([registrations, providers]).toEqual([[], []]);
  });

  it("throws on a catalog that is null, naming registerA2ui, and not a bare TypeError", () => {
    const { chat } = host();
    expect(() => registerA2ui(chat, { catalog: null as unknown as A2uiHostCatalog })).toThrow(
      "registerA2ui: the host catalog must be an object",
    );
  });
});

describe("the server's context cap", () => {
  const size = [...fixture.host.catalog].length;
  const declare = (document: object | undefined) =>
    vi.fn(() => Promise.resolve(document as CapabilitiesDocument | undefined));
  const warned = async (getCapabilities?: A2uiHost["getCapabilities"], catalog = GAUGE_CATALOG) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { chat, posted } = host(getCapabilities);
    registerA2ui(chat, { catalog });
    const value = posted();
    posted();
    await settle();
    return { calls: warn.mock.calls.map(([message]) => String(message)), value };
  };

  it("warns once of a catalog one character over, naming both sizes, and posts it whole", async () => {
    const { calls, value } = await warned(declare({ maxContextChars: size - 1 }));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain(`catalog is ${size} characters`);
    expect(calls[0]).toContain(`at most ${size - 1} of`);
    expect(JSON.parse(value)).toEqual(JSON.parse(fixture.host.catalog));
  });

  it("says nothing of a catalog that just fits", async () => {
    expect((await warned(declare({ maxContextChars: size }))).calls).toEqual([]);
  });

  it("counts a character outside the basic plane once, as the server does", async () => {
    const components = {
      Gauge: { ...GAUGE_CATALOG.components["Gauge"], properties: {}, description: "\u{1F600}" },
    };
    const catalog = { ...GAUGE_CATALOG, components } as A2uiHostCatalog;
    const { value } = await warned(undefined, catalog);
    const points = [...value].length;
    expect(value.length).toBe(points + 1);
    expect((await warned(declare({ maxContextChars: points }), catalog)).calls).toEqual([]);
  });

  it.each([
    ["no document", undefined],
    ["a document without the key", {}],
    ["a key that is no integer", { maxContextChars: "10" }],
    ["a fractional key", { maxContextChars: 1.5 }],
    ["a key below 1", { maxContextChars: 0 }],
  ])("says nothing with %s", async (_, document) => {
    expect((await warned(declare(document))).calls).toEqual([]);
  });

  it("says nothing for a host without getCapabilities", async () => {
    expect((await warned()).calls).toEqual([]);
  });

  it.each([
    ["rejects", () => Promise.reject(new Error("offline"))],
    [
      "throws",
      () => {
        throw new Error("no url");
      },
    ],
  ])("posts the entry and leaks nothing when the host's getCapabilities %s", async (_, fail) => {
    const unhandled: unknown[] = [];
    const listen = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", listen);
    try {
      const { calls, value } = await warned(fail as A2uiHost["getCapabilities"]);
      await settle();
      expect(JSON.parse(value)).toEqual(JSON.parse(fixture.host.catalog));
      expect(calls).toEqual([]);
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", listen);
    }
  });

  it("reads the document at a run, never while registering", () => {
    const getCapabilities = declare({});
    const { chat, posted } = host(getCapabilities);
    registerA2ui(chat);
    expect(getCapabilities).not.toHaveBeenCalled();
    posted();
    expect(getCapabilities).toHaveBeenCalledOnce();
  });
});
