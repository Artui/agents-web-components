import type { Message } from "@ag-ui/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { MemoryStore } from "../../src/core/memory_store.js";
import { inkContrast } from "../helpers/ink_contrast.js";

/** Where the ready-made message is laid out, and that what a person reads does not move under it. */

beforeAll(() => {
  defineChat();
});

afterEach(async () => {
  document.body.replaceChildren();
  await page.viewport(414, 896);
});

interface Asked {
  readonly attributes?: Record<string, string>;
  readonly messages?: readonly Message[];
  readonly style?: string;
  /** Held until what this resolves: the conversation list. */
  readonly listed?: Promise<void>;
}

function mount({ attributes = {}, messages = [], style = "", listed }: Asked) {
  const store = new MemoryStore();
  store.saveMessages(store.threadId(), messages);
  store.listThreads = async () => {
    await listed;
    return [];
  };
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const all = {
    endpoint: "/agent/",
    "data-start-open": "",
    "data-welcome": "message",
    "data-welcome-text": "I find orders, explain what happened to them and draft replies.",
    "user-name": "Ada",
    "data-starters": '["Which orders are late?", "Summarise today"]',
    ...attributes,
  };
  for (const [name, value] of Object.entries(all)) {
    el.setAttribute(name, value);
  }
  el.style.cssText = style;
  el.getPlace = () => ({ label: "Orders" });
  el.conversationStore = store;
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  const find = (selector: string) => root.querySelector(selector) as HTMLElement;
  return {
    el,
    find,
    at: (selector: string) => find(selector).getBoundingClientRect(),
    sees: (selector: string) =>
      root.querySelector(selector)?.checkVisibility({ visibilityProperty: true }) === true,
  };
}

const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
const LONG = Array.from({ length: 30 }, (_, each) => ({
  id: `m${each}`,
  role: each % 2 === 0 ? "user" : "assistant",
  content: `Line ${each}`,
})) as readonly Message[];
const EMBEDDED = "display: block; height: 640px";

describe("the ready-made message in each placement", () => {
  it.each(
    ["floating", "side", "sidebar", "page", "embedded", "full"].flatMap((placement) => [
      [placement, 1100] as const,
      [placement, 360] as const,
    ]),
  )("is whole, at the top, over the starters: %s at %ipx", async (placement, width) => {
    await page.viewport(width, 820);
    const style = placement === "embedded" ? EMBEDDED : "";
    const { find, at, sees } = mount({ attributes: { placement }, style });
    await settle();

    const message = at(".welcome-message");
    const list = at(".messages");
    expect(message.left).toBeGreaterThanOrEqual(list.left);
    expect(message.right).toBeLessThanOrEqual(list.right);
    expect(message.top - list.top).toBeLessThan(40);
    expect(message.bottom).toBeLessThan(at(".suggestions").top);
    // At the foot, against the message box, as without a greeting.
    expect(at(".suggestions").bottom).toBeLessThanOrEqual(at(".input-row").top);
    expect(at(".input-row").bottom).toBeGreaterThan(at(".chat").bottom - 60);
    for (const line of [".welcome-mark", ".welcome-hello", ".welcome-text", ".welcome-fact"]) {
      expect(sees(line)).toBe(true);
      expect(find(line).scrollWidth).toBeLessThanOrEqual(find(line).clientWidth);
    }
    expect(sees(".greeting")).toBe(false);
  });

  it.each([
    ["page", null],
    ["page", "on"],
    ["embedded", "on"],
  ] as const)("says hello once: %s with data-greeting %s", async (placement, greeting) => {
    await page.viewport(360, 820);
    const { sees } = mount({
      attributes: { placement, ...(greeting === null ? {} : { "data-greeting": greeting }) },
      style: placement === "embedded" ? EMBEDDED : "",
    });
    await settle();

    expect([".greeting", ".welcome-hello"].filter((each) => sees(each))).toEqual([
      ".welcome-hello",
    ]);
  });
});

describe("how the ready-made message looks", () => {
  it.each(["light", "dark"])("has a mark that can be read: %s", async (theme) => {
    const { find } = mount({ attributes: { theme } });
    await settle();

    expect(inkContrast(find(".welcome-mark"))).toBeGreaterThanOrEqual(4.5);
    expect(inkContrast(find(".welcome-fact"))).toBeGreaterThanOrEqual(4.5);
  });

  it("says the mark ahead of the words, in text that a screen reader has", async () => {
    const { el, find } = mount({});
    const own = document.createElement("p");
    own.slot = "welcome";
    own.textContent = "I am the order desk.";
    el.append(own);
    await settle();

    const mark = find(".welcome-mark");
    expect(mark.closest("[aria-hidden]")).toBeNull();
    expect(mark.textContent).toBe("Ready-made");
    expect(mark.compareDocumentPosition(find('slot[name="welcome"]'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(own.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      mark.getBoundingClientRect().bottom,
    );
  });
});

describe("a saved conversation under the ready-made message", () => {
  const low = { style: "--ag-ui-height: 360px", attributes: { placement: "floating" } };

  it("stays at its foot where the message comes after it", async () => {
    await page.viewport(1100, 820);
    let land = (): void => {};
    const listed = new Promise<void>((resolve) => {
      land = resolve;
    });
    const { find } = mount({ ...low, messages: LONG, listed });
    await settle();
    expect(find(".welcome-message")).toBeNull();
    land();
    await settle();

    const list = find(".messages");
    expect(find(".welcome-message")).not.toBeNull();
    expect(list.scrollTop).toBeGreaterThan(100);
    expect(list.scrollHeight - list.scrollTop - list.clientHeight).toBeLessThanOrEqual(4);
  });

  it("keeps the line being read where it is as the words change", async () => {
    await page.viewport(1100, 820);
    const { el, find } = mount({ ...low, messages: LONG });
    await settle();
    const list = find(".messages");
    list.scrollTop = 400;
    await settle();
    const line = [...list.querySelectorAll<HTMLElement>(".message")].at(12) as HTMLElement;
    const before = line.getBoundingClientRect().top;
    el.setAttribute("data-welcome-text", "I find orders. ".repeat(40));
    await settle();

    expect(find(".welcome-message").offsetHeight).toBeGreaterThan(200);
    expect(Math.abs(line.getBoundingClientRect().top - before)).toBeLessThanOrEqual(1);
  });

  it("starts an empty one at the message's first line, and leaves it where it is scrolled", async () => {
    await page.viewport(1100, 820);
    const { el, find } = mount(low);
    await settle();
    const list = find(".messages");
    expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
    expect(list.scrollTop).toBe(0);

    list.scrollTop = 40;
    await settle();
    el.setAttribute("data-welcome-text", "I find parcels.");
    await settle();
    expect(list.scrollTop).toBe(Math.min(40, list.scrollHeight - list.clientHeight));
  });
});
