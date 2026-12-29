import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { SKILLS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineSkills } from "../../src/skills/define_skills.js";
import {
  asking,
  chat,
  composing,
  drawer,
  type Options,
  type Tokens,
} from "../helpers/chat_controls.js";
import { colour, one } from "../helpers/control_looks.js";
import { bytes, inkContrast } from "../helpers/ink_contrast.js";

/**
 * What a host that set the colours, or a part, before the component made shades of them keeps: a
 * colour that reads is drawn as it was given, a fill is never touched, and each token and part has
 * the effect it had.
 */

const ink = (el: HTMLElement): readonly number[] => bytes(getComputedStyle(el).color);
const fill = (el: HTMLElement): readonly number[] => bytes(getComputedStyle(el).backgroundColor);

/** The drawer, whose New chat is in the accent in the default theme, asking whether to delete in the danger colour. */
async function asked(options: Options): Promise<AgUiChat> {
  const el = await drawer(options);
  one(el, ".drawer-row-delete").click();
  for (const each of (el.shadowRoot as ShadowRoot).getAnimations()) {
    if (each instanceof CSSTransition) {
      each.finish();
    }
  }
  return el;
}

function pageRule(css: string): void {
  const style = document.createElement("style");
  style.dataset["testPageRule"] = "";
  style.textContent = css;
  document.head.append(style);
}

beforeAll(() => {
  defineChat();
  defineSkills();
});

afterEach(() => {
  document.body.replaceChildren();
  for (const each of document.head.querySelectorAll("[data-test-page-rule]")) {
    each.remove();
  }
});

const READS_ON_LIGHT: Tokens = { "--ag-ui-accent": "#0b5cad", "--ag-ui-danger": "#a3161a" };
const READS_ON_DARK: Tokens = { "--ag-ui-accent": "#7cc4ff", "--ag-ui-danger": "#ffa198" };

describe("a host's colour that reads", () => {
  it.each([
    ["", READS_ON_LIGHT],
    ["soft", READS_ON_LIGHT],
    ["ledger", READS_ON_LIGHT],
    ["classic", READS_ON_LIGHT],
    ["dark", READS_ON_DARK],
    ["soft dark", READS_ON_DARK],
    ["ledger dark", READS_ON_DARK],
    ["classic dark", READS_ON_DARK],
    ["code", READS_ON_DARK],
  ])("is drawn as it was given under theme '%s'", async (theme, tokens) => {
    const el = await asked({ theme, tokens });
    const accent = tokens["--ag-ui-accent"] as string;
    const danger = tokens["--ag-ui-danger"] as string;
    expect(bytes(colour(el, "--_accent-text"))).toEqual(bytes(accent));
    expect(ink(one(el, ".drawer-confirm-label"))).toEqual(bytes(danger));
    expect(fill(one(el, ".drawer-confirm-yes"))).toEqual(bytes(danger));
    // The ink mixed from the accent is the mix it was.
    const mixed = `color-mix(in oklch, ${accent} 82%, ${colour(el, "--_fg")})`;
    expect(bytes(colour(el, "--_accent-ink"))).toEqual(bytes(mixed));
  });

  it("is judged on the panel the host painted, not on the scheme word", async () => {
    // A dark panel made of colours alone, which leaves the scheme at light.
    const panel = { "--ag-ui-bg": "#111827", "--ag-ui-fg": "#f3f4f6" };
    const pale = await asked({ tokens: { ...panel, ...READS_ON_DARK } });
    expect(ink(one(pale, ".drawer-new"))).toEqual(bytes("#7cc4ff"));
    const deep = await asked({ tokens: { ...panel, "--ag-ui-accent": "#1e3a5f" } });
    expect(inkContrast(one(deep, ".drawer-new"))).toBeGreaterThanOrEqual(4.5);
    expect(inkContrast(one(deep, ".drawer-new"))).toBeLessThan(9);
  });

  it("is judged by the panel's text where the panel itself is clear", async () => {
    const tokens = { ...READS_ON_LIGHT, "--ag-ui-bg": "transparent" };
    const el = await asked({ tokens });
    expect(ink(one(el, ".drawer-new"))).toEqual(bytes("#0b5cad"));
  });
});

