import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { INPUT_STYLES } from "../../src/a2ui/inputs/input_styles.js";
import { ANSWER_STYLES } from "../../src/answer/answer_styles.js";
import { CONNECTORS_STYLES } from "../../src/connectors/connectors_styles.js";
import { defineChat } from "../../src/core/define_chat.js";
import { INBOX_STYLES } from "../../src/inbox/inbox_styles.js";
import { THREADS_STYLES } from "../../src/threads/threads_styles.js";
import { HISTORY_STYLES } from "../../src/ui/history/history_styles.js";
import { ROUTINES_STYLES } from "../../src/ui/routines/routines_styles.js";
import { BUTTON_STYLES } from "../../src/ui/shell/button_styles.js";
import { CONTROL_STYLES } from "../../src/ui/shell/control_styles.js";
import { QUIET_STYLES } from "../../src/ui/themes/quiet_styles.js";
import { MESSAGE_ACTION_STYLES } from "../../src/ui/transcript/message_action_styles.js";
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
  badge,
  connectorTools,
  editor,
  placesFetch,
  routineForm,
  thumbs,
} from "../helpers/forced_places.js";
import {
  answer,
  checkpoints,
  inbox,
  savedWidget,
  surfaced,
  threads,
} from "../helpers/standalone_controls.js";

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

  it("is a thumb, in a chat and in an answer", async () => {
    const answered = await answer({ theme });
    one(answered, ".message-action[aria-pressed]").click();
    for (const el of [await thumbs({ theme }), answered]) {
      expectToldApart(one(el, `.message-action${PRESSED}`), one(el, `.message-action${UNPRESSED}`));
    }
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
    INBOX_STYLES,
    THREADS_STYLES,
    HISTORY_STYLES,
    ROUTINES_STYLES,
    BUTTON_STYLES,
    CONTROL_STYLES,
    QUIET_STYLES,
    MESSAGE_ACTION_STYLES,
    WIDGET_STYLES,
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
      // The drawer's Delete takes a width back, and the colour is the browser's.
      expect(forced).toMatch(css === HISTORY_STYLES ? /border-width: 1px/ : SYSTEM);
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
});
