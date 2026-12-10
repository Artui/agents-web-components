import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ELEMENT_TAG, SHEET_DETENT_EVENT, TOGGLE_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

const PHONE = { width: 390, height: 844 };
const BASIS = PHONE.height - 24;
const STRIP = 68;
const SHIFT_TAB = "{Shift>}{Tab}{/Shift}";

interface Seen {
  readonly detents: number[];
  readonly toggles: boolean[];
}

function mount(attributes: Record<string, string> = {}, open = true): { el: AgUiChat; seen: Seen } {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  if (open) {
    el.setAttribute("data-start-open", "");
  }
  el.setAttribute("data-small-viewport", "sheet");
  el.style.setProperty("--ag-ui-motion", "0s");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  const seen: Seen = { detents: [], toggles: [] };
  el.addEventListener(SHEET_DETENT_EVENT, (event) => {
    seen.detents.push((event as CustomEvent<{ detent: number }>).detail.detent);
  });
  el.addEventListener(TOGGLE_EVENT, (event) => {
    seen.toggles.push((event as CustomEvent<{ collapsed: boolean }>).detail.collapsed);
  });
  document.body.appendChild(el);
  seen.detents.length = 0;
  return { el, seen };
}

function peek(attributes: Record<string, string> = {}, open = true) {
  return mount({ "collapse-to": "peek", ...attributes }, open);
}

function part(el: AgUiChat, name: string): HTMLElement {
  return el.shadowRoot?.querySelector(`[part~="${name}"]`) as HTMLElement;
}

function shown(element: HTMLElement | null): boolean {
  return (
    element?.isConnected === true &&
    getComputedStyle(element).display !== "none" &&
    getComputedStyle(element).visibility !== "hidden"
  );
}

function active(el: AgUiChat): Element | null {
  return el.shadowRoot?.activeElement ?? null;
}

function closeButton(el: AgUiChat): HTMLElement {
  return el.shadowRoot?.querySelector(".header-btn--collapse") as HTMLElement;
}

function esc(target: HTMLElement): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
      cancelable: true,
    }),
  );
}

function pointer(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      clientX: x,
      clientY: y,
      bubbles: true,
      composed: true,
      cancelable: true,
    }),
  );
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Press on `target`, move through `ys` with `gap` ms between them, and let go at the last. */
async function drag(target: HTMLElement, ys: number[], gap = 150): Promise<void> {
  const box = target.getBoundingClientRect();
  const x = box.left + box.width / 2;
  pointer(target, "pointerdown", x, box.top + box.height / 2);
  for (const y of ys) {
    await pause(gap);
    pointer(target, "pointermove", x, y);
  }
  pointer(target, "pointerup", x, ys[ys.length - 1] as number);
}

function pageButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "page";
  document.body.append(button);
  return button;
}

function pageClickable(el: AgUiChat): boolean {
  const above = document.elementFromPoint(PHONE.width / 2, el.getBoundingClientRect().top - 20);
  return above === document.body || above === document.documentElement;
}

function onStrip(el: AgUiChat): void {
  expect(el.collapsed).toBe(true);
  expect(el.hasAttribute("data-sheet-peek")).toBe(true);
  expect(el.hasAttribute("data-sheet")).toBe(false);
  const box = el.getBoundingClientRect();
  expect(box.height).toBeCloseTo(STRIP, 0);
  expect(box.bottom).toBeCloseTo(PHONE.height, 0);
  expect(shown(part(el, "sheet-handle"))).toBe(true);
  expect(shown(part(el, "sheet-strip"))).toBe(true);
  expect(shown(part(el, "header"))).toBe(false);
  expect(shown(part(el, "backdrop"))).toBe(false);
  expect(part(el, "panel").hasAttribute("aria-modal")).toBe(false);
  expect(shown(part(el, "launcher"))).toBe(false);
  expect(pageClickable(el)).toBe(true);
}

