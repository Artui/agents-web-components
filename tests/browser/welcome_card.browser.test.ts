import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { ELEMENT_TAG, WELCOME_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ThreadMeta } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import { MemoryStore } from "../../src/core/memory_store.js";
import { inkContrast } from "../helpers/ink_contrast.js";

/** Where the start card is laid out, and that nothing moves from the moment it is on view. */

beforeAll(() => {
  defineChat();
});

afterEach(async () => {
  document.body.replaceChildren();
  await page.viewport(414, 896);
});

interface Asked {
  readonly attributes?: Record<string, string>;
  /** How long the conversation list takes, and whether it holds another conversation. */
  readonly after?: number;
  readonly others?: boolean;
  readonly style?: string;
  readonly slotted?: string;
}

async function mount({ attributes = {}, after = 0, others = false, style, slotted }: Asked) {
  const store = new MemoryStore();
  const other: ThreadMeta = { threadId: "other", title: "Other", updatedAt: 1, preview: "" };
  store.listThreads = () =>
    new Promise((resolve) => setTimeout(() => resolve(others ? [other] : []), after));
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const all = {
    endpoint: "/agent/",
    "data-start-open": "",
    "data-welcome": "card",
    "data-welcome-text": "I find orders, explain what happened to them and draft replies.",
    "user-name": "Ada",
    "data-starters": '["Which orders are late?", "Summarise today"]',
    ...attributes,
  };
  for (const [name, value] of Object.entries(all)) {
    el.setAttribute(name, value);
  }
  el.style.cssText = style ?? "";
  el.getPlace = () => ({ label: "Orders" });
  el.conversationStore = store;
  if (slotted !== undefined) {
    const child = document.createElement("p");
    child.slot = slotted;
    child.textContent = "Our own words";
    el.append(child);
  }
  const shown = new Promise<void>((resolve) => {
    el.addEventListener(WELCOME_EVENT, () => resolve(), { once: true });
  });
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  const find = (selector: string) => root.querySelector(selector) as HTMLElement;
  const sees = (selector: string) =>
    root.querySelector(selector)?.checkVisibility({ visibilityProperty: true }) === true;
  const at = (selector: string) => find(selector).getBoundingClientRect();
  return { el, root, find, sees, at, shown };
}

const PLACEMENTS = ["floating", "bottom-left", "side", "sidebar", "page", "embedded", "full"];
const EMBEDDED = "display: block; height: 640px";

describe("the start card in each placement", () => {
  it.each(
    PLACEMENTS.flatMap(
      (placement) =>
        [
          [placement, 1100],
          [placement, 360],
        ] as const,
    ),
  )("is whole and above the starters: %s at %ipx", async (placement, width) => {
    await page.viewport(width, 820);
    const style = placement === "embedded" ? EMBEDDED : "";
    const { find, sees, at, shown } = await mount({ attributes: { placement }, style });
    await shown;

    expect(find(".welcome-facts").children.length).toBe(3);
    const card = at(".welcome");
    const list = at(".messages");
    expect(card.left).toBeGreaterThanOrEqual(list.left);
    expect(card.right).toBeLessThanOrEqual(list.right);
    expect(card.top).toBeGreaterThanOrEqual(list.top);
    expect(card.bottom).toBeLessThan(at(".suggestions").top);
    expect(at(".suggestions").bottom).toBeLessThanOrEqual(at(".input-row").top);
    for (const line of [".welcome-text", ".welcome-fact"]) {
      expect(sees(line)).toBe(true);
      expect(find(line).scrollWidth).toBeLessThanOrEqual(find(line).clientWidth);
    }
  });

  it("starts at hello where the panel is too low for all of it", async () => {
    await page.viewport(1100, 820);
    const { find, at, shown } = await mount({
      attributes: { placement: "floating" },
      style: "--ag-ui-height: 320px; --ag-ui-width: 280px",
    });
    await shown;
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(find(".messages").scrollHeight).toBeGreaterThan(find(".messages").clientHeight);
    expect(find(".messages").scrollTop).toBe(0);
    expect(at(".welcome-hello").top).toBeGreaterThan(at(".messages").top);
  });
});

