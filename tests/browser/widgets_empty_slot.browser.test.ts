import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_WIDGET_STRINGS } from "../../src/widget/widget_strings.js";
import { type AgUiWidgets, defineWidgets, WIDGETS_TAG } from "../../src/widget.js";

/**
 * A page's own content in the list's `empty` slot: seen only while the list holds nothing, with the
 * sentence it stands for still said by the list's status region.
 */

const BASE = "/agent/widgets/";

/** The list's next answer: the ids on it, or the status it is refused with. */
let answer: readonly string[] | number;
/** While set, the list's answer waits for it. */
let held: Promise<void> | null;

async function until(check: () => boolean): Promise<void> {
  for (let turn = 0; !check(); turn += 1) {
    expect(turn, check.toString()).toBeLessThan(500);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** The page's content, as a child of the list. */
function content(): HTMLButtonElement {
  const given = document.createElement("button");
  given.slot = "empty";
  given.textContent = "Ask the assistant for a chart";
  return given;
}

function mount(...children: Element[]): AgUiWidgets {
  const element = document.createElement(WIDGETS_TAG) as AgUiWidgets;
  element.setAttribute("data-widgets-url", BASE);
  element.append(...children);
  document.body.append(element);
  return element;
}

const find = (element: Element, part: string) =>
  element.shadowRoot?.querySelector(`[part~="${part}"]`) as HTMLElement;
const sentence = (element: Element) => find(element, "widgets-empty");
const status = (element: Element) => find(element, "widgets-status");
const messages = (element: Element) => find(element, "widgets-messages");
const slot = (element: Element) =>
  element.shadowRoot?.querySelector('slot[name="empty"]') as HTMLSlotElement;
const drawn = (element: AgUiWidgets) => () =>
  status(element).hidden && (element.widgets.length > 0 || !sentence(element).hidden);
/** Whether a sighted person sees the sentence: one that is only heard is clipped to a pixel. */
const seen = (element: HTMLElement) => element.checkVisibility() && element.offsetWidth > 1;

beforeEach(() => {
  defineWidgets();
  answer = [];
  held = null;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url !== BASE) {
      return new Response("{}", { status: 404 });
    }
    await held;
    if (typeof answer === "number") {
      return new Response("{}", { status: answer });
    }
    const rows = answer.map((id) => ({ id, title: id, scope: "personal", mode: "live" }));
    return new Response(JSON.stringify({ widgets: rows }), { status: 200 });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("shows the page's content once the list holds nothing, and not while it is loading", async () => {
  let release = () => {};
  held = new Promise((resolve) => {
    release = resolve;
  });
  const given = content();
  const element = mount(given);
  await until(() => !status(element).hidden);
  expect(given.checkVisibility()).toBe(false);

  release();
  await until(drawn(element));
  expect(given.checkVisibility()).toBe(true);
  expect(seen(sentence(element))).toBe(false);
  // At the top of the element and as wide as itself, as the sentence was.
  expect(given.getBoundingClientRect().top).toBeCloseTo(element.getBoundingClientRect().top, 0);
  expect(given.offsetWidth).toBeLessThan(element.offsetWidth);
});

it("leaves the sentence to be announced, and the page's content out of the status region", async () => {
  const given = content();
  const element = mount(given);
  await until(drawn(element));

  expect(given.assignedSlot).toBe(slot(element));
  expect(given.assignedSlot?.closest('[role="status"]')).toBeNull();
  expect(sentence(element).closest('[role="status"]')).toBe(messages(element));
  expect(sentence(element).textContent).toBe(DEFAULT_WIDGET_STRINGS.noWidgets);
  // Still in the accessibility tree: neither display nor visibility takes it out.
  expect(sentence(element).checkVisibility({ visibilityProperty: true })).toBe(true);
});

it.each([
  ["failed", 500],
  ["is refused", 401],
])("takes the page's content away while the list is read, and once that %s", async (_, code) => {
  const given = content();
  const element = mount(given);
  await until(drawn(element));
  expect(given.checkVisibility()).toBe(true);

  answer = code;
  const reading = element.reload();
  expect(given.checkVisibility()).toBe(false);
  await reading;
  expect(status(element).hidden).toBe(false);
  expect(given.checkVisibility()).toBe(false);
});

it("shows it only once no card is listed", async () => {
  answer = ["sales"];
  const given = content();
  const element = mount(given);
  await until(drawn(element));
  expect(given.checkVisibility()).toBe(false);

  answer = [];
  await element.reload();
  expect(given.checkVisibility()).toBe(true);
});

it("shows the sentence as it was where the page gives nothing", async () => {
  const element = mount();
  await until(drawn(element));

  expect(seen(sentence(element))).toBe(true);
  expect(sentence(element).textContent).toBe(DEFAULT_WIDGET_STRINGS.noWidgets);
  expect(getComputedStyle(slot(element)).display).toBe("none");
  // Nothing of the slot takes room, not even the list's gap.
  expect(element.offsetHeight).toBe(sentence(element).offsetHeight);
  expect(element.shadowRoot?.activeElement).toBeNull();
});

it("swaps the sentence as content is given and taken back", async () => {
  const element = mount();
  await until(drawn(element));

  const given = content();
  element.append(given);
  await until(() => given.checkVisibility());
  expect(seen(sentence(element))).toBe(false);

  given.remove();
  await until(() => seen(sentence(element)));
  expect(getComputedStyle(slot(element)).display).toBe("none");
});

it("moves focus to the status region when the content that has it goes, and not before", async () => {
  const given = content();
  const element = mount(given);
  await until(drawn(element));
  given.focus();
  element.strings = { noWidgets: "Nothing here." };
  expect(document.activeElement).toBe(given);

  answer = ["sales"];
  await element.reload();
  expect(element.shadowRoot?.activeElement).toBe(messages(element));
});

it("draws the focus ring around the page's content, not around the status region it emptied", async () => {
  const element = mount(content());
  await until(drawn(element));

  messages(element).focus();
  expect(messages(element).matches(":focus-visible")).toBe(true);
  expect(getComputedStyle(slot(element)).outlineStyle).toBe("solid");
  expect(getComputedStyle(messages(element)).outlineStyle).toBe("none");
});

it("keeps the focus ring on the status region while it says something", async () => {
  const element = mount(content());
  await until(drawn(element));
  answer = 500;
  await element.reload();

  messages(element).focus();
  expect(getComputedStyle(messages(element)).outlineStyle).toBe("solid");
});
