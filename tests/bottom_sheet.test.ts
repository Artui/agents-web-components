import { afterEach, describe, expect, it, vi } from "vitest";
import { SHEET_DETENT_EVENT } from "../src/constants.js";
import type { SheetDetentDetail } from "../src/core/events/sheet_detent_detail.js";
import { BottomSheet } from "../src/ui/placement/bottom_sheet.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

interface Rig {
  readonly host: HTMLElement;
  readonly root: ShadowRoot;
  readonly panel: HTMLElement;
  readonly title: HTMLElement;
  readonly launcher: HTMLButtonElement;
  readonly composer: HTMLTextAreaElement;
  readonly sheet: BottomSheet;
  readonly detents: number[];
  readonly events: number[];
  readonly requestClose: ReturnType<typeof vi.fn>;
  readonly controller: AbortController;
  dismissible: boolean;
}

function rig(detents: number[] = [0.5, 1], titleId = ""): Rig {
  const host = document.createElement("div");
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const launcher = document.createElement("button");
  const panel = document.createElement("div");
  const header = document.createElement("div");
  const title = document.createElement("span");
  if (titleId !== "") {
    title.id = titleId;
  }
  const composer = document.createElement("textarea");
  header.append(title);
  panel.append(header, composer);
  root.append(launcher, panel);
  const events: number[] = [];
  host.addEventListener(SHEET_DETENT_EVENT, (event) => {
    events.push((event as CustomEvent<SheetDetentDetail>).detail.detent);
  });
  const controller = new AbortController();
  const requestClose = vi.fn();
  const state = { dismissible: true };
  const sheet = new BottomSheet({
    host,
    panel,
    title,
    strings: DEFAULT_UI_STRINGS,
    detents: () => detents,
    dismissible: () => state.dismissible,
    requestClose,
    signal: controller.signal,
  });
  return Object.assign(state, {
    host,
    root,
    panel,
    title,
    launcher,
    composer,
    sheet,
    detents,
    events,
    requestClose,
    controller,
  });
}

function opened(detents?: number[]): Rig {
  const r = rig(detents);
  r.sheet.activate();
  r.sheet.open();
  return r;
}

function backdrop(r: Rig): HTMLElement {
  return r.root.querySelector('[part="backdrop"]') as HTMLElement;
}