describe("the wait", () => {
  const TRACKED = [".welcome", ".suggestions", ".input-row"];

  it.each([
    ["floating", 1100, 100, true],
    ["page", 1100, 100, false],
    ["page", 360, 100, true],
    ["embedded", 360, 100, false],
    // Too late to be taken: the short card, which the answer then leaves as it is.
    ["floating", 1100, 700, false],
    ["page", 1100, 700, false],
  ])(
    "shows nothing until all of it is known, and then moves nothing: %s at %ipx, %ims",
    async (placement, width, after, others) => {
      await page.viewport(width, 820);
      const style = placement === "embedded" ? EMBEDDED : "";
      const started = performance.now();
      const { root, find, sees, at, shown } = await mount({
        attributes: { placement },
        after,
        others,
        style,
      });
      const composer = at(".input-row").top;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(sees(".suggestions")).toBe(false);
      expect(sees(".greeting")).toBe(false);

      await shown;
      expect(performance.now() - started).toBeLessThan(650);
      expect(sees(".welcome")).toBe(true);
      expect(sees(".suggestions")).toBe(true);
      const full = after < 500 && !others;
      expect(root.querySelector(".welcome-facts") !== null).toBe(full);
      const places = () => TRACKED.map((selector) => at(selector).toJSON());
      const first = places();
      const drawn = find(".empty").innerHTML;
      // A panel of its own height keeps its composer still; one as tall as its content grows by the card.
      if (placement === "floating") {
        expect(at(".input-row").top).toBe(composer);
      }
      for (let waited = 0; waited < 400; waited += 50) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(places()).toEqual(first);
      }
      expect(find(".empty").innerHTML).toBe(drawn);
    },
  );
});

describe("hello", () => {
  it.each([
    ["floating", null, ".welcome-hello"],
    ["embedded", null, ".welcome-hello"],
    ["page", null, ".greeting"],
    ["page", "off", ".welcome-hello"],
    ["embedded", "on", ".greeting"],
    ["embedded", "off", ".welcome-hello"],
  ] as const)("is said once: %s with data-greeting %s", async (placement, greeting, by) => {
    await page.viewport(1100, 820);
    const { root, sees, shown } = await mount({
      attributes: { placement, ...(greeting === null ? {} : { "data-greeting": greeting }) },
    });
    await shown;

    const said = [".greeting", ".welcome-hello"].filter((each) => sees(each));
    expect(said).toEqual([by]);
    expect(root.querySelector(by)?.textContent).toBe("Hello, Ada");
  });

  it("keeps the greeting clear of the card on a phone", async () => {
    await page.viewport(360, 560);
    const { at, shown } = await mount({ attributes: { placement: "page" } });
    await shown;

    expect(at(".welcome").top - at(".greeting").bottom).toBeGreaterThanOrEqual(8);
  });

  it("leaves no empty card on a page that greets and has nothing else to say", async () => {
    await page.viewport(1100, 820);
    const attributes = { placement: "page", "data-welcome-text": "" };
    const bare = await mount({ attributes, others: true });
    await bare.shown;
    expect(bare.sees(".welcome")).toBe(false);
    expect(bare.sees(".suggestions")).toBe(true);

    bare.el.remove();
    const filled = await mount({ attributes, others: true, slotted: "welcome" });
    await filled.shown;
    expect(filled.sees(".welcome")).toBe(true);
  });
});

describe("what the host slots in", () => {
  it("has its words in the card, over the starters", async () => {
    const { el, sees, at, shown } = await mount({ slotted: "welcome", style: EMBEDDED });
    await shown;

    const words = (el.firstElementChild as HTMLElement).getBoundingClientRect();
    expect(words.top).toBeGreaterThan(at(".welcome").top);
    expect(words.bottom).toBeLessThan(at(".welcome").bottom);
    expect(sees(".welcome-text")).toBe(false);
    expect(sees(".suggestions")).toBe(true);
  });

  it("takes the card's place in slot=empty, which a child added later does too", async () => {
    const { el, root, sees, shown } = await mount({});
    await shown;
    const child = document.createElement("p");
    child.slot = "empty";
    child.textContent = "Ours";
    el.append(child);
    await expect.poll(() => root.querySelector(".welcome")).toBeNull();
    expect(child.checkVisibility({ visibilityProperty: true })).toBe(true);
    expect(el.welcomeShown).toBeNull();

    child.remove();
    await expect.poll(() => sees(".welcome")).toBe(true);
  });
});

describe("the card's ink", () => {
  it.each(["light", "dark", "classic light", "code dark", "soft light", "ledger dark"])(
    "reads on its own ground: %s",
    async (theme) => {
      const { find, shown } = await mount({ attributes: { theme } });
      await shown;

      for (const line of [".welcome-hello", ".welcome-text", ".welcome-fact"]) {
        expect(inkContrast(find(line))).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

describe("the first message", () => {
  it("takes the card away", async () => {
    const { el, sees, shown } = await mount({});
    await shown;
    el.appendMessage("user", "Which orders are late?");

    expect(sees(".welcome")).toBe(false);
  });
});