describe("the bottom sheet's peek strip (real browser)", () => {
  beforeAll(async () => {
    defineChat();
    await page.viewport(PHONE.width, PHONE.height);
    await vi.waitUntil(() => window.innerWidth === PHONE.width);
  });

  afterEach(async () => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    document.body.innerHTML = "";
    sessionStorage.clear();
    localStorage.clear();
    if (window.innerWidth !== PHONE.width) {
      await page.viewport(PHONE.width, PHONE.height);
      await vi.waitUntil(() => window.innerWidth === PHONE.width);
    }
  });

  it("closes onto a strip at the bottom edge, with the title and the page above usable", () => {
    const { el, seen } = peek({ "title-text": "Helper" });
    closeButton(el).click();
    onStrip(el);
    expect(el.getAttribute("data-collapsed-to")).toBe("peek");
    expect(part(el, "sheet-strip-title").textContent).toContain("Helper");
    expect(seen.toggles).toEqual([true]);
    expect(seen.detents).toEqual([]);
    expect(active(el)).toBe(part(el, "sheet-strip-title"));
  });

  it("follows a live retitle on the strip", () => {
    const { el } = peek({ "title-text": "Helper" }, false);
    el.setAttribute("title-text", "Billing");
    expect(part(el, "sheet-strip-title").textContent).toContain("Billing");
    expect(part(el, "sheet-strip-title").textContent).not.toContain("Helper");
  });

  it("draws no badge at zero unread", () => {
    const { el } = peek({}, false);
    const badge = part(el, "sheet-strip-badge");
    expect(el.unread).toBe(0);
    expect(badge.hidden).toBe(true);
    expect(badge.offsetWidth).toBe(0);
    expect(shown(badge)).toBe(false);
  });

  it("opens from a host call without taking focus off the page to the handle", () => {
    const { el } = peek({}, false);
    const button = pageButton();
    button.focus();
    el.setCollapsed(false);
    expect(el.collapsed).toBe(false);
    expect(active(el)).not.toBe(part(el, "sheet-handle"));
  });

  it("leaves focus on the page when a re-sync finds it already on the strip", () => {
    const { el } = peek({}, false);
    const button = pageButton();
    button.focus();
    el.setAttribute("collapse-to", "bar");
    el.setAttribute("collapse-to", "peek");
    onStrip(el);
    expect(document.activeElement).toBe(button);
  });

  it("mounts on the strip when it starts collapsed, with no launcher or bar drawn", () => {
    const { el } = peek({}, false);
    onStrip(el);
    expect(part(el, "bar").getBoundingClientRect().height).toBe(0);
  });

  it("falls back to the launcher without the sheet, and above the breakpoint", async () => {
    const { el } = peek({ "data-small-viewport": "" }, false);
    expect(el.getAttribute("data-collapsed-to")).toBe("launcher");
    expect(el.hasAttribute("data-sheet-peek")).toBe(false);
    expect(shown(part(el, "launcher"))).toBe(true);
    el.setAttribute("data-small-viewport", "sheet");
    onStrip(el);
    await page.viewport(1024, 800);
    await vi.waitUntil(() => window.innerWidth === 1024);
    await vi.waitUntil(() => !el.hasAttribute("data-sheet-peek"));
    expect(el.getAttribute("data-collapsed-to")).toBe("launcher");
    expect(shown(part(el, "launcher"))).toBe(true);
    expect(shown(part(el, "sheet-strip"))).toBe(false);
  });

  it.each(["bottom-left", "sidebar", "side"])(
    "rests placement %s on the strip too",
    (placement) => {
      const { el } = peek({ placement }, false);
      el.setCollapsed(true);
      onStrip(el);
      expect(el.getBoundingClientRect().width).toBeCloseTo(PHONE.width, 0);
    },
  );

  it("rests sidebar and side on the strip too, with no rail drawn", () => {
    for (const placement of ["sidebar", "side"]) {
      const { el, seen } = peek({ placement });
      closeButton(el).click();
      onStrip(el);
      expect(seen.toggles).toEqual([true]);
      expect(part(el, "rail-label").getBoundingClientRect().width).toBe(0);
      el.remove();
      // The collapsed state persists, so the next placement starts from a clean slate.
      localStorage.clear();
      sessionStorage.clear();
    }
  });

  it("keeps the bar under collapse-to=bar", () => {
    const { el } = mount({ "collapse-to": "bar" }, false);
    expect(el.hasAttribute("data-sheet-peek")).toBe(false);
    expect(shown(part(el, "bar"))).toBe(true);
  });

  it("opens at the first detent on a tap, without focusing the composer", () => {
    const { el, seen } = peek({ "data-sheet-detents": "0.5 1" }, false);
    part(el, "sheet-strip-title").focus();
    part(el, "sheet-strip-title").click();
    expect(el.collapsed).toBe(false);
    expect(el.hasAttribute("data-sheet-peek")).toBe(false);
    expect(el.getBoundingClientRect().height).toBeCloseTo(0.5 * BASIS, 0);
    expect(seen.toggles).toEqual([false]);
    expect(seen.detents).toEqual([0.5]);
    expect(active(el)).toBe(part(el, "sheet-handle"));
    expect(shown(part(el, "header"))).toBe(true);
  });

  it("opens from the handle on the strip, by click and by Arrow Up", () => {
    const { el, seen } = peek({}, false);
    part(el, "sheet-handle").click();
    expect(el.collapsed).toBe(false);
    el.setCollapsed(true);
    onStrip(el);
    part(el, "sheet-handle").dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, composed: true }),
    );
    expect(el.collapsed).toBe(false);
    expect(seen.detents).toEqual([0.6, 0.6]);
  });

  it("opens at the first detent on a swipe up from the strip", async () => {
    const { el, seen } = peek({}, false);
    const strip = part(el, "sheet-strip-title");
    const y = strip.getBoundingClientRect().top;
    await drag(strip, [y - 60, y - 200]);
    expect(el.collapsed).toBe(false);
    expect(seen.toggles).toEqual([false]);
    expect(seen.detents).toEqual([0.6]);
    expect(active(el)).not.toBe(el.shadowRoot?.querySelector("textarea"));
  });

  it("ignores a swipe down and a press that does not travel on the strip", async () => {
    const { el, seen } = peek({}, false);
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const y = box.top + box.height / 2;
    await drag(handle, [y + 30]);
    await drag(handle, [y - 2]);
    expect(el.collapsed).toBe(true);
    expect(seen.toggles).toEqual([]);
  });

  it("settles on the strip on a swipe down from the lowest detent", async () => {
    const { el, seen } = peek();
    await drag(part(el, "sheet-handle"), [700, 820]);
    onStrip(el);
    expect(seen.toggles).toEqual([true]);
    expect(seen.detents).toEqual([]);
  });

  it("snaps back rather than reaching the strip when not dismissible", async () => {
    const { el } = peek({ "data-sheet-dismissible": "false" });
    await drag(part(el, "sheet-handle"), [700, 820]);
    expect(el.collapsed).toBe(false);
    part(el, "backdrop").click();
    expect(el.collapsed).toBe(false);
    esc(part(el, "panel"));
    onStrip(el);
  });

  it("ends on the strip from Esc, the close button and the backdrop, focus on its control", () => {
    const { el } = peek();
    for (const close of [
      () => esc(part(el, "panel")),
      () => closeButton(el).click(),
      () => part(el, "backdrop").click(),
    ]) {
      part(el, "sheet-handle").focus();
      close();
      onStrip(el);
      expect(active(el)).toBe(part(el, "sheet-strip-title"));
      part(el, "sheet-strip-title").click();
    }
  });

  it("stands the strip on the bottom inset and leaves the page unpadded", () => {
    const { el } = peek({}, false);
    el.style.setProperty("--ag-ui-viewport-inset-bottom", "34px");
    expect(el.getBoundingClientRect().bottom).toBeCloseTo(PHONE.height - 34, 0);
    expect(getComputedStyle(el).bottom).toBe("34px");
    expect(getComputedStyle(document.body).paddingBottom).toBe("0px");
    expect(el.getBoundingClientRect().height).toBeCloseTo(STRIP, 0);
  });

  it("shows the unread badge, the running mark and the history button on the strip", async () => {
    const { el } = peek({ endpoint: "/agent/" });
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const handle = makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        emit.text("done");
        await gate;
        emit.textEnd("done");
        emit.runEnd();
      },
    });
    el.agentFactory = () => handle.agent;
    void el.sendMessage("hello");
    await vi.waitUntil(() => el.running);
    el.setCollapsed(true);
    const title = part(el, "sheet-strip-title");
    expect(getComputedStyle(title, "::after").content).toBe('""');
    release();
    await vi.waitUntil(() => !el.running);
    expect(getComputedStyle(title, "::after").content).toBe("none");
    await vi.waitUntil(() => el.unread > 0);
    const badge = part(el, "sheet-strip-badge");
    expect(shown(badge)).toBe(true);
    expect(badge.textContent).toBe("1");
    expect(title.getAttribute("aria-label")).toContain("1");
    const history = part(el, "sheet-strip-history");
    expect(shown(history)).toBe(true);
    const row = part(el, "sheet-strip").getBoundingClientRect();
    for (const child of [title, badge, history]) {
      const box = child.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(row.left);
      expect(box.right).toBeLessThanOrEqual(row.right);
    }
    history.click();
    expect(el.collapsed).toBe(false);
    expect(el.shadowRoot?.querySelector(".drawer")?.hasAttribute("hidden")).toBe(false);
  });

  it("truncates a long title at 320px, keeping each control inside the row, and leaves it at a detent", async () => {
    await page.viewport(320, PHONE.height);
    await vi.waitUntil(() => window.innerWidth === 320);
    const { el } = peek({ "title-text": "A very long assistant title that cannot fit" }, false);
    const badge = part(el, "sheet-strip-badge");
    badge.textContent = "12";
    badge.hidden = false;
    const row = part(el, "sheet-strip").getBoundingClientRect();
    expect(row.left).toBeGreaterThanOrEqual(0);
    expect(row.right).toBeLessThanOrEqual(320);
    expect(row.width).toBeGreaterThan(300);
    for (const name of ["sheet-strip-title", "sheet-strip-badge", "sheet-strip-history"]) {
      const box = part(el, name).getBoundingClientRect();
      expect(box.width).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(row.left);
      expect(box.right).toBeLessThanOrEqual(row.right);
    }
    const label = el.shadowRoot?.querySelector(".sheet-strip-label") as HTMLElement;
    expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);
    part(el, "sheet-strip-title").click();
    expect(el.collapsed).toBe(false);
    expect(getComputedStyle(part(el, "sheet-strip")).display).toBe("none");
  });
});

