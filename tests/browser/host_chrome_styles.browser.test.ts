import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ANSWER_TAG, defineAnswer } from "../../src/answer.js";
import { type AgUiInbox, defineInbox, INBOX_TAG } from "../../src/inbox.js";
import { type AgUiThreads, defineThreads, THREADS_TAG } from "../../src/threads.js";

/** The elements that sit in a host's own chrome, as a real engine computes their styles. */

beforeAll(() => {
  defineAnswer();
  defineInbox();
  defineThreads();
});

afterEach(() => {
  document.body.replaceChildren();
});

function place(tag: string, css = ""): HTMLElement {
  const bar = document.createElement("div");
  bar.style.cssText = `font: 20px/2 Georgia;${css}`;
  const element = document.createElement(tag);
  bar.append(element);
  document.body.append(bar);
  return element;
}

function inside(element: HTMLElement, selector: string): HTMLElement {
  return (element.shadowRoot as ShadowRoot).querySelector(selector) as HTMLElement;
}

/** The alpha of a computed colour: 1 when it states none. */
function alpha(color: string): number {
  const stated = /\/\s*([\d.]+)\s*\)$/.exec(color) ?? /^rgba\(.*,\s*([\d.]+)\)$/.exec(color);
  return stated === null ? 1 : Number(stated[1]);
}

describe("the type of an element in a host's chrome", () => {
  it.each([
    [INBOX_TAG, "18.9px"],
    [THREADS_TAG, "18.9px"],
    [ANSWER_TAG, "20.3px"],
  ])("<%s> keeps its own size and takes the page's family with no token set", (tag, line) => {
    const style = getComputedStyle(place(tag));
    expect(style.fontSize).toBe("14px");
    expect(style.lineHeight).toBe(line);
    expect(style.fontFamily).toBe("Georgia");
  });

  it.each([INBOX_TAG, THREADS_TAG, ANSWER_TAG])("<%s> takes --ag-ui-font", (tag) => {
    const style = getComputedStyle(place(tag, "--ag-ui-font: Verdana;"));
    expect(style.fontSize).toBe("14px");
    expect(style.fontFamily).toBe("Verdana");
  });
});

describe("the inbox badge in a dark navbar", () => {
  it("tints the bar behind its icon when open, and keeps the icon's colour", () => {
    const inbox = place(INBOX_TAG) as AgUiInbox;
    inbox.style.color = "#fff";
    inbox.open = true;
    const style = getComputedStyle(inside(inbox, ".badge"));
    expect(style.color).toBe("rgb(255, 255, 255)");
    expect(alpha(style.backgroundColor)).toBeGreaterThan(0);
    expect(alpha(style.backgroundColor)).toBeLessThan(0.5);
  });

  it("draws its count in the inbox's family", () => {
    const inbox = place(INBOX_TAG);
    expect(getComputedStyle(inside(inbox, ".count")).fontFamily).toBe("Georgia");
  });
});

describe("a link in the inbox's footer", () => {
  function link(): HTMLAnchorElement {
    const inbox = place(INBOX_TAG) as AgUiInbox;
    const anchor = document.createElement("a");
    anchor.slot = "footer";
    anchor.href = "#all";
    anchor.textContent = "See all";
    inbox.append(anchor);
    inbox.open = true;
    return anchor;
  }

  it("reads as a row of the popover, not as a bare link", () => {
    const style = getComputedStyle(link());
    expect(style.color).toBe("rgb(27, 27, 29)");
    expect(style.textDecorationLine).toBe("none");
    expect(style.fontWeight).toBe("600");
  });
});

describe("a thread row at rest", () => {
  it("gives its title and mark the width the hidden rename and delete would hold", () => {
    const list = place(THREADS_TAG) as AgUiThreads;
    const row = document.createElement("li");
    row.className = "row";
    row.innerHTML =
      '<button class="row-main"></button><button class="rename"></button><button class="delete"></button>';
    inside(list, ".list").hidden = false;
    inside(list, ".list").replaceChildren(row);
    const main = row.querySelector(".row-main") as HTMLElement;
    const remove = row.querySelector(".delete") as HTMLElement;
    expect(main.offsetWidth).toBe(row.offsetWidth);
    main.focus();
    expect(remove.offsetWidth).toBe(30);
    expect(main.offsetWidth).toBeLessThan(row.offsetWidth - 60);
  });
});
