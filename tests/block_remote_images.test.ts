import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hostCatalog } from "../src/a2ui/host_catalog.js";
import { type A2uiHost, registerA2ui } from "../src/a2ui.js";
import type { AgUiWidget } from "../src/widget/ag_ui_widget.js";
import { defineWidget } from "../src/widget/define_widget.js";
import recorded from "./fixtures/widgets.json";
import { GAUGE_CATALOG } from "./helpers/a2ui_gauge.js";

/**
 * What blocking an agent's remote images leaves as it was. That no request
 * leaves is asserted in a real browser,
 * tests/browser/remote_images.browser.test.ts.
 */

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("the posted catalog", () => {
  it.each([
    ["the basic catalog", undefined],
    ["a host's catalog", GAUGE_CATALOG],
  ])("is the same with the option and without, for %s", (_, catalog) => {
    const posted = (blockRemoteImages?: boolean): unknown => {
      let read: unknown = null;
      const chat: A2uiHost = {
        registerActivityRenderer: () => {},
        registerContext: (provider) => {
          read = provider();
          return () => {};
        },
        run: () => Promise.resolve(true),
      };
      registerA2ui(chat, {
        ...(catalog === undefined ? {} : { catalog }),
        ...(blockRemoteImages === undefined ? {} : { blockRemoteImages }),
      });
      return read;
    };
    expect(posted(true)).toEqual(posted());
    expect(posted(false)).toEqual(posted());
  });
});

describe("the renderers", () => {
  it("leave every component but Image to the same function", () => {
    const { renderers } = hostCatalog(GAUGE_CATALOG, "test", () => true);
    const plain = hostCatalog(GAUGE_CATALOG).renderers;
    expect([...renderers.keys()]).toEqual([...plain.keys()]);
    for (const [id, components] of renderers) {
      const { Image: _blocking, ...rest } = components;
      const { Image: _loading, ...before } = plain.get(id) ?? {};
      expect(rest).toEqual(before);
    }
  });
});

describe("block-remote-images set on a drawn widget", () => {
  let sent: string[];

  beforeEach(() => {
    defineWidget();
    sent = [];
    vi.stubGlobal("fetch", async (url: string) => {
      sent.push(url);
      const { body } = url.endsWith("refresh/") ? recorded.secondLeg : recorded.detail;
      return new Response(JSON.stringify(body), { status: 200 });
    });
  });

  it("fetches the same widget again, and keeps to the floor of its last refresh", async () => {
    const widget = document.createElement("ag-ui-widget") as AgUiWidget;
    widget.setAttribute("data-widgets-url", "/w/");
    widget.setAttribute("widget-id", "1");
    widget.catalog = { catalogId: recorded.detail.body.catalogId, components: {}, renderers: {} };
    let loads = 0;
    widget.addEventListener("ag-ui-widget-loaded", () => {
      loads += 1;
    });
    document.body.append(widget);
    await new Promise((resolve) =>
      widget.addEventListener("ag-ui-widget-refreshed", resolve, { once: true }),
    );
    expect(sent).toEqual(["/w/1/", "/w/1/refresh/"]);

    widget.setAttribute("block-remote-images", "");
    await vi.waitFor(() => expect(loads).toBe(2));
    await widget.refresh();
    expect(sent).toEqual(["/w/1/", "/w/1/refresh/", "/w/1/"]);

    // Another widget has a floor of its own.
    widget.setAttribute("widget-id", "2");
    await vi.waitFor(() => expect(loads).toBe(3));
    await widget.refresh();
    expect(sent.slice(3)).toEqual(["/w/2/", "/w/2/refresh/"]);
  });
});
