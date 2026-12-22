import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineSkills } from "../../src/skills/define_skills.js";

/**
 * The buttons in a full-panel view's bar sit on the panel, not on the header, so
 * they take the panel's ink and hover shade. They are header buttons by class,
 * and a host's --ag-ui-header-fg (dark ink for a light header, say) reached
 * them too, which left the back arrow and the add button nearly invisible on a
 * panel of that colour. Contrast is measured as the eye sees it: glyph and
 * hover square composited, at the button's opacity, over the panel.
 */

type Rgba = readonly [number, number, number, number];

function rgba(color: string): Rgba {
  const context = document.createElement("canvas").getContext("2d");
  if (context === null) {
    throw new Error("expected a 2d context");
  }
  context.fillStyle = "rgba(0, 0, 0, 0)";
  context.fillStyle = color;
  context.clearRect(0, 0, 1, 1);
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
}

function over(top: Rgba, under: Rgba): Rgba {
  const alpha = top[3];
  const mix = (index: 0 | 1 | 2) => top[index] * alpha + under[index] * (1 - alpha);
  return [mix(0), mix(1), mix(2), 1];
}

function luminance([r, g, b]: Rgba): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A custom property as the colour it resolves to inside the chat. */
function resolved(chat: AgUiChat, name: string): Rgba {
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  chat.shadowRoot?.appendChild(probe);
  const color = rgba(getComputedStyle(probe).color);
  probe.remove();
  return color;
}

function find(host: HTMLElement, selector: string): HTMLElement {
  const found = host.shadowRoot?.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

/** The lower of the glyph's contrast against what is under it and against the panel. */
function glyphContrast(chat: AgUiChat, button: HTMLElement): number {
  const panel = rgba(getComputedStyle(find(chat, ".panel-view")).backgroundColor);
  const style = getComputedStyle(button);
  const opacity = Number(style.opacity);
  const ground = over(rgba(style.backgroundColor), panel);
  const glyph = button.querySelector(".glyph") as SVGElement;
  const ink = over(rgba(getComputedStyle(glyph).stroke), ground);
  const seen = (color: Rgba) => over([color[0], color[1], color[2], opacity], panel);
  return Math.min(contrast(seen(ink), seen(ground)), contrast(seen(ink), panel));
}

const PANELS = [
  ["Skills", "new-skill", (chat: AgUiChat) => chat.openSkillEditor()],
  ["Routines", "new-routine", (chat: AgUiChat) => chat.openRoutines()],
  ["Connectors", "new-connector", (chat: AgUiChat) => chat.openConnectors()],
] as const;

const THEMES = [
  "",
  "dark",
  "soft",
  "soft dark",
  "ledger",
  "ledger dark",
  "classic",
  "classic dark",
  "code",
] as const;

const CASES = THEMES.flatMap((theme) =>
  PANELS.map(([name, add, open]) => [theme, name, add, open] as const),
);

function mount(theme: string): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-skill-editor-url", "/agent/skills/editor/");
  el.setAttribute("data-skill-editor-button", "");
  el.setAttribute("data-routines-url", "/agent/routines/");
  el.setAttribute("data-connectors-url", "/agent/connectors/");
  if (theme !== "") {
    el.setAttribute("theme", theme);
  }
  el.style.width = "380px";
  el.style.height = "480px";
  document.body.appendChild(el);
  return el;
}

/** Open a panel and return its back and add buttons. */
async function barButtons(
  chat: AgUiChat,
  add: string,
  open: (chat: AgUiChat) => void,
): Promise<HTMLElement[]> {
  open(chat);
  await expect.poll(() => chat.shadowRoot?.querySelector(`.header-btn--${add}`)).toBeTruthy();
  return [find(chat, ".panel-view-bar .header-btn--back"), find(chat, `.header-btn--${add}`)];
}

