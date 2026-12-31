import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { chat, drawer, type Options } from "../helpers/chat_controls.js";
import { one } from "../helpers/control_looks.js";
import { menu, placesFetch } from "../helpers/forced_places.js";
import { checkpoints } from "../helpers/standalone_controls.js";

/** What floats over the panel takes the frame's shadow tokens, and the drawer's dim a token. */

/** A chat too narrow for its header's controls, so the row has a menu for the rest. */
async function overflowing(options: Options): Promise<AgUiChat> {
  const el = chat(
    { ...options, width: 240 },
    {
      endpoint: "/agent/",
      "data-theme-toggle": "",
      "data-runs-url": "/runs/",
      "data-skill-editor-url": "/skills/editor/",
      "data-skill-editor-button": "",
      "data-routines-url": "/routines/",
    },
  );
  await expect.poll(() => el.shadowRoot?.querySelector(".header-menu") ?? null).not.toBeNull();
  return el;
}

const POPOVERS: readonly (readonly [string, (options: Options) => Promise<AgUiChat>, string])[] = [
  ["the header's menu", overflowing, ".header-menu"],
  ["the / menu", (options) => menu("skills", options), ".skill-palette"],
  ["the @ menu", (options) => menu("mentions", options), ".skill-palette"],
  ["the list of checkpoints", checkpoints, ".checkpoints"],
];

const OWN = "rgb(10, 20, 30) 1px 2px 3px 0px";

async function shadowOf(
  open: (options: Options) => Promise<AgUiChat>,
  selector: string,
  options: Options,
): Promise<string> {
  const el = await open(options);
  // Not one(), which skips what draws no box: a closed menu has its shadow already.
  const found = getComputedStyle(el.shadowRoot?.querySelector(selector) as HTMLElement).boxShadow;
  el.remove();
  return found;
}

/** The dim behind the history drawer of a floating chat: an embedded one has none. */
async function dim(options: Options): Promise<string> {
  const el = await drawer(options, { placement: "floating" });
  return getComputedStyle(one(el, ".drawer-backdrop")).backgroundColor;
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", placesFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe.each(POPOVERS)("the shadow of %s", (_name, open, selector) => {
  it("is the host's --ag-ui-shadow, none included", async () => {
    const set = (value: string) => ({ tokens: { "--ag-ui-shadow": value } });

    expect(await shadowOf(open, selector, set("1px 2px 3px rgb(10, 20, 30)"))).toBe(OWN);
    expect(await shadowOf(open, selector, set("none"))).toBe("none");
  });

  it("is the theme's frame shadow otherwise, each scheme's own, in a flush frame too", async () => {
    const framed = { tokens: { "--ag-ui-frame-shadow": "1px 2px 3px rgb(10, 20, 30)" } };
    expect(await shadowOf(open, selector, framed)).toBe(OWN);

    // The helpers' chat is embedded, whose own frame casts no shadow.
    const light = await shadowOf(open, selector, { theme: "light" });
    const dark = await shadowOf(open, selector, { theme: "dark" });
    expect(light).toContain("rgba(0, 0, 0, 0.22)");
    expect(dark).toContain("rgba(0, 0, 0, 0.7)");
  });
});

describe("the dim behind the history drawer", () => {
  it("keeps its colour until a host sets --ag-ui-drawer-backdrop", async () => {
    expect(await dim({})).toBe("rgba(20, 20, 50, 0.32)");
    document.body.replaceChildren();

    expect(await dim({ tokens: { "--ag-ui-drawer-backdrop": "rgb(10, 20, 30)" } })).toBe(
      "rgb(10, 20, 30)",
    );
  });
});
