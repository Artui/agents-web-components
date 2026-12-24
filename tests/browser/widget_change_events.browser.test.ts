import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
  type AgUiWidget,
  type AgUiWidgets,
  defineWidgets,
  WIDGET_TAG,
  WIDGETS_TAG,
} from "../../src/widget.js";
import recorded from "../fixtures/widget_sharing.json";
import widgets from "../fixtures/widgets.json";

/**
 * What a page hears of a delete and a move in a real engine, whose event path and focus across
 * shadow roots happy-dom has not: from the card that leaves the list as it is told, once, with
 * another list and a widget by itself following. The answers are a released django-ag-ui's.
 */

const A = recorded.answers;
const BASE = "/agent/widgets/";

let sent: string[];
let answers: Record<string, { readonly status: number; readonly body: unknown }>;
let listening: AbortController;

const part = (element: HTMLElement, name: string) =>
  element.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
const cards = (list: AgUiWidgets) => [...part(list, "widgets").children] as AgUiWidget[];
const card = (list: AgUiWidgets, id: string) =>
  cards(list).find((each) => each.getAttribute("widget-id") === id) as AgUiWidget;

function mount<T extends HTMLElement>(tag: string, id?: string): T {
  const element = document.createElement(tag) as T & { catalog: unknown };
  element.setAttribute("data-widgets-url", BASE);
  if (id !== undefined) {
    element.setAttribute("widget-id", id);
  }
  element.catalog = { catalogId: widgets.detail.body.catalogId, components: {}, renderers: {} };
  document.body.append(element);
  return element;
}

/** Two lists and one of their widgets by itself, all drawn. */
async function page(id: string) {
  const [list, other] = [mount<AgUiWidgets>(WIDGETS_TAG), mount<AgUiWidgets>(WIDGETS_TAG)];
  const alone = mount<AgUiWidget>(WIDGET_TAG, id);
  await vi.waitFor(() => {
    for (const each of [...cards(list), ...cards(other), alone]) {
      expect(part(each, "saved").checkVisibility()).toBe(true);
    }
    expect([cards(list).length, cards(other).length]).toEqual([7, 7]);
  });
  return { list, other, alone };
}

/** What the document hears of a type: the element it is told by there, and the detail. */
function heard(type: string): { readonly target: unknown; readonly detail: unknown }[] {
  const events: { target: unknown; detail: unknown }[] = [];
  const hear = (event: Event) =>
    events.push({ target: event.target, detail: (event as CustomEvent).detail });
  document.addEventListener(type, hear, { signal: listening.signal });
  return events;
}

beforeEach(() => {
  defineWidgets();
  sent = [];
  answers = { "GET ": A.list };
  listening = new AbortController();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url.slice(BASE.length)}`;
    sent.push(route);
    const answer = answers[route] ?? {
      status: 200,
      body: { ...widgets.detailSnapshot.body, id: url.slice(BASE.length, -1) },
    };
    return new Response(answer.status === 204 ? null : JSON.stringify(answer.body), {
      status: answer.status,
    });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  listening.abort();
  vi.unstubAllGlobals();
});

it("tells the page of a delete once, and takes the widget off the rest of it", async () => {
  answers["DELETE 1/"] = { status: 204, body: null };
  const { list, other, alone } = await page("1");
  const events = heard("ag-ui-widget-deleted");
  const errors = heard("ag-ui-widget-error");
  const before = sent.length;
  await userEvent.click(part(card(list, "1"), "delete"));
  await userEvent.click(part(card(list, "1"), "delete-agree"));
  await vi.waitFor(() => expect(cards(list)).toHaveLength(6));

  expect(events).toEqual([{ target: list, detail: { id: "1" } }]);
  expect(cards(other)).toHaveLength(6);
  expect(part(alone, "status").textContent).toBe("This widget could not be found.");
  expect(part(alone, "retry").checkVisibility()).toBe(true);
  expect(part(alone, "title").checkVisibility()).toBe(false);
  // The person stays where they were: on the next card of the list they pressed Delete in.
  expect(document.activeElement).toBe(list);
  expect(card(list, "2").shadowRoot?.activeElement).toBe(part(card(list, "2"), "widget"));
  expect([sent.slice(before), errors]).toEqual([["DELETE 1/"], []]);
});

it("tells the page of a move once, and marks the widget in the other list", async () => {
  answers["PATCH 1/"] = A.shared;
  const { list, other, alone } = await page("1");
  const events = heard("ag-ui-widget-shared");
  const before = sent.length;
  answers["GET "] = A.listShared;
  await userEvent.click(part(card(list, "1"), "share"));
  await userEvent.click(part(card(list, "1"), "share-agree"));
  await vi.waitFor(() =>
    expect(part(card(other, "1"), "shared-mark").checkVisibility()).toBe(true),
  );

  expect(events).toEqual([{ target: list, detail: { id: "1", shared: true } }]);
  expect([alone.shared, card(other, "1").shared]).toEqual([true, true]);
  expect(sent.slice(before)).toEqual(["PATCH 1/", "GET ", "GET "]);
});