function key(target: HTMLElement, name: string, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key: name,
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("BottomSheet activation", () => {
  it("changes nothing until activated", () => {
    const r = rig();
    r.sheet.open();
    expect(r.sheet.active).toBe(false);
    expect(r.sheet.detent).toBeNull();
    expect(r.panel.firstElementChild).not.toBe(r.sheet.handle);
    expect(r.panel.hasAttribute("role")).toBe(false);
    expect(r.title.hasAttribute("id")).toBe(false);
    expect(r.root.querySelector('[part="backdrop"]')).toBeNull();
    expect(r.events).toEqual([]);
  });

  it("mounts the handle first, the backdrop beside the panel, and labels the dialog", () => {
    const r = rig();
    r.sheet.activate();
    r.sheet.activate();
    expect(r.sheet.active).toBe(true);
    expect(r.panel.firstElementChild).toBe(r.sheet.handle);
    expect(r.sheet.handle.getAttribute("part")).toBe("sheet-handle");
    expect(r.sheet.handle.getAttribute("aria-label")).toBe("Resize panel");
    expect(r.sheet.handle.type).toBe("button");
    expect(r.panel.nextElementSibling).toBe(backdrop(r));
    expect(backdrop(r).hidden).toBe(true);
    expect(r.panel.getAttribute("role")).toBe("dialog");
    expect(r.panel.getAttribute("aria-labelledby")).toBe(r.title.id);
    expect(r.root.getElementById(r.title.id)).toBe(r.title);
    expect(r.root.querySelectorAll('[part="sheet-handle"]')).toHaveLength(1);
  });

  it("takes the title's own id and leaves it on deactivate", () => {
    const r = rig([0.5, 1], "own-title");
    r.sheet.activate();
    expect(r.panel.getAttribute("aria-labelledby")).toBe("own-title");
    r.sheet.deactivate();
    expect(r.title.id).toBe("own-title");
  });

  it("deactivates back to the plain panel, keeping focus where it is", () => {
    const r = rig([1]);
    r.launcher.focus();
    r.sheet.activate();
    r.sheet.open();
    r.composer.focus();
    r.sheet.drag(300);
    r.sheet.deactivate();
    r.sheet.deactivate();
    expect(r.sheet.detent).toBeNull();
    expect(r.panel.contains(r.sheet.handle)).toBe(false);
    expect(r.root.querySelector('[part="backdrop"]')).toBeNull();
    for (const name of ["role", "aria-labelledby", "aria-modal"]) {
      expect(r.panel.hasAttribute(name)).toBe(false);
    }
    expect(r.title.hasAttribute("id")).toBe(false);
    expect(r.host.hasAttribute("data-sheet")).toBe(false);
    expect(r.host.hasAttribute("data-sheet-dragging")).toBe(false);
    expect(r.host.style.getPropertyValue("--_sheet-detent")).toBe("");
    expect(r.host.style.getPropertyValue("--_sheet-drag-height")).toBe("");
    expect(r.root.activeElement).toBe(r.composer);
    expect(r.events).toEqual([1]);
  });

  it("deactivates on abort and drops its listeners", () => {
    const r = opened();
    r.controller.abort();
    expect(r.sheet.active).toBe(false);
    r.sheet.activate();
    r.sheet.open();
    r.sheet.handle.click();
    expect(r.events).toEqual([0.5, 0.5]);
  });
});

describe("BottomSheet open and close", () => {
  it("opens at the first detent, partial and not modal, once", () => {
    const r = opened([0.4, 0.7, 1]);
    r.sheet.open();
    expect(r.sheet.detent).toBe(0.4);
    expect(r.host.getAttribute("data-sheet")).toBe("partial");
    expect(r.host.style.getPropertyValue("--_sheet-detent")).toBe("0.4");
    expect(r.panel.hasAttribute("aria-modal")).toBe(false);
    expect(backdrop(r).hidden).toBe(true);
    expect(r.events).toEqual([0.4]);
  });

  it("fires a bubbling, composed event", () => {
    const r = rig();
    const seen = vi.fn();
    document.body.addEventListener(SHEET_DETENT_EVENT, seen);
    r.sheet.activate();
    r.sheet.open();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen.mock.calls[0]?.[0]).toMatchObject({ bubbles: true, composed: true });
    document.body.removeEventListener(SHEET_DETENT_EVENT, seen);
  });

  it("opens full and modal at detent 1 without moving focus itself", () => {
    const r = rig([]);
    r.launcher.focus();
    r.sheet.activate();
    r.sheet.open();
    expect(r.sheet.detent).toBe(1);
    expect(r.host.getAttribute("data-sheet")).toBe("full");
    expect(r.panel.getAttribute("aria-modal")).toBe("true");
    expect(backdrop(r).hidden).toBe(false);
    expect(r.root.activeElement).toBe(r.launcher);
  });

  it("gives focus back to the opener on close, and fires nothing", () => {
    const r = rig();
    r.launcher.focus();
    r.sheet.activate();
    r.sheet.open();
    r.sheet.step(1);
    r.composer.focus();
    r.sheet.close();
    r.sheet.close();
    expect(r.root.activeElement).toBe(r.launcher);
    expect(r.sheet.detent).toBeNull();
    expect(r.host.hasAttribute("data-sheet")).toBe(false);
    expect(r.panel.hasAttribute("aria-modal")).toBe(false);
    expect(backdrop(r).hidden).toBe(true);
    expect(r.events).toEqual([0.5, 1]);
  });

  it("does not give focus back when a full sheet steps down", () => {
    const r = rig([0.5, 1]);
    r.launcher.focus();
    r.sheet.activate();
    r.sheet.open();
    r.sheet.step(1);
    r.composer.focus();
    r.sheet.step(-1);
    expect(r.root.activeElement).toBe(r.composer);
    expect(r.panel.hasAttribute("aria-modal")).toBe(false);
    expect(backdrop(r).hidden).toBe(true);
  });
});

