import { afterEach, expect, it, vi } from "vitest";
import { type AgUiWidget, defineWidget, WIDGET_TAG } from "../../src/widget.js";
import recorded from "../fixtures/widgets.json";

/**
 * Where the focus goes when a refresh finds the widget updated, which takes what had it off the
 * card. What is fetched, and when, is in `tests/ag_ui_widget.test.ts`.
 */

const BASE = "/agent/widgets/";

/** Mount the recorded widget, whose fetch and refreshes answer the versions given, in turn. */
async function mounted(fetched: number[], read: number[]): Promise<AgUiWidget> {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const [answer, versions] =
      init.method === "GET"
        ? [{ ...recorded.detail.body, minRefreshSeconds: 0 }, fetched]
        : [{ paths: [{ path: "/invoices", status: "ok", value: [] }] }, read];
    const version = versions.length > 1 ? versions.shift() : versions[0];
    return new Response(JSON.stringify({ ...answer, title: `Version ${version}`, version }));
  });
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", BASE);
  element.setAttribute("widget-id", "1");
  element.catalog = { catalogId: recorded.detail.body.catalogId, components: {}, renderers: {} };
  document.body.append(element);
  await vi.waitFor(() => expect(title(element)).toBe("Version 1"));
  await element.refresh();
  return element;
}

const find = (element: Element, part: string) =>
  element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
const title = (element: Element) => find(element, "title").textContent;

defineWidget();

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it.each([
  ["a control of the drawing", "surface"],
  ["the Refresh button", "refresh"],
])("puts the focus of %s on the frame, not on the page", async (_, held) => {
  const element = await mounted([1, 2], [1, 1, 2]);
  const part = find(element, held);
  const control = part.matches("button") ? part : (part.querySelector("button") as HTMLElement);
  control.focus();
  expect(element.shadowRoot?.activeElement).toBe(control);

  await element.refresh();
  expect(title(element)).toBe("Version 2");
  expect(document.activeElement).toBe(element);
  expect(element.shadowRoot?.activeElement).toBe(find(element, "widget"));
});

it("leaves the focus where it is on the page", async () => {
  const input = document.body.appendChild(document.createElement("input"));
  const element = await mounted([1, 2], [1, 1, 2]);
  input.focus();
  await element.refresh();
  expect(title(element)).toBe("Version 2");
  expect(document.activeElement).toBe(input);
});
