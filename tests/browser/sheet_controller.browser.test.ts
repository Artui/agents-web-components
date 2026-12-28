import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ELEMENT_TAG, SHEET_DETENT_EVENT, TOGGLE_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";
import { MentionsServer } from "../helpers/mentions_server.js";

/**
 * The sheet as the element draws it at phone width: opened, stepped, closed,
 * made modal at the full detent, and dropped when the width crosses the cut.
 */

const PHONE = { width: 390, height: 844 };
const BASIS = PHONE.height - 24;
const SHIFT_TAB = "{Shift>}{Tab}{/Shift}";

function mount(attributes: Record<string, string> = {}, open = true): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  if (open) {
    el.setAttribute("data-start-open", "");
  }
  el.setAttribute("data-small-viewport", "sheet");
  el.style.setProperty("--ag-ui-motion", "0s");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  document.body.appendChild(el);
  return el;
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

function arrow(el: AgUiChat, key: "ArrowUp" | "ArrowDown"): void {
  part(el, "sheet-handle").dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, composed: true, cancelable: true }),
  );
}

function detents(el: AgUiChat): number[] {
  const seen: number[] = [];
  el.addEventListener(SHEET_DETENT_EVENT, (event) => {
    seen.push((event as CustomEvent<{ detent: number }>).detail.detent);
  });
  return seen;
}

function pageButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.textContent = "page";
  document.body.append(button);
  return button;
}

/** Start a run that stays in flight until `release`, and count the times it is aborted. */
async function midRun(el: AgUiChat) {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const handle = makeFakeAgent({
    script: async (emit) => {
      emit.runStart();
      emit.text("partial");
      await gate;
    },
  });
  el.agentFactory = () => handle.agent;
  void el.sendMessage("hello");
  await vi.waitUntil(() => el.running);
  return { handle, release };
}

/** The closed drawer stays laid out and is hidden by visibility, which `shown` cannot see. */
function visible(element: HTMLElement): boolean {
  return getComputedStyle(element).visibility === "visible";
}

function focusIn(el: AgUiChat, container: HTMLElement): boolean {
  return container.contains(el.shadowRoot?.activeElement ?? null);
}

async function frame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
}

