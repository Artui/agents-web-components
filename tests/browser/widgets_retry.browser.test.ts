import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type AgUiWidgets, defineWidgets, WIDGETS_TAG } from "../../src/widget.js";

/**
 * Where the focus is, and what stays on the page, while a list of widgets tries by itself to
 * read itself again. When it tries is `tests/ag_ui_widgets_retry.test.ts`.
 */

const BASE = "/agent/widgets/";

/** The list's answers, `null` a server that is starting; the last one over and over. */
let answers: (readonly string[] | null)[];
let asked: number;

const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
const later = window.setTimeout.bind(window);

/** Wait for what an answer changes: its body is read in time of the browser's own, not the faked one. */
async function until(check: () => boolean): Promise<void> {
  for (let turn = 0; !check(); turn += 1) {
    expect(turn, check.toString()).toBeLessThan(500);
    await new Promise((resolve) => later(resolve, 10));
  }
}

function mount(): AgUiWidgets {
  const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  element.setAttribute("data-widgets-url", BASE);
  document.body.append(element);
  return element;
}

const find = (element: Element, part: string) =>
  element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
const cards = (element: AgUiWidgets) => [...find(element, "widgets").children];
const said = (element: AgUiWidgets) => find(element, "widgets-status").textContent ?? "";
/** How many tries were planned: each asks for one random number. */
const planned = () => vi.mocked(Math.random).mock.calls.length;
const trying = (element: AgUiWidgets) => () => said(element).endsWith("Trying again...");

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0);
  defineWidgets();
  asked = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url !== BASE) {
      // A widget that is gone still has its card in the list.
      return new Response("{}", { status: 404 });
    }
    asked += 1;
    const ids = answers.length > 1 ? answers.shift() : answers[0];
    const rows = ids?.map((id) => ({ id, title: id, scope: "personal", mode: "live" }));
    return new Response(JSON.stringify({ widgets: rows }), { status: ids ? 200 : 503 });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("keeps the focus on Try again through its tries, and in the list once its cards are there", async () => {
  answers = [null, null, ["1", "2"]];
  const element = mount();
  await until(trying(element));
  const button = find(element, "widgets-retry");
  button.focus();
  await pass(2);
  await until(() => planned() === 2);
  expect(element.shadowRoot?.activeElement).toBe(button);
  await pass(4);
  await until(() => cards(element).length === 2);
  expect(button.checkVisibility()).toBe(false);
  expect(document.activeElement).toBe(element);
  expect(element.shadowRoot?.activeElement).toBe(find(element, "widgets-messages"));
});

it("keeps the focus in a card while a later read is tried again, and once it is drawn", async () => {
  answers = [["1", "2"], null, null, ["2", "3"]];
  const element = mount();
  await until(() => cards(element).length === 2);
  const kept = cards(element)[1] as Element;
  const frame = find(kept, "widget");
  frame.focus();
  await element.reload();
  expect(find(element, "widgets-retry").checkVisibility()).toBe(true);
  await pass(2);
  await until(() => planned() === 2);
  expect(cards(element)).toHaveLength(2);
  expect(kept.shadowRoot?.activeElement).toBe(frame);
  await pass(4);
  await until(() => said(element) === "");
  expect(cards(element)[0]).toBe(kept);
  expect(cards(element)[1]?.getAttribute("widget-id")).toBe("3");
  expect(kept.shadowRoot?.activeElement).toBe(frame);
});

it("keeps a try that waits when the list is moved within the page", async () => {
  answers = [null, ["1"]];
  const element = mount();
  await until(trying(element));
  await pass(1);
  const place = document.createElement("div");
  document.body.append(place);
  place.append(element);
  await pass(0.9);
  expect(asked).toBe(1);
  await pass(0.1);
  await until(() => cards(element).length === 1);
  expect(asked).toBe(2);
});
