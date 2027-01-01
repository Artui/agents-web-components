import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ELEMENT_TAG, ROUTINES_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineRoutines } from "../../src/routines/define_routines.js";

/** What a panel draws before its list, and before its own chunk and rules, as a browser lays it out. */

const CHUNK = "../../src/ui/routines/routines_panel.js";

/** An element in a column of 240px whose routines never answer. */
function mount(tag: string): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-routines-url", "/routines/");
  el.style.width = "240px";
  if (tag === ELEMENT_TAG) {
    el.style.height = "500px";
  }
  document.body.append(el);
  return el;
}

const find = (el: HTMLElement, selector: string) =>
  (el.shadowRoot as ShadowRoot).querySelector<HTMLElement>(`.panel-view ${selector}`);

function expectInside(el: HTMLElement, child: HTMLElement): void {
  const box = el.getBoundingClientRect();
  const { left, right, bottom, height } = child.getBoundingClientRect();
  expect(height).toBeGreaterThan(0);
  expect(left).toBeGreaterThanOrEqual(box.left);
  expect(right).toBeLessThanOrEqual(box.right);
  expect(bottom).toBeLessThanOrEqual(box.bottom);
}

beforeAll(async () => {
  defineChat();
  defineRoutines();
  await page.viewport(1280, 800);
});

beforeEach(() => {
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
});

afterEach(() => {
  vi.doUnmock(CHUNK);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([ELEMENT_TAG, ROUTINES_TAG])("the routines in <%s> before their list", (tag) => {
  it("show their title at once and then a muted line with the spinner", async () => {
    const el = mount(tag);
    if (tag === ELEMENT_TAG) {
      (el as AgUiChat).openRoutines();
    }
    expectInside(el, find(el, ".panel-view-title") as HTMLElement);
    await vi.waitFor(() => expect(find(el, ".busy-spinner")).not.toBeNull());
    const ring = find(el, ".busy-spinner") as HTMLElement;
    const line = ring.parentElement as HTMLElement;
    expectInside(el, line);
    expect(ring.offsetWidth).toBe(Number.parseFloat(getComputedStyle(line).fontSize));
    expect(getComputedStyle(ring).animationName).toBe("ag-ui-busy-spin");
    expect(getComputedStyle(line).margin).toBe("0px");
    expect(getComputedStyle(line).color).not.toBe(getComputedStyle(el).color);
  });
});

describe("a chat whose panel's chunk failed", () => {
  it("draws the line and the button without the panel's own rules, and works on the keyboard", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.doMock(CHUNK, () => {
      throw new Error("chunk missing");
    });
    const el = mount(ELEMENT_TAG) as AgUiChat;
    el.openRoutines();
    await vi.waitFor(() => expect(find(el, '[part="editor-retry"]')).not.toBeNull());
    const line = find(el, '[part="editor-unavailable"]') as HTMLElement;
    const button = find(el, '[part="editor-retry"]') as HTMLElement;
    expectInside(el, line);
    expectInside(el, button);
    expect(getComputedStyle(line).margin).toBe("0px");
    expect(button.getBoundingClientRect().top - line.getBoundingClientRect().bottom).toBe(12);
    expect(getComputedStyle(button).borderTopStyle).toBe("solid");

    vi.doUnmock(CHUNK);
    const width = button.offsetWidth;
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.offsetWidth).toBe(width);
    await userEvent.keyboard("{Escape}");
    expect(find(el, '[part="editor-retry"]')).toBeNull();
    expect((el.shadowRoot as ShadowRoot).activeElement?.tagName).toBe("TEXTAREA");
  });
});
