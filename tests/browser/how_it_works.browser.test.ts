import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { inkContrast } from "../helpers/ink_contrast.js";

/** How this works by keyboard and for a screen reader, and where its rows are laid out. */

const EVERY = {
  "data-skill-editor-url": "/skills/editor/",
  "data-routines-url": "/routines/",
  "data-widgets-url": "/widgets/",
  "data-widgets-page": "/saved/",
  "data-connectors-url": "/connectors/",
};

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", async () => Response.json({ skills: [], routines: [], connectors: [] }));
});

afterEach(async () => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  await page.viewport(414, 896);
});

async function mount(attributes: Record<string, string> = {}, slotted?: string) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const all = {
    endpoint: "/agent/",
    "data-start-open": "",
    "data-welcome": "card",
    "data-newcomer": "true",
    ...attributes,
  };
  for (const [name, value] of Object.entries(all)) {
    el.setAttribute(name, value);
  }
  if (slotted !== undefined) {
    const child = document.createElement("p");
    child.slot = "how-it-works";
    child.textContent = slotted;
    el.append(child);
  }
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  const find = (selector: string) => root.querySelector(selector) as HTMLElement;
  await expect.poll(() => root.querySelector(".welcome-how")).not.toBeNull();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return { el, root, find };
}

describe("by keyboard", () => {
  it("goes from the More menu into the panel, and out to the composer", async () => {
    const { root, find } = await mount();
    find(".header-btn--more").focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(root.activeElement).toBe(find(".header-btn--how-it-works"));
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => root.querySelector(".panel-view .welcome-facts")).not.toBeNull();

    expect(root.activeElement).toBe(find(".header-btn--back"));
    expect(find(".panel-view").getAttribute("role")).toBe("region");
    expect(find(".panel-view").getAttribute("aria-label")).toBe("How this works");
    expect(find(".messages-wrap").checkVisibility()).toBe(false);
    await userEvent.keyboard("{Escape}");
    expect(root.activeElement).toBe(find("textarea"));
    expect(find(".messages-wrap").checkVisibility()).toBe(true);
  });

  it("goes from the link into the panel, and from an Open button into the panel it opens", async () => {
    const { root, find } = await mount(EVERY);
    find(".welcome-how").focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => root.querySelector(".how-rows")).not.toBeNull();
    expect(root.activeElement).toBe(find(".header-btn--back"));

    const names = ["Skills", "Routines", "Widgets", "Connectors"];
    for (const [at, name] of names.entries()) {
      await userEvent.keyboard("{Tab}");
      expect(root.activeElement).toBe(root.querySelectorAll(".how-open")[at]);
      const role = name === "Widgets" ? "link" : "button";
      await expect.element(page.getByRole(role, { name: `Open ${name}` })).toBeVisible();
    }
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => find(".panel-view-title").textContent).toBe("Connectors");
    expect(root.activeElement).toBe(find(".header-btn--back"));
    await userEvent.keyboard("{Escape}");
    expect(root.activeElement).toBe(find("textarea"));
  });
});

describe("skills without an editor", () => {
  it("opens the palette over the composer, which has the focus and a pick by keyboard", async () => {
    const { el, root, find } = await mount({
      "data-slash-commands": "",
      "data-skills":
        '[{"name":"digest","title":"Digest","prompt":"Sum up.","sendImmediately":false}]',
    });
    await page.getByRole("button", { name: "How this works" }).click();
    await page.getByRole("button", { name: "Open Skills" }).click();

    await expect.poll(() => find(".skill-palette").checkVisibility()).toBe(true);
    expect(root.activeElement).toBe(find("textarea"));
    await userEvent.keyboard("{Enter}");
    expect(el.draft).toBe("Sum up.");
  });
});

describe("laid out", () => {
  it.each([1100, 375, 320])("has each button beside its words, in one size, at %ipx", async (w) => {
    await page.viewport(w, 760);
    const { el, root, find } = await mount(EVERY);
    el.openHowItWorks();
    await expect.poll(() => root.querySelectorAll(".how-row").length).toBe(4);

    const body = find(".panel-view-body").getBoundingClientRect();
    const heights = new Set<number>();
    for (const row of root.querySelectorAll(".how-row")) {
      const words = row.querySelector(".how-words")?.getBoundingClientRect() as DOMRect;
      const open = row.querySelector(".how-open")?.getBoundingClientRect() as DOMRect;
      expect(words.right).toBeLessThanOrEqual(open.left);
      expect(open.right).toBeLessThanOrEqual(body.right);
      expect(words.width).toBeGreaterThan(100);
      heights.add(Math.round(open.height));
    }
    expect(heights.size).toBe(1);
    const scrolled = find(".panel-view-body");
    expect(scrolled.scrollWidth).toBeLessThanOrEqual(scrolled.clientWidth);
  });

  it.each(["light", "dark", "classic light", "code dark", "soft light", "ledger dark"])(
    "reads on the panel's ground: %s",
    async (theme) => {
      const { el, root, find } = await mount({ ...EVERY, theme });
      el.openHowItWorks();
      await expect.poll(() => root.querySelector(".how-rows")).not.toBeNull();
      for (const line of [".panel-view .welcome-fact", ".how-name", ".how-text", "a.how-open"]) {
        expect(inkContrast(find(line))).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("shows the host's line in the panel alone", async () => {
    const { el, root } = await mount({}, "Call the desk.");
    const line = el.querySelector("p") as HTMLElement;
    expect(line.checkVisibility()).toBe(false);
    el.openHowItWorks();
    await expect.poll(() => line.checkVisibility()).toBe(true);
    (root.querySelector(".header-btn--back") as HTMLElement).click();
    expect(line.checkVisibility()).toBe(false);
  });

  it("keeps the link inside the card, and off a short message", async () => {
    await page.viewport(320, 760);
    const card = await mount();
    const link = card.find(".welcome-how").getBoundingClientRect();
    const around = card.find(".welcome").getBoundingClientRect();
    expect(link.top).toBeGreaterThanOrEqual(
      card.find(".welcome-facts").getBoundingClientRect().bottom,
    );
    expect(link.bottom).toBeLessThanOrEqual(around.bottom);
    expect(link.right).toBeLessThanOrEqual(around.right);

    const full = await mount({ "data-welcome": "message" });
    expect(full.find(".welcome-how").checkVisibility()).toBe(true);
    const short = await mount({ "data-welcome": "message", "data-newcomer": "false" });
    expect(short.find(".welcome-how").checkVisibility()).toBe(false);
  });

  it("leaves a chat without a welcome as it was, with no More to hold it", async () => {
    const { el, root } = await mount();
    expect(root.querySelector(".header-btn--more")).not.toBeNull();
    el.removeAttribute("data-welcome");
    expect(root.querySelector(".header-btn--more, .header-btn--how-it-works")).toBeNull();
  });
});