describe("a full-panel view's bar buttons (real browser)", () => {
  beforeAll(() => {
    defineChat();
    defineSkills();
  });

  afterEach(async () => {
    // The pointer stays where the last hover left it, over the next test's mount.
    await userEvent.unhover(document.body);
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  function stubFetch(): void {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ routines: [], skills: [], connectors: [] })),
    );
  }

  it.each(CASES)(
    "hold 3:1 under theme %j in %s with a header ink the panel's colour",
    async (theme, _name, add, open) => {
      stubFetch();
      const chat = mount(theme);
      chat.style.setProperty("--ag-ui-header-fg", `rgb(${resolved(chat, "--_bg").slice(0, 3)})`);

      for (const button of await barButtons(chat, add, open)) {
        expect(glyphContrast(chat, button)).toBeGreaterThanOrEqual(3);
        await userEvent.hover(button);
        expect(button.matches(":hover")).toBe(true);
        expect(glyphContrast(chat, button)).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it.each(CASES)(
    "hold 3:1 under theme %j in %s with no header ink set",
    async (theme, _name, add, open) => {
      stubFetch();
      const chat = mount(theme);

      for (const button of await barButtons(chat, add, open)) {
        expect(glyphContrast(chat, button)).toBeGreaterThanOrEqual(3);
        await userEvent.hover(button);
        expect(button.matches(":hover")).toBe(true);
        expect(glyphContrast(chat, button)).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it.each(THEMES)("draw in the panel's ink and hover shade under theme %j", async (theme) => {
    stubFetch();
    const chat = mount(theme);
    const buttons = await barButtons(chat, "new-skill", PANELS[0][2]);
    // Full strength with no header ink too, where the frame rests them at 0.85.
    expect(buttons.map((button) => getComputedStyle(button).opacity)).toEqual(["1", "1"]);
    chat.style.setProperty("--ag-ui-header-fg", "rgb(0, 128, 0)");
    // A square meant for the header's ground does not follow onto the panel.
    chat.style.setProperty("--ag-ui-header-btn-hover", "rgb(128, 0, 0)");

    for (const button of buttons) {
      expect(rgba(getComputedStyle(button).color)).toEqual(resolved(chat, "--_fg"));
      expect(getComputedStyle(button).opacity).toBe("1");
      await userEvent.hover(button);
      expect(rgba(getComputedStyle(button).color)).toEqual(resolved(chat, "--_fg"));
      expect(rgba(getComputedStyle(button).backgroundColor)).toEqual(resolved(chat, "--_hover"));
    }
  });

  it.each(THEMES)(
    "leave the header's own buttons in the header ink under theme %j",
    async (theme) => {
      stubFetch();
      const chat = mount(theme);
      chat.style.setProperty("--ag-ui-header-fg", "rgb(0, 128, 0)");
      await barButtons(chat, "new-skill", PANELS[0][2]);

      const buttons = [
        ...(chat.shadowRoot?.querySelectorAll<HTMLElement>(".header .header-btn") ?? []),
      ]
        // The ones the header shows; the rest are hidden or behind More.
        .filter((button) => button.offsetWidth > 0);
      expect(buttons.length).toBeGreaterThan(0);
      for (const button of buttons) {
        expect(getComputedStyle(button).color).toBe("rgb(0, 128, 0)");
        expect(getComputedStyle(button).opacity).toBe("1");
        await userEvent.hover(button);
        expect(getComputedStyle(button).color).toBe("rgb(0, 128, 0)");
      }
    },
  );

  it("leaves a standalone editor's hover square to its host", async () => {
    stubFetch();
    const el = document.createElement("ag-ui-skills");
    el.setAttribute("data-skill-editor-url", "/agent/skills/editor/");
    el.style.setProperty("--ag-ui-header-btn-hover", "rgb(128, 0, 0)");
    document.body.appendChild(el);
    await expect.poll(() => el.shadowRoot?.querySelector(".header-btn--new-skill")).toBeTruthy();
    const add = find(el, ".header-btn--new-skill");

    await userEvent.hover(add);

    expect(getComputedStyle(add).backgroundColor).toBe("rgb(128, 0, 0)");
  });
});
