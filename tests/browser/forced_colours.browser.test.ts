import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { INPUT_STYLES } from "../../src/a2ui/inputs/input_styles.js";
import { ANSWER_STYLES } from "../../src/answer/answer_styles.js";
import { CONNECTORS_STYLES } from "../../src/connectors/connectors_styles.js";
import { defineChat } from "../../src/core/define_chat.js";
import { INBOX_STYLES } from "../../src/inbox/inbox_styles.js";
import { THREADS_STYLES } from "../../src/threads/threads_styles.js";
import { BUSY_STYLES } from "../../src/ui/busy/busy_styles.js";
import { CHART_STYLES } from "../../src/ui/charts/chart_styles.js";
import { SKILLS_MENU_STYLES } from "../../src/ui/composer/skills_menu_styles.js";
import { HISTORY_STYLES } from "../../src/ui/history/history_styles.js";
import { COLLAPSE_STYLES } from "../../src/ui/placement/collapse_styles.js";
import { LAUNCHER_STYLES } from "../../src/ui/placement/launcher_styles.js";
import { SHEET_STYLES } from "../../src/ui/placement/sheet_styles.js";
import { SUBAGENT_CONTROL_STYLES } from "../../src/ui/progress/subagent_control_styles.js";
import { TOOL_GROUP_STYLES } from "../../src/ui/progress/tool_group_styles.js";
import { TOOL_STEP_STYLES } from "../../src/ui/progress/tool_step_styles.js";
import { ROUTINES_STYLES } from "../../src/ui/routines/routines_styles.js";
import { BUTTON_STYLES } from "../../src/ui/shell/button_styles.js";
import { CONTROL_STYLES } from "../../src/ui/shell/control_styles.js";
import { MODERN_STYLES } from "../../src/ui/themes/modern_styles.js";
import { QUIET_STYLES } from "../../src/ui/themes/quiet_styles.js";
import { ATTACHMENT_CHIP_STYLES } from "../../src/ui/transcript/attachment_chip_styles.js";
import { MESSAGE_ACTION_STYLES } from "../../src/ui/transcript/message_action_styles.js";
import { MESSAGE_STYLES } from "../../src/ui/transcript/message_styles.js";
import { WIDGET_STYLES } from "../../src/widget/widget_styles.js";
import { asking, composing, drawer } from "../helpers/chat_controls.js";
import { all, looks, one, THEMES } from "../helpers/control_looks.js";
import {
  expectHover,
  expectLine,
  expectNoLine,
  expectReadable,
  expectToldApart,
  forceColours,
  isClear,
  PALETTES,
  system,
} from "../helpers/forced_colours.js";
import {
  awaiting,
  badge,
  charted,
  collapsedUnread,
  connectorRemove,
  connectorTools,
  editor,
  menu,
  placesFetch,
  routineForm,
  steps,
  thumbs,
  unread,
  uploading,
} from "../helpers/forced_places.js";
import {
  answer,
  checkpoints,
  inbox,
  savedWidget,
  surfaced,
  threads,
} from "../helpers/standalone_controls.js";
import { delegated } from "../helpers/transcript_scenes.js";

/**
 * What a high-contrast mode leaves of the controls: Chromium with forced colours emulated, where
 * the browser drops shadows and puts its own colours over the page's.
 */

const PRESSED = '[aria-pressed="true"]';
const UNPRESSED = '[aria-pressed="false"]';
const MAIN = ".skill-editor-btn--primary";
const OTHER = ".skill-editor-btn:not(.skill-editor-btn--primary)";
const CHIP = '[part~="a2ui-choice-picker-option"]';
const SURFACE_BUTTON = '> [part~="a2ui-button-control"]';

beforeAll(() => {
  defineChat();
});

beforeEach(async () => {
  vi.stubGlobal("fetch", placesFetch);
  await forceColours("light");
});

afterEach(async () => {
  await forceColours();
  document.body.replaceChildren();
  document.head.querySelector("style[data-test]")?.remove();
  vi.unstubAllGlobals();
});

