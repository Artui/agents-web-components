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

  it("leaves focus with whatever else holds it", () => {
    const button = document.body.appendChild(document.createElement("button"));
    button.focus();
    focusWhenFree(card());
    expect(document.activeElement).toBe(button);
  });
});