describe("the bottom sheet controller (real browser)", () => {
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

  it("opens at the first detent in the connecting task, with the page undimmed above it", () => {
    const el = mount({ "data-sheet-undimmed": "0.6" });
    expect(el.getAttribute("data-sheet")).toBe("partial");
    const box = el.getBoundingClientRect();
    expect(box.height).toBeCloseTo(0.6 * BASIS, 0);
    expect(box.bottom).toBeCloseTo(PHONE.height, 0);
    expect(shown(part(el, "sheet-handle"))).toBe(true);
    expect(shown(part(el, "backdrop"))).toBe(false);
    const above = document.elementFromPoint(PHONE.width / 2, box.top - 40);
    expect([document.body, document.documentElement]).toContain(above);
    expect(part(el, "panel").getAttribute("role")).toBe("dialog");
    expect(part(el, "panel").hasAttribute("aria-modal")).toBe(false);
  });

  it("keeps the full-screen phone shape without data-small-viewport=sheet", () => {
    const el = mount({ "data-small-viewport": "" });
    expect(el.hasAttribute("data-sheet")).toBe(false);
    expect(el.getBoundingClientRect().height).toBeCloseTo(PHONE.height, 0);
    expect(part(el, "sheet-handle")).toBeNull();
    expect(part(el, "panel").hasAttribute("role")).toBe(false);
  });

  it("leaves page and embedded alone", () => {
    for (const placement of ["page", "embedded"]) {
      const el = mount({ placement });
      expect(el.hasAttribute("data-sheet")).toBe(false);
      expect(part(el, "sheet-handle")).toBeNull();
      el.remove();
    }
  });

  it("rests at the host's own first detent from the first paint, and follows a live change", () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    const seen = detents(el);
    el.setAttribute("data-start-open", "");
    el.setAttribute("data-small-viewport", "sheet");
    el.setAttribute("data-sheet-detents", "0.5 1");
    document.body.appendChild(el);
    expect(el.style.getPropertyValue("--_sheet-detent")).toBe("0.5");
    expect(seen).toEqual([0.5]);
    el.setAttribute("data-sheet-detents", "0.3, 1");
    expect(el.style.getPropertyValue("--_sheet-detent")).toBe("0.3");
    expect(seen).toEqual([0.5, 0.3]);
  });

  it("steps with the handle's arrows and is modal only above the undimmed detent", () => {
    const el = mount({ "data-sheet-undimmed": "0.6" });
    const seen = detents(el);
    const panel = part(el, "panel");
    arrow(el, "ArrowUp");
    expect(el.getAttribute("data-sheet")).toBe("full");
    expect(panel.getAttribute("aria-modal")).toBe("true");
    expect(shown(part(el, "backdrop"))).toBe(true);
    expect(el.getBoundingClientRect().height).toBeCloseTo(BASIS, 0);
    arrow(el, "ArrowDown");
    expect(el.getAttribute("data-sheet")).toBe("partial");
    expect(panel.hasAttribute("aria-modal")).toBe(false);
    expect(shown(part(el, "backdrop"))).toBe(false);
    arrow(el, "ArrowDown");
    expect(seen).toEqual([1, 0.6]);
  });

  it("wraps Tab at the full detent and lets it leave at an undimmed one", async () => {
    const before = pageButton();
    const el = mount({ "data-sheet-undimmed": "0.6" });
    const handle = part(el, "sheet-handle");
    handle.focus();
    await userEvent.keyboard(SHIFT_TAB);
    expect(document.activeElement).toBe(before);
    arrow(el, "ArrowUp");
    handle.focus();
    await userEvent.keyboard(SHIFT_TAB);
    expect(el.shadowRoot?.activeElement).toBe(el.shadowRoot?.querySelector(".send"));
  });

  it("keeps Tab inside the full sheet, past the closed drawer's hidden buttons", async () => {
    pageButton();
    const el = mount({ "data-sheet-detents": "1" });
    pageButton();
    const handle = part(el, "sheet-handle");
    const send = el.shadowRoot?.querySelector(".send") as HTMLButtonElement;
    send.focus();
    await userEvent.keyboard("{Tab}");
    expect(el.shadowRoot?.activeElement).toBe(handle);
    await userEvent.keyboard(SHIFT_TAB);
    expect(el.shadowRoot?.activeElement).toBe(send);
  });

  it("closes from the launcher's open back to the launcher, focus included", async () => {
    const el = mount({}, false);
    const toggles: boolean[] = [];
    el.addEventListener(TOGGLE_EVENT, (event) => {
      toggles.push((event as CustomEvent<{ collapsed: boolean }>).detail.collapsed);
    });
    expect(el.collapsed).toBe(true);
    expect(el.hasAttribute("data-sheet")).toBe(false);
    const launcher = part(el, "launcher");
    launcher.focus();
    launcher.click();
    expect(el.getAttribute("data-sheet")).toBe("partial");
    arrow(el, "ArrowUp");
    esc(part(el, "sheet-handle"));
    expect(el.collapsed).toBe(true);
    expect(el.hasAttribute("data-sheet")).toBe(false);
    expect(part(el, "panel").hasAttribute("aria-modal")).toBe(false);
    expect(toggles).toEqual([false, true]);
    await frame();
    expect(el.shadowRoot?.activeElement).toBe(launcher);
  });

  it("closes from the close button whether or not the sheet is dismissible", () => {
    const el = mount({ "data-sheet-dismissible": "false" });
    part(el, "collapse-button").click();
    expect(el.collapsed).toBe(true);
    expect(el.hasAttribute("data-sheet")).toBe(false);
  });

  it("closes on Esc when not dismissible", () => {
    const el = mount({ "data-sheet-dismissible": "false" });
    esc(part(el, "panel"));
    expect(el.collapsed).toBe(true);
  });

  it("leaves Esc alone on a wide screen", async () => {
    await page.viewport(1280, 800);
    await vi.waitUntil(() => window.innerWidth === 1280);
    const el = mount();
    esc(part(el, "panel"));
    expect(el.collapsed).toBe(false);
  });

  it("takes Esc one step at a time: the palette, the run, then the sheet", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const el = mount({
      endpoint: "/agent/",
      "data-skills": JSON.stringify([{ name: "sum", title: "Sum", prompt: "Sum it." }]),
      "data-slash-commands": "true",
    });
    const handle = makeFakeAgent({
      script: async (emit) => {
        emit.runStart();
        emit.text("partial");
        await gate;
      },
    });
    el.agentFactory = () => handle.agent;
    void el.sendMessage("hello");
    await vi.waitUntil(() => el.running);
    const input = el.shadowRoot?.querySelector(".input") as HTMLTextAreaElement;
    const palette = el.shadowRoot?.querySelector(".skill-palette") as HTMLElement;
    input.value = "/";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    // The palette's drawing is its own chunk: a "/" typed before it lands opens it then.
    await vi.waitUntil(() => !palette.hidden);
    esc(input);
    expect(palette.hidden).toBe(true);
    expect(handle.abortRuns).toBe(0);
    esc(input);
    release();
    expect(handle.abortRuns).toBe(1);
    expect(el.collapsed).toBe(false);
    expect(el.getAttribute("data-sheet")).toBe("partial");
    await vi.waitUntil(() => !el.running);
    esc(input);
    expect(el.collapsed).toBe(true);
  });

  it("closes the history drawer before the sheet", () => {
    const el = mount();
    el.openThreads();
    const drawerPanel = part(el, "drawer-panel");
    expect(shown(drawerPanel)).toBe(true);
    esc(drawerPanel);
    expect(el.collapsed).toBe(false);
    esc(part(el, "panel"));
    expect(el.collapsed).toBe(true);
  });

  it("takes Esc in the drawer mid-run as the stop, then the drawer, then the sheet", async () => {
    const el = mount({ endpoint: "/agent/" });
    const run = await midRun(el);
    const input = el.shadowRoot?.querySelector(".input") as HTMLTextAreaElement;
    input.focus();
    el.openThreads();
    const drawerPanel = part(el, "drawer-panel");
    expect(focusIn(el, drawerPanel)).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(run.handle.abortRuns).toBe(1);
    expect(visible(drawerPanel)).toBe(true);
    run.release();
    await vi.waitUntil(() => !el.running);
    expect(focusIn(el, drawerPanel)).toBe(true);
    await userEvent.keyboard("{Escape}");
    await vi.waitUntil(() => !visible(drawerPanel));
    expect(el.collapsed).toBe(false);
    expect(focusIn(el, part(el, "panel"))).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(el.collapsed).toBe(true);
  });

  it.each([true, false])("closes the mentions menu alone on Esc, mid-run %s", async (running) => {
    const mentions = new MentionsServer();
    vi.stubGlobal("fetch", mentions.fetch);
    const el = mount({ endpoint: "/agent/", "data-mentions-url": "/agent/mentions/" });
    await vi.waitUntil(() => mentions.requests.length === 1);
    const run = running ? await midRun(el) : null;
    const input = el.shadowRoot?.querySelector(".input") as HTMLTextAreaElement;
    input.focus();
    await userEvent.keyboard("@");
    const menu = part(el, "mention-palette");
    await vi.waitUntil(() => shown(menu));
    await userEvent.keyboard("{Escape}");
    expect(shown(menu)).toBe(false);
    expect(run?.handle.abortRuns ?? 0).toBe(0);
    expect(el.running).toBe(running);
    expect(el.collapsed).toBe(false);
    run?.release();
    vi.unstubAllGlobals();
  });

  it("stops the run on Esc from the handle and keeps the sheet open", async () => {
    const el = mount({ endpoint: "/agent/" });
    const run = await midRun(el);
    const grip = part(el, "sheet-handle");
    grip.focus();
    expect(el.shadowRoot?.activeElement).toBe(grip);
    await userEvent.keyboard("{Escape}");
    expect(run.handle.abortRuns).toBe(1);
    expect(el.collapsed).toBe(false);
    expect(el.getAttribute("data-sheet")).toBe("partial");
    run.release();
  });

  it("only closes the drawer on Esc mid-run when the panel is no sheet", async () => {
    const el = mount({ endpoint: "/agent/", "data-small-viewport": "" });
    const run = await midRun(el);
    el.openThreads();
    const drawerPanel = part(el, "drawer-panel");
    expect(focusIn(el, drawerPanel)).toBe(true);
    await userEvent.keyboard("{Escape}");
    await vi.waitUntil(() => !visible(drawerPanel));
    expect(run.handle.abortRuns).toBe(0);
    expect(el.running).toBe(true);
    expect(el.collapsed).toBe(false);
    run.release();
  });

  it("drops the dialog, trap and backdrop across the cut at the full detent, and comes back", async () => {
    const el = mount();
    arrow(el, "ArrowUp");
    const panel = part(el, "panel");
    await page.viewport(800, PHONE.height);
    await vi.waitUntil(() => !el.hasAttribute("data-narrow"));
    expect(el.hasAttribute("data-sheet")).toBe(false);
    expect(panel.hasAttribute("role")).toBe(false);
    expect(panel.hasAttribute("aria-modal")).toBe(false);
    expect(part(el, "sheet-handle")).toBeNull();
    expect(part(el, "backdrop")).toBeNull();
    expect(el.collapsed).toBe(false);
    await page.viewport(PHONE.width, PHONE.height);
    await vi.waitUntil(() => el.hasAttribute("data-narrow"));
    expect(el.getAttribute("data-sheet")).toBe("partial");
  });

  it("follows data-small-viewport and the placement live", () => {
    const el = mount();
    el.removeAttribute("data-small-viewport");
    expect(el.hasAttribute("data-sheet")).toBe(false);
    expect(part(el, "sheet-handle")).toBeNull();
    el.setAttribute("data-small-viewport", "sheet");
    expect(el.getAttribute("data-sheet")).toBe("partial");
    el.setAttribute("placement", "page");
    expect(el.hasAttribute("data-sheet")).toBe(false);
    el.setAttribute("placement", "sidebar");
    expect(el.getAttribute("data-sheet")).toBe("partial");
  });

  it("builds a fresh sheet when moved", () => {
    const el = mount();
    const host = document.createElement("div");
    document.body.append(host);
    host.append(el);
    expect(el.getAttribute("data-sheet")).toBe("partial");
    expect(el.shadowRoot?.querySelectorAll('[part~="sheet-handle"]')).toHaveLength(1);
  });
});