/** What `row` holds is drawn on the row's fill, in its ink. */
function expectWithin(row: HTMLElement): void {
  const held = [...row.querySelectorAll<HTMLElement>("*")];
  expect(held.length).toBeGreaterThan(1);
  for (const each of held) {
    const { fill, ink } = looks(each);
    expect([isClear(fill), ink]).toEqual([true, looks(row).ink]);
  }
}

/** The fill of an icon's `pseudo`, or of the icon itself, that its mask cuts the mark out of. */
const markOf = (icon: HTMLElement, pseudo?: string) => {
  const { backgroundColor, maskImage } = getComputedStyle(icon, pseudo);
  return { fill: backgroundColor, masked: maskImage !== "none" };
};

/** A rule of the page's own. */
function pageSheet(css: string): void {
  const sheet = document.createElement("style");
  sheet.dataset["test"] = "";
  sheet.textContent = css;
  document.head.append(sheet);
}

describe.each(THEMES)("a chosen item, under theme '%s'", (theme) => {
  it.each(["chat", "standalone"] as const)("is a day of a routine, in the %s", async (where) => {
    const el = await routineForm({ theme }, where);
    expectToldApart(
      one(el, ".routine-day:has(:checked)"),
      one(el, ".routine-day:not(:has(:checked))"),
    );
  });

  it.each(["chat", "standalone"] as const)(
    "is a segment of a control, in the %s",
    async (where) => {
      const el = await connectorTools({ theme }, where);
      expectToldApart(
        one(el, `.connector-seg-btn${PRESSED}`),
        one(el, `.connector-seg-btn${UNPRESSED}`),
      );
    },
  );

  it("is a chip of a surface", async () => {
    const el = await surfaced({ theme });
    expectToldApart(one(el, `${CHIP}[data-selected]`), one(el, `${CHIP}:not([data-selected])`));
  });

  it("is a chip picked on a saved widget", async () => {
    const el = await savedWidget({ theme });
    expect(all(el, `${CHIP}[data-selected]`)).toEqual([]);
    one(el, `${CHIP} input`).click();
    await expect.poll(() => all(el, `${CHIP}[data-selected]`).length).toBe(1);
    expectToldApart(one(el, `${CHIP}[data-selected]`), one(el, `${CHIP}:not([data-selected])`));
  });

  it("is a thumb, in a chat and in an answer", async () => {
    const answered = await answer({ theme });
    one(answered, ".message-action[aria-pressed]").click();
    for (const el of [await thumbs({ theme }), answered]) {
      expectToldApart(one(el, `.message-action${PRESSED}`), one(el, `.message-action${UNPRESSED}`));
    }
  });
});

describe.each(THEMES)("a row of a list, under theme '%s'", (theme) => {
  it("is told apart as the open conversation of the history drawer", async () => {
    const el = await drawer({ theme });
    const open = one(el, ".drawer-row--active .drawer-row-select");
    // As a conversation that a routine started has it, on a fill of its own.
    const badged = document.createElement("span");
    badged.className = "drawer-row-routine";
    open.append(badged);
    expectToldApart(open, one(el, ".drawer-row:not(.drawer-row--active) .drawer-row-select"));
    expectWithin(open);
  });

  it.each(["skills", "mentions"] as const)(
    "is told apart as the active one of the %s",
    async (kind) => {
      const el = await menu(kind, { theme });
      const active = one(el, '.skill-item[aria-selected="true"]');
      expectToldApart(active, one(el, '.skill-item[aria-selected="false"]'));
      expectWithin(active);
    },
  );
});

