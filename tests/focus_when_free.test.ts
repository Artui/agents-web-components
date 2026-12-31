import { afterEach, describe, expect, it, vi } from "vitest";
import { focusWhenFree } from "../src/ui/interrupts/focus_when_free.js";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function card(): HTMLElement {
  const node = document.body.appendChild(document.createElement("div"));
  node.tabIndex = -1;
  return node;
}

describe("focusWhenFree", () => {
  it("focuses the target when the body is the active element", () => {
    const target = card();
    expect(document.activeElement).toBe(document.body);
    focusWhenFree(target);
    expect(document.activeElement).toBe(target);
  });

  it("focuses the target when the document names no active element", () => {
    const target = card();
    const focus = vi.spyOn(target, "focus");
    vi.spyOn(document, "activeElement", "get").mockReturnValue(null);
    focusWhenFree(target);
    expect(focus).toHaveBeenCalledOnce();
  });

  it("takes focus without scrolling to the target", () => {
    const target = card();
    const focus = vi.spyOn(target, "focus");
    focusWhenFree(target);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("focuses the target at top level, the window itself in the background", () => {
    const target = card();
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    focusWhenFree(target);
    expect(document.activeElement).toBe(target);
  });

  it("leaves a framed document without focus alone", () => {
    const target = card();
    vi.spyOn(window, "parent", "get").mockReturnValue({} as Window);
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    focusWhenFree(target);
    expect(document.activeElement).toBe(document.body);
  });

  it("focuses the target in a document with no window", () => {
    const target = document.implementation.createHTMLDocument().createElement("div");
    const focus = vi.spyOn(target, "focus");
    focusWhenFree(target);
    expect(focus).toHaveBeenCalledOnce();
  });

  it("takes focus from an approval that was answered, not from one still open", () => {
    const approval = card();
    approval.className = "approval";
    approval.focus();
    const next = card();
    focusWhenFree(next);
    expect(document.activeElement).toBe(approval);

    approval.setAttribute("data-resolved", "approved");
    focusWhenFree(next);
    expect(document.activeElement).toBe(next);
  });

  it("leaves focus with whatever else holds it", () => {
    const button = document.body.appendChild(document.createElement("button"));
    button.focus();
    focusWhenFree(card());
    expect(document.activeElement).toBe(button);
  });
});