describe("BottomSheet steps", () => {
  it("steps up and down, and does nothing past either end", () => {
    const r = opened([0.3, 0.6, 1]);
    r.sheet.step(-1);
    r.sheet.step(1);
    r.sheet.step(1);
    r.sheet.step(1);
    r.sheet.step(-1);
    expect(r.events).toEqual([0.3, 0.6, 1, 0.6]);
  });

  it("takes Arrow Up and Down on the handle and lets other keys pass", () => {
    const r = opened();
    expect(key(r.sheet.handle, "ArrowUp").defaultPrevented).toBe(true);
    expect(r.sheet.detent).toBe(1);
    expect(key(r.sheet.handle, "ArrowDown").defaultPrevented).toBe(true);
    expect(r.sheet.detent).toBe(0.5);
    expect(key(r.sheet.handle, "ArrowDown").defaultPrevented).toBe(true);
    expect(key(r.sheet.handle, "Enter").defaultPrevented).toBe(false);
    expect(r.events).toEqual([0.5, 1, 0.5]);
  });

  it("cycles on a click, wrapping from the top to the lowest", () => {
    const r = opened([0.3, 0.6, 1]);
    r.sheet.handle.click();
    r.sheet.handle.click();
    r.sheet.handle.click();
    expect(r.events).toEqual([0.3, 0.6, 1, 0.3]);
  });

  it("stays put when the detents empty under it", () => {
    const r = opened();
    r.detents.length = 0;
    r.sheet.cycle();
    expect(r.sheet.detent).toBe(0.5);
    expect(r.events).toEqual([0.5]);
  });

  it("does nothing while closed", () => {
    const r = rig();
    r.sheet.activate();
    r.sheet.step(1);
    r.sheet.cycle();
    r.sheet.drag(200);
    r.sheet.settle(1);
    r.sheet.refresh();
    expect(r.sheet.detent).toBeNull();
    expect(r.host.hasAttribute("data-sheet-dragging")).toBe(false);
    expect(r.events).toEqual([]);
  });
});

describe("BottomSheet drag", () => {
  it("stamps the drag and clears it on a settle at the same detent, firing nothing", () => {
    const r = opened();
    r.sheet.drag(320);
    expect(r.host.hasAttribute("data-sheet-dragging")).toBe(true);
    expect(r.host.style.getPropertyValue("--_sheet-drag-height")).toBe("320px");
    r.sheet.settle(0.5);
    expect(r.host.hasAttribute("data-sheet-dragging")).toBe(false);
    expect(r.host.style.getPropertyValue("--_sheet-drag-height")).toBe("");
    expect(r.events).toEqual([0.5]);
  });

  it("fires on a settle at another detent and moves page focus into a full sheet", () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    const r = opened();
    outside.focus();
    r.sheet.drag(600);
    r.sheet.settle(1);
    expect(r.events).toEqual([0.5, 1]);
    expect(r.root.activeElement).toBe(r.sheet.handle);
  });

  it("leaves focus already inside a full sheet alone", () => {
    const r = opened();
    r.composer.focus();
    r.sheet.settle(1);
    expect(r.root.activeElement).toBe(r.composer);
  });
});

describe("BottomSheet modality", () => {
  it("wraps Tab only at detent 1", () => {
    const r = opened();
    r.composer.focus();
    expect(key(r.composer, "Tab").defaultPrevented).toBe(false);
    r.sheet.step(1);
    r.composer.focus();
    expect(key(r.composer, "Tab").defaultPrevented).toBe(true);
    expect(r.root.activeElement).toBe(r.sheet.handle);
  });

  it("asks to close on a backdrop tap only when dismissible", () => {
    const r = opened([1]);
    r.dismissible = false;
    backdrop(r).click();
    expect(r.requestClose).not.toHaveBeenCalled();
    r.dismissible = true;
    backdrop(r).click();
    expect(r.requestClose).toHaveBeenCalledTimes(1);
    expect(r.sheet.detent).toBe(1);
  });
});

describe("BottomSheet refresh", () => {
  it("keeps a detent still on the list, and ignores an empty list", () => {
    const r = opened([0.5, 1]);
    r.detents.splice(0, 2, 0.5, 0.8);
    r.sheet.refresh();
    r.detents.length = 0;
    r.sheet.refresh();
    expect(r.sheet.detent).toBe(0.5);
    expect(r.events).toEqual([0.5]);
  });

  it("moves a detent off the list to the nearest one", () => {
    const r = opened([0.5, 1]);
    r.sheet.step(1);
    r.detents.splice(0, 2, 0.2, 0.9, 0.5);
    r.sheet.refresh();
    expect(r.sheet.detent).toBe(0.9);
    expect(r.host.getAttribute("data-sheet")).toBe("partial");
    expect(r.events).toEqual([0.5, 1, 0.9]);
  });
});