describe.each(THEMES)("the marks of a run's calls, under theme '%s'", (theme) => {
  it("are drawn on the folded row, with its chevron", async () => {
    const el = await steps({ theme });
    const [group, icon] = [one(el, ".tool-group"), one(el, ".tool-group-icon")];
    const drawn = ["done", "error", "waiting"].map((state) => {
      group.dataset["state"] = state;
      return markOf(icon);
    });
    const fill = system("CanvasText");
    expect(drawn).toEqual([true, true, false].map((masked) => ({ fill, masked })));
    expect(markOf(one(el, ".tool-group-chevron"))).toEqual({ fill, masked: true });
    group.dataset["state"] = "running";
    expect(isClear(markOf(icon).fill)).toBe(true);
    expect(getComputedStyle(icon).borderTopColor).toBe(system("Canvas"));
    expect(getComputedStyle(icon).borderLeftColor).not.toBe(system("Canvas"));
  });

  it("are drawn on each call's card", async () => {
    const el = await steps({ theme });
    const icon = (status: string) => one(el, `[data-status="${status}"] .tool-call-icon`);
    for (const status of ["done", "error", "declined", "interrupted"]) {
      const { fill, masked } = markOf(icon(status), "::before");
      const glyph = getComputedStyle(icon(status), "::before").content;
      // A mask over a fill, or a glyph in the text's colour with nothing behind it.
      expect(masked ? fill : isClear(fill)).toBe(masked ? system("CanvasText") : true);
      expect(glyph === '""').toBe(masked);
    }
    expect(markOf(icon("deferred")).fill).toBe(system("CanvasText"));
    expect(getComputedStyle(icon("pending")).borderTopColor).toBe(system("Canvas"));
    expect(getComputedStyle(icon("pending")).borderLeftColor).not.toBe(system("Canvas"));
  });

  it("tell a sub-agent that works from one that waits for an answer", async () => {
    const el = await steps({ theme });
    const panel = document.createElement("div");
    panel.className = "subagent";
    panel.dataset["phase"] = "running";
    const icon = document.createElement("span");
    icon.className = "subagent-icon";
    panel.append(icon);
    one(el, ".messages").append(panel);
    expect(getComputedStyle(icon).borderTopColor).toBe(system("Canvas"));
    panel.toggleAttribute("data-awaiting-answer", true);
    expectLine(icon);
  });
});

describe.each(THEMES)("a question and a failure of an editor, under theme '%s'", (theme) => {
  it.each(["chat", "standalone"] as const)(
    "keep the box of what Remove asks, in the %s",
    async (where) => {
      const el = await connectorRemove({ theme }, where);
      const box = one(el, "[part~='connector-remove-question']");
      const agree = one(el, "[part~='connector-remove-agree']");
      const cancel = one(el, ".connector-question .skill-editor-btn--ghost");
      const edge = () => {
        const { outlineColor, outlineStyle, outlineWidth } = getComputedStyle(box);
        expect(isClear(outlineColor)).toBe(false);
        expect(outlineColor).not.toBe(system("Canvas"));
        return `${outlineWidth} ${outlineStyle}`;
      };
      // Opened with a key, the box itself has the focus, and a wider ring.
      await userEvent.keyboard("{Tab}");
      box.focus();
      expect(edge()).toBe("2px solid");
      agree.focus();
      expect(edge()).toBe("1px solid");
      for (const each of [agree, cancel]) {
        expectLine(each);
        await expectHover(each);
        const { opacity } = getComputedStyle(each);
        each.setAttribute("aria-disabled", "true");
        expect([opacity, getComputedStyle(each).opacity]).toEqual(["1", "0.5"]);
      }
    },
  );

  it("keep Try again a button, which turns a spinner while it waits", async () => {
    const el = await unread("connectors", { theme });
    const retry = one(el, "[part~='editor-retry']");
    expectReadable(one(el, "[part~='editor-unavailable']"));
    expectLine(retry);
    await expectHover(retry);
    const { ink } = looks(retry);
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    await userEvent.click(retry);
    await expect.poll(() => retry.getAttribute("aria-busy")).toBe("true");
    const ring = getComputedStyle(retry.querySelector(".busy-spinner") as HTMLElement);
    expect(ring.borderRightColor).toBe(ink);
    expect(ring.borderTopColor).not.toBe(ring.borderRightColor);
    await userEvent.hover(retry);
    expect(looks(retry).ink).toBe(ink);
  });
});

