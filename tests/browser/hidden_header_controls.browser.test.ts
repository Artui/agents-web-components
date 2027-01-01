import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG, HEADER_CONTROLS } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * Header controls a host leaves out, by `data-hidden-controls` or by a
 * `::part` rule. Chromium because a `::part` rule, a used size and the Tab
 * order are all things happy-dom does not have.
 */

/** Everything the header can hold, but for Make this a routine, which needs a prompt. */
const EVERY_CONTROL: Record<string, string> = {
  "data-theme-toggle": "",
  "data-runs-url": "/runs/",
  "data-skill-editor-url": "/skills/editor/",
  "data-skill-editor-button": "",
  "data-routines-url": "/routines/",
  "data-connectors-url": "/connectors/",
};

const PARTS: Record<string, string> = { theme: "theme-toggle" };

const sheets: HTMLStyleElement[] = [];

function mount(extra: Record<string, string> = {}, width = "480px"): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  const attrs = {
    endpoint: "/agent/",
    placement: "floating",
    "title-text": "Admin Copilot",
    "data-start-open": "",
    ...extra,
  };
  for (const [name, value] of Object.entries(attrs)) {
    el.setAttribute(name, value);
  }
  el.style.setProperty("--ag-ui-width", width);
  document.body.append(el);
  return el;
}

/** The recipe of docs/theming.md, for these controls. */
function hideParts(...names: string[]): HTMLStyleElement {
  const sheet = document.createElement("style");
  const parts = names.map((name) => `ag-ui-chat::part(${PARTS[name] ?? `${name}-button`})`);
  sheet.textContent = `${parts.join(", ")} { display: none }`;
  document.head.append(sheet);
  sheets.push(sheet);
  return sheet;
}