describe("dimming at the sheet's detents (real browser)", () => {
  beforeAll(async () => {
    defineChat();
    await page.viewport(PHONE.width, PHONE.height);
    await vi.waitUntil(() => window.innerWidth === PHONE.width);
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    document.body.innerHTML = "";
    sessionStorage.clear();
    localStorage.clear();
  });

  it("dims every open detent by default: backdrop, aria-modal and the Tab trap together", async () => {
    pageButton();
    const { el } = mount();
    const panel = part(el, "panel");
    expect(el.getAttribute("data-sheet")).toBe("partial");
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(true);
    expect(shown(part(el, "backdrop"))).toBe(true);
    expect(panel.getAttribute("aria-modal")).toBe("true");
    expect(pageClickable(el)).toBe(false);
    part(el, "sheet-handle").focus();
    await userEvent.keyboard(SHIFT_TAB);
    expect(panel.contains(active(el))).toBe(true);
    part(el, "backdrop").click();
    expect(el.collapsed).toBe(true);
  });

  it("does nothing on a backdrop tap at a dimmed partial detent when not dismissible", () => {
    const { el } = mount({ "data-sheet-dismissible": "false" });
    expect(shown(part(el, "backdrop"))).toBe(true);
    part(el, "backdrop").click();
    expect(el.collapsed).toBe(false);
  });

  it("leaves the detents up to data-sheet-undimmed undimmed and non-modal, as in 0.33.0", async () => {
    const before = pageButton();
    const { el } = mount({ "data-sheet-undimmed": "0.6" });
    const panel = part(el, "panel");
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(false);
    expect(shown(part(el, "backdrop"))).toBe(false);
    expect(panel.hasAttribute("aria-modal")).toBe(false);
    expect(pageClickable(el)).toBe(true);
    part(el, "sheet-handle").focus();
    await userEvent.keyboard(SHIFT_TAB);
    expect(document.activeElement).toBe(before);
    el.setCollapsed(true);
    el.setCollapsed(false);
    part(el, "sheet-handle").dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, composed: true }),
    );
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(true);
    expect(panel.getAttribute("aria-modal")).toBe("true");
  });

  it("ignores a data-sheet-undimmed above the first detent that is not itself a detent", () => {
    const { el } = mount({ "data-sheet-undimmed": "0.8" });
    expect(el.getAttribute("data-sheet")).toBe("partial");
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(true);
    expect(shown(part(el, "backdrop"))).toBe(true);
  });

  it("follows data-sheet-undimmed live, and ignores a value that is not a detent", () => {
    const { el } = mount({ "data-sheet-undimmed": "0.5" });
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(true);
    el.setAttribute("data-sheet-undimmed", "0.6");
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(false);
    expect(shown(part(el, "backdrop"))).toBe(false);
    el.setAttribute("data-sheet-undimmed", "1");
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(false);
    el.removeAttribute("data-sheet-undimmed");
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(true);
  });

  it("fades the backdrop in with a drag from an undimmed detent to a dimmed one", async () => {
    const { el } = mount({ "data-sheet-undimmed": "0.6" });
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    pointer(handle, "pointerdown", x, y);
    pointer(handle, "pointermove", x, y - 0.2 * BASIS);
    const backdrop = part(el, "backdrop");
    expect(shown(backdrop)).toBe(true);
    const opacity = Number(getComputedStyle(backdrop).opacity);
    expect(opacity).toBeGreaterThan(0.3);
    expect(opacity).toBeLessThan(0.7);
    await pause(150);
    pointer(handle, "pointerup", x, y - 0.4 * BASIS);
    expect(el.getAttribute("data-sheet")).toBe("full");
    expect(getComputedStyle(backdrop).opacity).toBe("1");
  });

  it("fades the default backdrop out toward the strip, which is never dimmed", async () => {
    const { el } = peek();
    const handle = part(el, "sheet-handle");
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    pointer(handle, "pointerdown", x, y);
    pointer(handle, "pointermove", x, y + 0.3 * BASIS);
    const opacity = Number(getComputedStyle(part(el, "backdrop")).opacity);
    expect(opacity).toBeGreaterThan(0.3);
    expect(opacity).toBeLessThan(0.7);
    await pause(150);
    pointer(handle, "pointerup", x, PHONE.height - 4);
    onStrip(el);
    expect(el.hasAttribute("data-sheet-dimmed")).toBe(false);
  });
});