describe.each(THEMES)("the main button and the second one, under theme '%s'", (theme) => {
  it.each(["approval", "confirm", "consent"] as const)("differ on a card, %s", (kind) => {
    const el = asking(kind, { theme });
    expectToldApart(one(el, MAIN), one(el, OTHER));
  });

  it("differ in the menu of earlier runs, in a form and on a surface", async () => {
    const menu = await checkpoints({ theme });
    expectToldApart(one(menu, ".checkpoint-resume"), one(menu, ".checkpoint-fork"));
    const form = await routineForm({ theme });
    expectToldApart(one(form, `.panel-view-footer ${MAIN}`), one(form, `.panel-view ${OTHER}`));
    const surface = await surfaced({ theme });
    expectToldApart(
      one(surface, `[data-variant="primary"] ${SURFACE_BUTTON}`),
      one(surface, `[data-variant="default"] ${SURFACE_BUTTON}`),
    );
  });

  it("differ in the question a skill's move asks", async () => {
    const el = await editor("skills", { theme });
    one(el, ".skill-row:nth-child(2) .skill-row-open").click();
    await expect.poll(() => all(el, "[part~='skill-share']").length).toBe(1);
    one(el, "[part~='skill-share']").click();
    expectToldApart(
      one(el, "[part~='skill-share-agree']"),
      one(el, "[part~='skill-share-cancel']"),
    );
  });

  it("differ in the inbox and on a saved widget", async () => {
    const list = await inbox({ theme });
    expectToldApart(one(list, ".approve"), one(list, ".deny"));
    const widget = await savedWidget({ theme });
    expectToldApart(one(widget, `[part~="pin"]${PRESSED}`), one(widget, '[part~="refresh"]'));
    expectToldApart(
      one(widget, `[data-variant="primary"] ${SURFACE_BUTTON}`),
      one(widget, `[data-variant="default"] ${SURFACE_BUTTON}`),
    );
  });

  it("are both the reader's own grey while the main one is disabled", () => {
    const el = asking("question", { theme });
    expect((one(el, MAIN) as HTMLButtonElement).disabled).toBe(true);
    expect(looks(one(el, MAIN)).fill).not.toBe(system("Highlight"));
  });
});

describe.each(THEMES)("a reply to a delegated task, under theme '%s'", (theme) => {
  const HIGHLIGHT = () => system("Highlight");

  /** The task's buttons, by class. The reply's Send is built when a reply is first opened. */
  async function task() {
    const el = await delegated({ theme });
    const button = (name: string) => one(el, `.subagent-${name}`) as HTMLButtonElement;
    return { steer: button("steer"), answer: button("answer"), send: () => button("reply-send") };
  }

  it("shows an open Steer, with Send as the main button and not Answer", async () => {
    const { steer, answer, send } = await task();
    expectToldApart(answer, steer);

    steer.click();
    expectToldApart(steer, answer);
    expectToldApart(send(), answer);
    expectLine(answer);
    await expectHover(steer);
    await expectHover(answer);
    await expectHover(send());

    steer.click();
    expectToldApart(answer, steer);
  });

  it("has Send as the main button while an answer is written", async () => {
    const { steer, answer, send } = await task();
    answer.click();
    expectToldApart(send(), answer);
    expect(looks(steer).fill).not.toBe(HIGHLIGHT());
    expectLine(answer);

    send().disabled = true;
    expect(looks(send()).fill).not.toBe(HIGHLIGHT());
  });
});

