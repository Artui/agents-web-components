import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ELEMENT_TAG, MESSAGE_ROLE } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * Focus into the composer, and the length counter's place in the tool row.
 *
 * Focus is a browser behaviour happy-dom does not model (the focus order,
 * what a click focuses), so every claim about where focus lands is made
 * here, against a real focus model.
 */

const settle = (): Promise<null> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

/** Long enough for an opening panel's visibility transition to turn it visible. */
async function frames(count = 4): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await settle();
  }
}

function create(attrs: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  return el;
}

function mount(attrs: Record<string, string> = {}): AgUiChat {
  const el = create(attrs);
  document.body.appendChild(el);
  return el;
}

function part<T extends HTMLElement>(el: AgUiChat, selector: string): T {
  const found = el.shadowRoot?.querySelector<T>(selector);
  if (found === null || found === undefined) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

function focused(el: AgUiChat): Element | null {
  return el.shadowRoot?.activeElement ?? null;
}

/** A button on the page, outside the chat, holding focus. */
function pageButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "page";
  document.body.prepend(button);
  button.focus();
  return button;
}

beforeAll(async () => {
  defineChat();
  await page.viewport(1280, 800);
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
});

describe("focus into the composer", () => {
  it("chat.focus() lands in the composer", async () => {
    const el = mount({ "data-start-open": "" });
    await settle();
    el.focus();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("chat.focus() while collapsed waits for the panel to open", async () => {
    const el = mount();
    await settle();
    expect(el.collapsed).toBe(true);
    el.focus();
    expect(focused(el)).toBe(null);
    el.setCollapsed(false);
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("focusComposer() straight after opening a collapsed panel lands in the composer", async () => {
    const el = mount();
    await settle();
    expect(el.collapsed).toBe(true);
    el.setCollapsed(false);
    el.focusComposer();
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("chatAbout() straight after opening a collapsed panel lands in the composer", async () => {
    const el = mount();
    await settle();
    expect(el.collapsed).toBe(true);
    el.setCollapsed(false);
    el.chatAbout({ id: "7", title: "Stock", include: "both" });
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("a control focused straight after asking for the composer keeps focus", async () => {
    const el = mount();
    await settle();
    el.setCollapsed(false);
    el.focusComposer();
    const other = pageButton();
    await frames(12);
    expect(document.activeElement).toBe(other);
    // The wish was dropped with the retry, not kept for the next open.
    el.setCollapsed(true);
    other.focus();
    el.setCollapsed(false);
    await frames();
    expect(document.activeElement).toBe(other);
  });

  it("a control inside another element's shadow root keeps focus the same way", async () => {
    const el = mount();
    await settle();
    const host = document.createElement("div");
    const inner = document.createElement("button");
    host.attachShadow({ mode: "open" }).append(inner);
    document.body.prepend(host);
    el.setCollapsed(false);
    el.focusComposer();
    inner.focus();
    await frames(12);
    expect(host.shadowRoot?.activeElement).toBe(inner);
  });

  it("focus reported nowhere for a frame is not a move", async () => {
    const el = mount({ "data-start-open": "" });
    await settle();
    const box = part<HTMLTextAreaElement>(el, "textarea");
    // Refused by a disabled field, not by an opening panel, which turns visible on the clock
    // rather than after a set number of frames.
    box.disabled = true;
    pageButton();
    el.focusComposer();
    expect(focused(el)).toBe(null);
    // The one retry frame: focus reads as nowhere, and the field can take it.
    box.disabled = false;
    Object.defineProperty(document, "activeElement", { get: () => null, configurable: true });
    await settle();
    Reflect.deleteProperty(document, "activeElement");
    expect(focused(el)).toBe(box);
  });

  it("focus falling to the page body is not a move", async () => {
    const el = mount();
    await settle();
    const other = pageButton();
    el.setCollapsed(false);
    el.focusComposer();
    other.blur();
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("focus moving inside the panel is not a move", async () => {
    const el = mount();
    await settle();
    const box = part<HTMLTextAreaElement>(el, "textarea");
    box.disabled = true;
    pageButton();
    el.setCollapsed(false);
    el.focusComposer();
    await frames(3);
    part<HTMLButtonElement>(el, ".header-btn").focus();
    expect(focused(el)).toBe(part(el, ".header-btn"));
    box.disabled = false;
    await frames();
    expect(focused(el)).toBe(box);
  });

  it("opening from the focused launcher button still lands in the composer", async () => {
    const el = mount();
    await settle();
    part<HTMLButtonElement>(el, ".launcher").focus();
    el.setCollapsed(false);
    el.focusComposer();
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("chatAbout() from a button in a widget's shadow root lands in the composer", async () => {
    const el = mount();
    await settle();
    const host = document.createElement("div");
    const press = document.createElement("button");
    host.attachShadow({ mode: "open" }).append(press);
    document.body.prepend(host);
    press.focus();
    el.setCollapsed(false);
    el.chatAbout({ id: "7", title: "Stock", include: "both" });
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("mounting and moving the element take no focus", async () => {
    const button = pageButton();
    const el = mount({ "data-start-open": "" });
    await settle();
    await settle();
    expect(document.activeElement).toBe(button);
    el.remove();
    document.body.appendChild(el);
    await settle();
    await settle();
    expect(document.activeElement).toBe(button);
  });

  it("a click on transcript text leaves focus off the composer, and keeps a selection", async () => {
    const el = mount({ "data-start-open": "" });
    await settle();
    el.appendMessage(MESSAGE_ROLE.ASSISTANT, "Words to select in the transcript.");
    await settle();
    const bubble = [...(el.shadowRoot?.querySelectorAll<HTMLElement>(".messages p") ?? [])].find(
      (node) => node.textContent?.startsWith("Words"),
    );
    if (bubble === undefined) {
      throw new Error("no assistant paragraph");
    }
    await userEvent.dblClick(bubble, { position: { x: 8, y: bubble.offsetHeight / 2 } });
    expect(focused(el)).not.toBe(part(el, "textarea"));
    expect(document.getSelection()?.toString()).toBe("Words");
  });

  it("Tab from the page into the element reaches its first header button", async () => {
    const button = pageButton();
    const el = mount({ "data-start-open": "" });
    await settle();
    expect(document.activeElement).toBe(button);
    await userEvent.tab();
    expect(document.activeElement).toBe(el);
    expect(focused(el)).toBe(part(el, ".header-btn"));
  });

  it("focusComposer() after connect focuses now", async () => {
    const el = mount({ "data-start-open": "" });
    await settle();
    pageButton();
    el.focusComposer();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("focusComposer() before connect focuses once the composer is built", async () => {
    const el = create({ "data-start-open": "" });
    el.focusComposer();
    document.body.appendChild(el);
    await settle();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("focusComposer() while collapsed focuses when the panel opens, once", async () => {
    const el = mount();
    await settle();
    expect(el.collapsed).toBe(true);
    el.focusComposer();
    expect(focused(el)).toBe(null);
    el.setCollapsed(false);
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
    el.setCollapsed(true);
    const button = pageButton();
    el.setCollapsed(false);
    await frames();
    expect(document.activeElement).toBe(button);
  });

  it("data-autofocus focuses the composer on every open; without it opening moves nothing", async () => {
    const plain = mount();
    await settle();
    const button = pageButton();
    plain.setCollapsed(false);
    await frames();
    expect(document.activeElement).toBe(button);
    plain.remove();
    sessionStorage.clear();

    const el = mount({ "data-autofocus": "" });
    await settle();
    expect(el.collapsed).toBe(true);
    button.focus();
    el.setCollapsed(false);
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
    el.setCollapsed(true);
    button.focus();
    el.setCollapsed(false);
    await frames();
    expect(focused(el)).toBe(part(el, "textarea"));
  });

  it("data-autofocus does not take focus back when setCollapsed(false) finds the panel open", async () => {
    const el = mount({ "data-start-open": "", "data-autofocus": "" });
    await settle();
    expect(focused(el)).toBe(part(el, "textarea"));
    const button = pageButton();
    el.setCollapsed(false);
    await frames();
    expect(document.activeElement).toBe(button);
  });

  it("a refused focus is retried for ten frames and then given up", async () => {
    const el = mount();
    await settle();
    const box = part<HTMLTextAreaElement>(el, "textarea");
    let tries = 0;
    const focus = box.focus.bind(box);
    box.focus = (options?: FocusOptions) => {
      tries += 1;
      focus(options);
    };
    // A field that cannot take focus, so every try is refused.
    box.disabled = true;
    el.focusComposer();
    expect(tries).toBe(0);
    el.setCollapsed(false);
    await frames(30);
    // The try on opening, then one a frame for the ten frames the retry is bounded to.
    expect(tries).toBe(11);
    await frames(10);
    expect(tries).toBe(11);
  });

  it("data-autofocus on markup that starts open focuses on connect", async () => {
    const el = mount({ "data-start-open": "", "data-autofocus": "" });
    await settle();
    expect(focused(el)).toBe(part(el, "textarea"));
  });
});

describe("the length counter", () => {
  it("sits in the tool row beside Send at the narrowest panel, without overlap", async () => {
    const el = mount({ "data-start-open": "", placement: "inline", maxlength: "500" });
    el.style.width = "240px";
    await settle();
    el.draft = "x".repeat(480);
    await settle();
    const tools = part(el, ".composer-tools").getBoundingClientRect();
    const counter = part(el, ".composer-counter").getBoundingClientRect();
    const send = part(el, ".send").getBoundingClientRect();
    expect(counter.width).toBeGreaterThan(0);
    expect(counter.left).toBeGreaterThanOrEqual(tools.left);
    expect(counter.right).toBeLessThanOrEqual(send.left + 0.5);
    expect(send.right).toBeLessThanOrEqual(tools.right + 0.5);
    expect(part(el, ".composer-counter").textContent).toBe("480 / 500");
  });

  it("reads in the danger colour only over the limit", async () => {
    const el = mount({ "data-start-open": "", maxlength: "10" });
    await settle();
    el.draft = "x".repeat(9);
    const counter = part(el, ".composer-counter");
    const near = getComputedStyle(counter).color;
    el.draft = "x".repeat(11);
    expect(getComputedStyle(counter).color).not.toBe(near);
  });
});