function root(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function names(el: AgUiChat, within: string): string[] {
  return [...root(el).querySelectorAll<HTMLElement>(`${within} > .header-btn`)]
    .filter((b) => getComputedStyle(b).display !== "none")
    .map((b) => b.className.replace("header-btn header-btn--", ""));
}

const inRow = (el: AgUiChat): string[] => names(el, ".header-controls");
const inMenu = (el: AgUiChat): string[] => names(el, ".header-menu");

function control(el: AgUiChat, name: string): HTMLButtonElement | null {
  return root(el).querySelector(`.header-btn--${name}`);
}

function menu(el: AgUiChat): HTMLElement {
  return root(el).querySelector(".header-menu") as HTMLElement;
}

/** Let a resize the header observes, and the refit a frame after it, land. */
async function settle(): Promise<void> {
  for (let frame = 0; frame < 4; frame += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
}

/** The names of the header's controls that Tab stops at, from the header's start. */
async function tabbed(el: AgUiChat): Promise<string[]> {
  const before = document.createElement("button");
  el.before(before);
  before.focus();
  // A set, because Tab comes round again within the presses.
  const stops = new Set<string>();
  for (let press = 0; press < 24; press += 1) {
    await userEvent.keyboard("{Tab}");
    const at = root(el).activeElement;
    if (at?.matches(".header-btn") === true) {
      stops.add(at.className.replace("header-btn header-btn--", ""));
    }
  }
  before.remove();
  return [...stops];
}

describe("header controls a host leaves out (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    for (const sheet of sheets.splice(0)) {
      sheet.remove();
    }
  });

  describe("by ::part", () => {
    it.each([
      ["theme", "480px"],
      ["skills", "480px"],
      ["routines", "480px"],
      ["checkpoints", "480px"],
      ["history", "240px"],
      ["connectors", "480px"],
    ])("leaves no unseen item in More with %s hidden at %s", async (name, width) => {
      hideParts(name);
      const el = mount(EVERY_CONTROL, width);
      await settle();

      const items = [...menu(el).children];
      expect(items.length).toBeGreaterThan(0);
      expect(items.filter((item) => getComputedStyle(item).display === "none")).toEqual([]);

      // Each row takes the focus in its turn, from the keyboard.
      (control(el, "more") as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      for (const item of items) {
        expect(root(el).activeElement).toBe(item);
        expect(item.getBoundingClientRect().height).toBeGreaterThan(0);
        await userEvent.keyboard("{ArrowDown}");
      }
      expect(root(el).activeElement).toBe(items[0]);
    });

    it("has no More at all when the one item it would hold is hidden", async () => {
      hideParts("connectors");
      const el = mount({ "data-connectors-url": "/connectors/" });
      await settle();

      expect(control(el, "more")).toBeNull();
      expect(menu(el).childElementCount).toBe(0);
      expect(inRow(el)).toEqual(["history", "new", "maximize", "collapse"]);
    });

    it("does not count a hidden control toward the row's cap", async () => {
      hideParts("new");
      const el = mount({ "data-runs-url": "/runs/", "data-theme-toggle": "" });
      await settle();

      expect(inRow(el)).toEqual(["history", "checkpoints", "theme", "maximize", "collapse"]);
    });

    it("follows a rule that arrives after the chat, and one that goes", async () => {
      const el = mount({ "data-runs-url": "/runs/", "data-theme-toggle": "" });
      await settle();
      expect(inRow(el)).toEqual(["history", "new", "more", "maximize", "collapse"]);

      const sheet = hideParts("history");
      await settle();
      expect(inRow(el)).toEqual(["checkpoints", "new", "theme", "maximize", "collapse"]);

      sheet.remove();
      await settle();
      expect(inRow(el)).toEqual(["history", "new", "more", "maximize", "collapse"]);
      expect(inMenu(el)).toEqual(["checkpoints", "theme"]);
    });

    it("drops an item that was hidden while the menu was closed as the menu opens", async () => {
      const el = mount(EVERY_CONTROL);
      await settle();
      expect(inMenu(el)).toContain("theme");
      hideParts("theme");

      (control(el, "more") as HTMLElement).click();
      expect(menu(el).hidden).toBe(false);
      expect(menu(el).querySelector(".header-btn--theme")).toBeNull();
      expect(root(el).activeElement).toBe(menu(el).firstElementChild);
    });
  });

  describe("by data-hidden-controls", () => {
    it.each(HEADER_CONTROLS)(
      "leaves %s out of the row, the menu and the Tab order",
      async (name) => {
        const el = mount(EVERY_CONTROL);
        await settle();
        void el.sendMessage("echo check the build").catch(() => {});
        await settle();
        expect([...inRow(el), ...inMenu(el)]).toContain(name);

        el.setAttribute("data-hidden-controls", name);
        await settle();

        expect(control(el, name)).toBeNull();
        const left = HEADER_CONTROLS.filter((each) => each !== name);
        const shown = [...inRow(el), ...inMenu(el)].filter((each) => each !== "more");
        expect(shown.sort()).toEqual([...left].sort());
        const stops = await tabbed(el);
        expect(stops).not.toContain(name);
        expect(stops).toEqual(inRow(el));
      },
    );

    it("gives an empty header when every control is named, and no More", async () => {
      const el = mount({ ...EVERY_CONTROL, "data-hidden-controls": HEADER_CONTROLS.join(" ") });
      await settle();

      expect(inRow(el)).toEqual([]);
      expect(menu(el).childElementCount).toBe(0);
      expect(await tabbed(el)).toEqual([]);
    });

    it("puts each control back where it was when the attribute changes or goes", async () => {
      const el = mount({ "data-hidden-controls": "history maximize collapse" });
      await settle();
      expect(inRow(el)).toEqual(["new"]);

      el.setAttribute("data-hidden-controls", "collapse");
      expect(inRow(el)).toEqual(["history", "new", "maximize"]);

      el.removeAttribute("data-hidden-controls");
      expect(inRow(el)).toEqual(["history", "new", "maximize", "collapse"]);
    });

    it("keeps Maximize out through a placement that has none and back", async () => {
      const el = mount({ "data-hidden-controls": "maximize" });
      el.setAttribute("placement", "page");
      el.setAttribute("placement", "floating");
      await settle();
      expect(inRow(el)).toEqual(["history", "new", "collapse"]);

      el.removeAttribute("data-hidden-controls");
      expect(inRow(el)).toEqual(["history", "new", "maximize", "collapse"]);
    });

    it("holds through a removal and a re-insertion", async () => {
      const el = mount({ "data-hidden-controls": "new" });
      el.remove();
      document.body.append(el);
      await settle();

      expect(inRow(el)).toEqual(["history", "maximize", "collapse"]);
    });

    it("leaves every action to its method", async () => {
      const el = mount({ ...EVERY_CONTROL, "data-hidden-controls": HEADER_CONTROLS.join(" ") });
      await settle();

      el.toggleMaximized();
      expect(el.maximized).toBe(true);
      const thread = el.threadId;
      el.newChat();
      expect(el.threadId).not.toBe(thread);
      el.openThreads();
      expect(root(el).querySelector<HTMLElement>(".drawer")?.hidden).toBe(false);
      el.toggleCollapsed();
      expect(el.collapsed).toBe(true);
    });

    it("offers the way out of the scheme now drawn when the theme toggle comes back", async () => {
      const el = mount({ theme: "light", "data-theme-toggle": "" });
      const glyph = (): string => control(el, "theme")?.innerHTML ?? "";
      el.setAttribute("theme", "dark");
      const onDark = glyph();
      el.setAttribute("theme", "light");
      expect(glyph()).not.toBe(onDark);

      el.setAttribute("data-hidden-controls", "theme");
      el.setAttribute("theme", "dark");
      el.removeAttribute("data-hidden-controls");

      expect(glyph()).toBe(onDark);
    });

    it("ignores a name it does not know, and says so once per write", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const el = mount({ "data-hidden-controls": "histroy new more" });
      await settle();

      expect(inRow(el)).toEqual(["history", "maximize", "collapse"]);
      const said = (): string[] =>
        warn.mock.calls.map(([text]) => String(text)).filter((t) => t.includes("hidden-controls"));
      expect(said()).toEqual([
        '<ag-ui-chat>: data-hidden-controls names no header control by "histroy", "more", which ' +
          `is ignored. The names are ${HEADER_CONTROLS.join(", ")}.`,
      ]);

      el.setAttribute("data-hidden-controls", "histroy new more");
      el.setAttribute("data-hidden-controls", "history");
      expect(said()).toHaveLength(1);
    });
  });
});