describe.each(THEMES)("a fill with no line around it, under theme '%s'", (theme) => {
  it("is each dot of an awaited answer, in the text's colour", async () => {
    const el = await awaiting({ theme });
    for (const dot of all(el, ".pending-dot")) {
      expect(looks(dot).fill).toBe(system("CanvasText"));
    }
  });

  it("is an upload's progress, in the highlight on a track with a line", async () => {
    const el = await uploading({ theme });
    const track = one(el, ".attachment-chip-bar");
    const fill = one(el, ".attachment-chip-bar-fill");
    expect(looks(fill).fill).toBe(system("Highlight"));
    expect(looks(track).fill).not.toBe(system("Highlight"));
    const { outlineColor, outlineStyle, outlineWidth } = getComputedStyle(track);
    expect([outlineStyle, outlineWidth, outlineColor]).toEqual([
      "solid",
      "1px",
      system("CanvasText"),
    ]);
    expect(fill.offsetWidth / track.offsetWidth).toBeCloseTo(0.6, 1);
  });

  it.each([
    ["launcher", "launcher-badge"],
    ["bar", "launcher-badge"],
    ["peek", "sheet-strip-badge"],
  ] as const)("is the unread badge of a chat collapsed to its %s", async (to, part) => {
    const { innerWidth, innerHeight } = window;
    await page.viewport(to === "peek" ? 390 : innerWidth, innerHeight);
    try {
      const badge = one(await collapsedUnread(to, theme), `[part~="${part}"]`);
      expect(badge.offsetWidth).toBeGreaterThan(0);
      expect(looks(badge)).toMatchObject({
        fill: system("Highlight"),
        ink: system("HighlightText"),
      });
      expectReadable(badge);
      // A ring in the ground's colour holds it off what it sits on.
      const { outlineColor, outlineStyle, outlineWidth } = getComputedStyle(badge);
      expect([outlineStyle, outlineWidth, outlineColor]).toEqual([
        "solid",
        "2px",
        system("Canvas"),
      ]);
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  });
});

describe.each(THEMES)("a mark that shows what its fill says, under theme '%s'", (theme) => {
  it.each([
    ["bar", ".launcher", ".launcher-badge"],
    ["peek", ".sheet-strip-title", ".sheet-strip-badge"],
  ] as const)("is the running mark of a chat collapsed to its %s", async (to, host, beside) => {
    const { innerWidth, innerHeight } = window;
    await page.viewport(to === "peek" ? 390 : innerWidth, innerHeight);
    try {
      const el = await collapsedUnread(to, theme, true);
      const mark = getComputedStyle(one(el, host), "::after");
      expect([mark.backgroundColor, mark.getPropertyValue("forced-color-adjust")]).toEqual([
        system("CanvasText"),
        "none",
      ]);
      expect(looks(one(el, beside)).fill).toBe(system("Highlight"));
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  });

  it("is each swatch of a chart's legend, in its line's colour", async () => {
    const el = await charted({ theme });
    const swatches = all(el, ".chart-legend-swatch").map((each) => looks(each).fill);
    const lines = [...(el.shadowRoot as ShadowRoot).querySelectorAll("polyline")].map(
      (line) => getComputedStyle(line).stroke,
    );
    expect(swatches).toEqual(lines);
    expect(new Set(swatches).size).toBe(2);
  });
});

describe.each(THEMES)("lines, under theme '%s'", (theme) => {
  it("are around the Delete that confirms in the history drawer", async () => {
    const el = await drawer({ theme });
    (all(el, ".drawer-row-delete").at(-1) as HTMLElement).click();
    expectLine(one(el, ".drawer-confirm-yes"));
  });

  it("are around the control that holds the segments", async () => {
    expectLine(one(await connectorTools({ theme }), ".connector-seg"));
  });

  it("are not around a label", async () => {
    const list = await editor("skills", { theme });
    const tools = await connectorTools({ theme });
    const form = await routineForm({ theme });
    const labels = [
      ...all(list, ".skill-row-scope"),
      ...all(tools, ".connector-tag"),
      ...all(form, ".routine-destructive"),
      ...all(await savedWidget({ theme, scope: "shared" }), ".shared-mark"),
    ];
    expect(new Set(labels.map((each) => each.classList[0])).size).toBe(4);
    labels.forEach(expectNoLine);
  });
});

it("draws a file's chip without a line in the default theme, and a refused one with it", async () => {
  const el = await composing();
  expectNoLine(one(el, ".attachment-chip--ready"));
  expectLine(one(el, ".attachment-chip--error"));
});

describe.each(PALETTES)("in the %s palette", (palette) => {
  beforeEach(() => forceColours(palette));

  it("the inbox's badge has a line, and its count a fill", async () => {
    const el = await badge();
    expectLine(one(el, ".badge"));
    expect(looks(one(el, ".count")).fill).toBe(system("Highlight"));
    expectReadable(one(el, ".count"));
    await expectHover(one(el, ".badge"));
  });

  it("the mark of a conversation in the inbox is a ring", async () => {
    const { fill, line } = looks(one(await inbox(), ".mark"));
    expect([isClear(fill), line]).toEqual([true, `2px solid ${system("CanvasText")}`]);
  });

  it.each(["list", "pills"] as const)(
    "the marks of the %s differ from each other",
    async (variant) => {
      const el = await threads({ variant });
      const main = one(el, ".row-main");
      const drawn = ["mark-running", "mark-waiting", "mark-unread", "mark-failed"].map((name) => {
        const mark = document.createElement("span");
        mark.className = "mark";
        mark.setAttribute("part", `mark ${name}`);
        main.append(mark);
        const { fill, line } = looks(mark);
        return [isClear(fill) ? "clear" : fill, line];
      });
      const [clear, text, highlight] = ["Canvas", "CanvasText", "Highlight"].map(system);
      expect(drawn).toEqual([
        ["clear", `2px solid ${highlight}`],
        ["clear", `2px solid ${text}`],
        [highlight, `2px solid ${highlight}`],
        [text, `2px solid ${text}`],
      ]);
      expect(new Set([clear, text, highlight]).size).toBe(3);
      // Beside the ones the list drew itself.
      expect(all(el, ".mark, .unread").length).toBeGreaterThan(4);
    },
  );

  it("a widget's buttons change under the pointer, its Delete among them", async () => {
    const el = await savedWidget();
    for (const name of ["delete", "refresh", "pin", "a2ui-button-control"]) {
      await expectHover(one(el, `[part~="${name}"]`));
    }
  });

  it("a surface's buttons change under the pointer, in every variant", async () => {
    const el = await surfaced();
    for (const variant of ["primary", "default"]) {
      await expectHover(one(el, `[data-variant="${variant}"] ${SURFACE_BUTTON}`));
    }
  });

  it("an answer's buttons change under the pointer, and a pressed thumb stays pressed", async () => {
    const el = await answer();
    const [good, poor] = all(el, ".message-action[aria-pressed]") as [HTMLElement, HTMLElement];
    for (const each of [one(el, ".trigger"), one(el, ".regenerate"), poor]) {
      await expectHover(each);
    }
    await userEvent.click(good);
    await userEvent.hover(good);
    expectToldApart(good, poor);
  });

  it("the other buttons drawn like them change under the pointer", async () => {
    const card = asking("approval");
    await expectHover(one(card, MAIN));
    await expectHover(one(card, OTHER));
    await expectHover(one(await inbox(), ".deny"));
    const list = await threads();
    one(list, ".delete").click();
    await expectHover(one(list, ".confirm .yes"));
  });

  it("the focus shows on the open conversation of the history drawer", async () => {
    const open = one(await drawer(), ".drawer-row--active .drawer-row-select");
    await userEvent.keyboard("{Tab}");
    open.focus();
    expect(getComputedStyle(open)).toMatchObject({
      outlineColor: system("HighlightText"),
      outlineOffset: "-3px",
    });
    expect(getComputedStyle(open).outlineStyle).not.toBe("none");
  });

  it("the focus shows on a chosen segment and a pressed thumb", async () => {
    const segment = one(await connectorTools(), `.connector-seg-btn${PRESSED}`);
    const thumb = one(await thumbs(), `.message-action${PRESSED}`);
    await userEvent.keyboard("{Tab}");
    segment.focus();
    // Inside the fill, whose control clips what is outside it.
    expect(getComputedStyle(segment)).toMatchObject({
      outlineColor: system("HighlightText"),
      outlineOffset: "-3px",
    });
    thumb.focus();
    expect(getComputedStyle(thumb)).toMatchObject({
      outlineColor: system("Highlight"),
      outlineOffset: "2px",
    });
    expect(getComputedStyle(thumb, "::after").getPropertyValue("forced-color-adjust")).toBe("auto");
  });
});

describe("the sheets", () => {
  /** Each sheet whose controls change with forced colours, by its file. */
  const SHEETS = {
    INPUT_STYLES,
    ANSWER_STYLES,
    CONNECTORS_STYLES,
    BUSY_STYLES,
    INBOX_STYLES,
    THREADS_STYLES,
    HISTORY_STYLES,
    ROUTINES_STYLES,
    BUTTON_STYLES,
    CONTROL_STYLES,
    QUIET_STYLES,
    MESSAGE_ACTION_STYLES,
    WIDGET_STYLES,
    SKILLS_MENU_STYLES,
    TOOL_GROUP_STYLES,
    TOOL_STEP_STYLES,
    SUBAGENT_CONTROL_STYLES,
    MODERN_STYLES,
    ATTACHMENT_CHIP_STYLES,
    MESSAGE_STYLES,
    LAUNCHER_STYLES,
    SHEET_STYLES,
    COLLAPSE_STYLES,
    CHART_STYLES,
  };

  it.each(Object.entries(SHEETS))(
    "%s names a system colour under forced colours alone",
    (_, css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      const [forced, rest] = [true, false].map((wanted) =>
        [...sheet.cssRules]
          .filter(
            (rule) =>
              (rule instanceof CSSMediaRule &&
                rule.conditionText.includes("forced-colors: active")) === wanted,
          )
          .map((rule) => rule.cssText)
          .join("\n"),
      );
      const SYSTEM =
        /\b(?:Highlight|HighlightText|Canvas|CanvasText|ButtonText)\b|forced-color-adjust/i;
      expect(forced).toMatch(SYSTEM);
      expect(rest).not.toMatch(SYSTEM);
    },
  );
});

describe("a page's own tokens and parts", () => {
  it("colour the main button without forced colours, and give way to the reader's with them", async () => {
    const tokens = { "--ag-ui-accent": "#c2185b", "--ag-ui-on-accent": "#fffff0" };
    const el = asking("approval", { tokens });
    expectToldApart(one(el, MAIN), one(el, OTHER));
    await forceColours();
    expect(looks(one(el, MAIN))).toMatchObject({
      fill: "rgb(194, 24, 91)",
      ink: "rgb(255, 255, 240)",
    });
  });

  it("keep a part's shape, and never leave the reader's text on a page's fill", async () => {
    pageSheet("ag-ui-chat::part(approval-approve) { background: #eeeeee; border-radius: 3px; }");
    const el = asking("approval");
    expectToldApart(one(el, MAIN), one(el, OTHER));
    expect(looks(one(el, MAIN)).radius).toBe("3px");
    await forceColours();
    expect(looks(one(el, MAIN))).toMatchObject({ fill: "rgb(238, 238, 238)", radius: "3px" });
  });

  it("give way inside an active row, and hold there without forced colours", async () => {
    pageSheet("ag-ui-chat::part(skill-item-desc) { background: #eeeeee; color: #111111; }");
    const el = await menu("skills");
    expectWithin(one(el, '.skill-item[aria-selected="true"]'));
    await forceColours();
    expect(looks(one(el, ".skill-item-desc"))).toMatchObject({
      fill: "rgb(238, 238, 238)",
      ink: "rgb(17, 17, 17)",
    });
  });

  it("keep a page's system colours on a mark, a label and the badge", async () => {
    pageSheet(`
      ag-ui-threads::part(mark-waiting) { border-color: LinkText; }
      ag-ui-skills::part(skill-scope) { border-color: LinkText; }
      ag-ui-inbox::part(badge) { border-color: LinkText; }
    `);
    const drawn = [
      one(await threads(), '[part~="mark-waiting"]'),
      one(await editor("skills"), '[part~="skill-scope"]'),
      one(await badge(), ".badge"),
    ];
    for (const each of drawn) {
      expect(getComputedStyle(each).borderTopColor).toBe(system("LinkText"));
    }
  });

  it.each([
    ["launcher", "launcher-badge"],
    ["bar", "launcher-badge"],
    ["peek", "sheet-strip-badge"],
  ] as const)(
    "never leave a badge's number on a page's own colours, collapsed to its %s",
    async (to, part) => {
      pageSheet(`ag-ui-chat::part(${part}) { background: #eeeeee; color: white; }`);
      const { innerWidth, innerHeight } = window;
      await page.viewport(to === "peek" ? 390 : innerWidth, innerHeight);
      try {
        const badge = one(await collapsedUnread(to), `[part~="${part}"]`);
        expect(looks(badge)).toMatchObject({
          fill: system("Highlight"),
          ink: system("HighlightText"),
        });
      } finally {
        await page.viewport(innerWidth, innerHeight);
      }
    },
  );

  it("keep a page's system colours on the upload bar", async () => {
    pageSheet("ag-ui-chat::part(attachment-chip-bar-fill) { background: LinkText; }");
    const bar = one(await uploading(), ".attachment-chip-bar-fill");
    expect(looks(bar).fill).toBe(system("LinkText"));
  });
});
