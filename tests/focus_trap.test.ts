import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusTrap } from "../src/ui/shell/focus_trap.js";

function mount(html: string): { container: HTMLDivElement; trap: FocusTrap } {
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.append(container);
  return { container, trap: new FocusTrap(container) };
}

function byId(root: ParentNode, id: string): HTMLElement {
  return root.querySelector(`#${id}`) as HTMLElement;
}

function tab(trap: FocusTrap, shiftKey = false): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, cancelable: true });
  trap.onKeydown(event);
  return event;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("FocusTrap Tab wrap", () => {
  it.each([
    ["textarea", '<textarea id="edge"></textarea>'],
    ["select", '<select id="edge"><option>a</option></select>'],
    ["link", '<a id="edge" href="#x">x</a>'],
    ["tabindex element", '<div id="edge" tabindex="0">x</div>'],
  ])("counts a %s as an edge, both ways", (_name, edge) => {
    const { container, trap } = mount(`<button id="first">a</button>${edge}`);
    const first = byId(container, "first");
    const last = byId(container, "edge");

    last.focus();
    expect(tab(trap).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);

    expect(tab(trap, true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it("leaves out an anchor with no href", () => {
    const { container, trap } = mount('<button id="only">a</button><a id="plain">x</a>');

    expect(trap.focusables()).toEqual([byId(container, "only")]);
  });

  it("leaves out an element carrying the hidden attribute", () => {
    const { container, trap } = mount('<button id="only">a</button><button hidden>b</button>');

    expect(trap.focusables()).toEqual([byId(container, "only")]);
  });

  it("skips a control with no client rects, as CSS leaves a hidden one", () => {
    const { container, trap } = mount(
      '<button id="first">a</button><button id="last">b</button><button id="gone">c</button>',
    );
    // happy-dom lays nothing out and answers one rect for every element.
    vi.spyOn(byId(container, "gone"), "getClientRects").mockReturnValue([] as never);

    byId(container, "last").focus();
    tab(trap);

    expect(document.activeElement).toBe(byId(container, "first"));
  });

  it.each([
    ["a disabled control", "<button disabled>b</button>"],
    ["an element taken out of the Tab order", '<button tabindex="-1">b</button>'],
    ["an element CSS makes invisible", '<button style="visibility: hidden">b</button>'],
  ])("leaves out %s", (_name, other) => {
    const { container, trap } = mount(`<button id="only">a</button>${other}`);

    expect(trap.focusables()).toEqual([byId(container, "only")]);
  });

  it("leaves Tab alone between the edges", () => {
    const { container, trap } = mount(
      '<button>a</button><button id="middle">b</button><button>c</button>',
    );
    byId(container, "middle").focus();

    expect(tab(trap).defaultPrevented).toBe(false);
    expect(tab(trap, true).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(byId(container, "middle"));
  });

  it("ignores every other key", () => {
    const { container, trap } = mount('<button id="only">a</button>');
    byId(container, "only").focus();
    const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });

    trap.onKeydown(event);

    expect(event.defaultPrevented).toBe(false);
  });
});

describe("FocusTrap opener", () => {
  function opener(): HTMLButtonElement {
    const button = document.createElement("button");
    document.body.append(button);
    return button;
  }

  it("restores focus to what had it at capture, once", () => {
    const before = opener();
    const { container, trap } = mount('<button id="inside">a</button>');
    before.focus();
    trap.capture();
    byId(container, "inside").focus();

    trap.restore();
    expect(document.activeElement).toBe(before);

    byId(container, "inside").focus();
    trap.restore();
    expect(document.activeElement).toBe(byId(container, "inside"));
  });

  it("finds an opener in the light DOM from a container in a shadow root", () => {
    const before = opener();
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = '<div><button id="inside">a</button></div>';
    document.body.append(host);
    const trap = new FocusTrap(shadow.firstElementChild as HTMLElement);
    before.focus();

    trap.capture();
    byId(shadow, "inside").focus();
    trap.restore();

    expect(document.activeElement).toBe(before);
  });

  it("follows an opener down into another element's shadow root", () => {
    const other = document.createElement("div");
    const otherShadow = other.attachShadow({ mode: "open" });
    otherShadow.innerHTML = '<button id="deep">a</button>';
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = '<div><button id="inside">a</button></div>';
    document.body.append(other, host);
    const trap = new FocusTrap(shadow.firstElementChild as HTMLElement);
    const deep = byId(otherShadow, "deep");
    deep.focus();
    // happy-dom throws here instead of answering null for focus in another root.
    const outside = vi.spyOn(shadow, "activeElement", "get").mockReturnValue(null);

    trap.capture();
    outside.mockRestore();
    byId(shadow, "inside").focus();
    trap.restore();

    expect(otherShadow.activeElement).toBe(deep);
  });

  it("remembers nothing when only the body has focus", () => {
    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = '<div><button id="inside">a</button></div>';
    document.body.append(host);
    const trap = new FocusTrap(shadow.firstElementChild as HTMLElement);
    (document.activeElement as HTMLElement | null)?.blur();
    const focus = vi.spyOn(document.body, "focus");

    trap.capture();
    trap.restore();

    expect(focus).not.toHaveBeenCalled();
  });
});