describe("a host's token or part", () => {
  const PALE = { "--ag-ui-accent": "#79aec8", "--ag-ui-danger": "#ff8a80" };

  it("fills with the colour itself, whatever its text needs", async () => {
    const el = await asked({ theme: "classic", tokens: PALE });
    expect(fill(one(el, ".drawer-confirm-yes"))).toEqual(bytes("#ff8a80"));
    expect(fill(one(el, ".send"))).toEqual(bytes("#79aec8"));
  });

  it("draws a part in the colour its rule gives", async () => {
    pageRule("ag-ui-chat::part(drawer-new) { color: rgb(1, 2, 3); }");
    pageRule("ag-ui-chat::part(header) { color: rgb(4, 5, 6); }");
    const el = await asked({ theme: "classic", tokens: PALE });
    expect(ink(one(el, ".drawer-new"))).toEqual([1, 2, 3, 255]);
    expect(ink(one(el, ".header-title"))).toEqual([4, 5, 6, 255]);
  });

  it("keeps --ag-ui-accent-ink, --ag-ui-tool-fg and --ag-ui-muted as they are given", async () => {
    const own = {
      "--ag-ui-accent-ink": "#79aec9",
      "--ag-ui-tool-fg": "#79aeca",
      "--ag-ui-muted": "#c0c0c0",
    };
    const el = await asked({ theme: "classic", tokens: { ...PALE, ...own } });
    expect(bytes(colour(el, "--_accent-ink"))).toEqual(bytes("#79aec9"));
    expect(bytes(colour(el, "--_tool-fg"))).toEqual(bytes("#79aeca"));
    expect(ink(one(el, ".drawer-row-time"))).toEqual(bytes("#c0c0c0"));
    // It is the ink of the surfaces that took it, not of all accent text.
    expect(ink(one(el, ".drawer-new"))).not.toEqual(bytes("#79aec9"));
  });

  it("draws the Stop icon in --ag-ui-on-accent", async () => {
    const el = await composing({ tokens: { "--ag-ui-on-accent": "#fafad2" } });
    expect(ink(one(el, ".send"))).toEqual(bytes("#fafad2"));
  });

  it("writes an editor's danger colour as given where it reads, and in a shade where not", () => {
    const tokens = [
      ["#0b5cad", "#0b5cad"],
      ["#79aec8", "#496b7c"],
    ] as const;
    for (const [given, drawn] of tokens) {
      const el = document.createElement(SKILLS_TAG);
      el.style.setProperty("--ag-ui-danger", given);
      document.body.append(el);
      expect(bytes(colour(el, "--_danger-text"))).toEqual(bytes(drawn));
    }
  });
});

describe("classic's light header", () => {
  const WHITE = [255, 255, 255, 255];
  const BLACK = [0, 0, 0, 255];
  const title = (tokens: Tokens): readonly number[] =>
    ink(one(chat({ theme: "classic", tokens }), ".header-title"));
  const PALE = "#79aec8";

  it("is white on the indigo, and black on a host's pale accent", () => {
    expect(title({})).toEqual(WHITE);
    expect(title({ "--ag-ui-accent": PALE })).toEqual(BLACK);
  });

  it.each(["#8fb8de", "linear-gradient(#1e3a5f, #79aec8)"])(
    "keeps its white on a header the host painted %s",
    (painted) => {
      expect(title({ "--ag-ui-accent": PALE, "--ag-ui-header-bg": painted })).toEqual(WHITE);
    },
  );

  it("keeps the header text the host set", () => {
    expect(title({ "--ag-ui-accent": PALE, "--ag-ui-header-fg": "#fafad2" })).toEqual(
      bytes("#fafad2"),
    );
  });

  it.each([
    ["the accent", {}, BLACK],
    ["a header the host painted", { "--ag-ui-header-bg": "#8fb8de" }, WHITE],
    ["a launcher the host painted", { "--ag-ui-launcher-bg": "#8fb8de" }, WHITE],
    ["the accent, with text the host set", { "--ag-ui-launcher-fg": "#fafad2" }, bytes("#fafad2")],
  ])("gives the launcher the text that reads on %s", (_, own, expected) => {
    const tokens = { "--ag-ui-accent": PALE, ...own };
    const el = chat({ theme: "classic", tokens }, { placement: "floating" });
    el.setAttribute("collapsed", "");
    expect(ink(one(el, ".launcher"))).toEqual(expected);
  });

  it("keeps the dark header's own text, and leaves the question's fill alone", () => {
    const el = chat({ theme: "classic dark", tokens: { "--ag-ui-accent": PALE } });
    expect(ink(one(el, ".header-title"))).toEqual(bytes("#e8e8f2"));
    const card = asking("confirm", { theme: "classic", tokens: { "--ag-ui-accent": PALE } });
    expect(fill(one(card, ".confirm-btn--confirm"))).toEqual(bytes(PALE));
  });
});
