import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { asking, chat, composing, drawer, type Options } from "../helpers/chat_controls.js";
import {
  all,
  CLEAR,
  colour,
  DEFAULT_THEMES,
  lineContrast,
  looks,
  OTHER_THEMES,
  one,
} from "../helpers/control_looks.js";
import {
  connectorRemove,
  connectorTools,
  editor,
  menu,
  placesFetch,
  routineForm,
  thumbs,
} from "../helpers/forced_places.js";
import { bytes, inkContrast } from "../helpers/ink_contrast.js";
import { surfaced } from "../helpers/standalone_controls.js";
import { delegated, unconnected } from "../helpers/transcript_scenes.js";

/**
 * The looks every built-in theme shares, read in the chat: a label, a dangerous action, the second
 * button of a pair, a chosen state, what the pointer does, and the marked row of a menu.
 */

const NAMED = [...OTHER_THEMES, "ledger dark"];
const EVERY = [...DEFAULT_THEMES, ...NAMED];
const PRESSED = '.message-action[aria-pressed="true"]';

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", placesFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("dir");
  document.body.replaceChildren();
  document.head.querySelector("style[data-test]")?.remove();
});

/** A rule of the page's own. */
function pageSheet(css: string): void {
  const sheet = document.createElement("style");
  sheet.dataset["test"] = "";
  sheet.textContent = css;
  document.head.append(sheet);
}

/** The form of the skill the caller shared: its scope beside Stop sharing, Turn off in the footer. */
async function skillForm(options: Options): Promise<HTMLElement> {
  const el = await editor("skills", options, "chat");
  one(el, ".skill-row:nth-child(2) .skill-row-open").click();
  await expect.poll(() => all(el, "[part~='skill-share']").length).toBe(1);
  return el;
}

/** The routines, with the question a row's Delete asks open. */
async function routineDelete(options: Options): Promise<HTMLElement> {
  const el = await editor("routines", options, "chat");
  one(el, "[part~='routine-delete']").click();
  await expect.poll(() => all(el, "[part~='routine-delete-agree']").length).toBe(1);
  return el;
}

/** Whether the pointer in the middle of `each` is over it, and not over what covers it. */
function reached(el: HTMLElement, each: HTMLElement): boolean {
  const { left, top, width, height } = each.getBoundingClientRect();
  const at = (el.shadowRoot as ShadowRoot).elementFromPoint(left + width / 2, top + height / 2);
  return each.contains(at);
}

/** A red line round red words, on whatever is behind the button. */
function expectOutlined(el: HTMLElement, danger: HTMLElement): void {
  const red = colour(el, "--_danger-text");
  expect(looks(danger)).toMatchObject({ ink: red, line: `1px solid ${red}` });
  expect(looks(danger).fill).not.toBe(colour(el, "--_danger"));
}

describe.each(EVERY)("a label, under theme '%s'", (theme) => {
  it("is a tint with no line, and can be read, also on a row under the pointer", async () => {
    const skills = await editor("skills", { theme }, "chat");
    const row = one(skills, ".skill-row:has(.skill-row-scope)");
    await userEvent.hover(row);
    expect(looks(row).fill).toBe(colour(skills, "--_hover"));
    expect(
      inkContrast(row.querySelector(".skill-row-scope") as HTMLElement),
    ).toBeGreaterThanOrEqual(4.5);
    const tools = await connectorTools({ theme }, "chat");
    expect(all(tools, ".connector-tag").length).toBeGreaterThan(0);
    for (const label of [
      one(await skillForm({ theme }), ".panel-view-body .skill-row-scope"),
      ...all(tools, ".connector-tag"),
      one(await routineForm({ theme }, "chat"), ".routine-destructive"),
    ]) {
      expect(looks(label).line, label.className).toBe(`1px solid ${CLEAR}`);
      // Code draws brackets in place of the tint, and ledger capitals.
      const plain = theme === "code" || theme.startsWith("ledger");
      expect(bytes(looks(label).fill)[3] === 0, label.className).toBe(plain);
      expect(inkContrast(label), label.className).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe.each(EVERY)("a button, under theme '%s'", (theme) => {
  it("that takes something away is a red outline, filled in the question that confirms", async () => {
    const skill = await skillForm({ theme });
    expectOutlined(skill, one(skill, "[part~='skill-turn-off']"));
    const connector = await connectorRemove({ theme }, "chat");
    expectOutlined(connector, one(connector, ".panel-view-footer [part~='connector-remove']"));
    const task = await delegated({ theme });
    expectOutlined(task, one(task, ".subagent-cancel"));
    const routines = await routineDelete({ theme });
    for (const [el, agree] of [
      [connector, one(connector, "[part~='connector-remove-agree']")],
      [routines, one(routines, "[part~='routine-delete-agree']")],
    ] as const) {
      expect(looks(agree).fill).toBe(colour(el, "--_danger"));
      expect(inkContrast(agree)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("beside the main one has a hairline, and the actions every row repeats have none", async () => {
    const skill = await skillForm({ theme });
    const line = `1px solid ${colour(skill, "--_border")}`;
    expect(looks(one(skill, "[part~='skill-cancel']")).line).toBe(line);
    const routines = await routineDelete({ theme });
    expect(looks(one(routines, "[part~='routine-delete-cancel']")).line).toBe(line);
    const repeated = all(routines, ".routine-buttons button");
    expect(repeated.length).toBeGreaterThan(2);
    for (const each of repeated) {
      expect(looks(each).line).toBe(`1px solid ${CLEAR}`);
    }
  });

  it("changes under the pointer, as a day, a segment and a chip do, and not while disabled", async () => {
    const scenes = [
      asking("approval", { theme }),
      asking("confirm", { theme }),
      await drawer({ theme }),
      await delegated({ theme }),
      await skillForm({ theme }),
      await routineForm({ theme }, "chat"),
      await connectorTools({ theme }, "chat"),
      await surfaced({ theme }),
      await unconnected({ theme }),
    ];
    const drawn = [
      ".skill-editor-btn",
      ".routine-day",
      ".connector-seg-btn",
      "[part~='a2ui-button-control']",
      "[part~='a2ui-choice-picker-option']",
      "[part~='a2ui-save-button']",
    ].join();
    const seen = new Set<string>();
    for (const el of scenes) {
      for (const other of scenes) {
        other.style.display = other === el ? "" : "none";
      }
      for (const each of all(el, drawn)) {
        each.scrollIntoView({ block: "center" });
        // The history drawer's own button is there, under the chat, while the drawer is closed.
        if (each.matches(":disabled") || !reached(el, each)) {
          continue;
        }
        const name = each.getAttribute("part") ?? each.className;
        expect(getComputedStyle(each).boxShadow, name).toBe("none");
        const { line } = looks(each);
        await userEvent.hover(each);
        expect(getComputedStyle(each).boxShadow, name).toContain("inset");
        expect(looks(each).line, name).toBe(line);
        for (const word of name.split(" ")) {
          seen.add(word);
        }
        if (each instanceof HTMLButtonElement) {
          each.disabled = true;
          expect(getComputedStyle(each).boxShadow, name).toBe("none");
          each.disabled = false;
        }
      }
    }
    for (const part of [
      "approval-approve",
      "approval-deny",
      "subagent-cancel",
      "drawer-new",
      "skill-save",
      "a2ui-choice-picker-option",
      "a2ui-save-button",
    ]) {
      expect([...seen]).toContain(part);
    }
  });

  it("leaves a chip of a disabled choice as it is under the pointer", async () => {
    const el = await surfaced({ theme });
    const chip = one(el, "[part~='a2ui-choice-picker-option']");
    (chip.closest("fieldset") as HTMLFieldSetElement).disabled = true;
    await userEvent.hover(chip);
    expect(chip.matches(":hover")).toBe(true);
    expect(getComputedStyle(chip).boxShadow).toBe("none");
  });

  it("keeps its words readable where it is filled, at rest and under the pointer", async () => {
    const task = await delegated({ theme });
    one(task, ".subagent-answer").click();
    const routine = await routineDelete({ theme });
    const form = await routineForm({ theme }, "chat");
    for (const each of [
      one(asking("approval", { theme }), ".approval-btn--approve"),
      one(task, ".subagent-reply-send"),
      one(routine, "[part~='routine-delete-agree']"),
      one(form, ".routine-day:has(:checked)"),
    ]) {
      expect(inkContrast(each), each.className).toBeGreaterThanOrEqual(4.5);
      // The wash as a colour of the fill itself, which a contrast is read from.
      const { fill, ink } = looks(each);
      each.style.background = `color-mix(in srgb, ${ink} 10%, ${fill})`;
      expect(inkContrast(each), `${each.className}, hovered`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe.each(NAMED)("a chosen state, under theme '%s'", (theme) => {
  it("is a grey fill on an open Steer, beside a plain Answer and a filled Send", async () => {
    const el = await delegated({ theme });
    const plain = looks(one(el, ".subagent-steer"));
    const accent = colour(el, "--_accent");
    expect(looks(one(el, ".subagent-answer")).fill).toBe(accent);
    one(el, ".subagent-steer").click();
    const steer = looks(one(el, ".subagent-steer"));
    expect([steer.ink, steer.line]).toEqual([colour(el, "--_fg"), plain.line]);
    expect([plain.fill, accent]).not.toContain(steer.fill);
    expect(inkContrast(one(el, ".subagent-steer"))).toBeGreaterThanOrEqual(4.5);
    expect(looks(one(el, ".subagent-answer"))).toEqual(plain);
    expect(looks(one(el, ".subagent-reply-send"))).toMatchObject({
      fill: accent,
      ink: colour(el, "--_on-accent"),
    });
  });

  it("is a tinted fill behind the coloured icon of a pressed thumb", async () => {
    const el = await thumbs({ theme });
    const thumb = one(el, PRESSED);
    await userEvent.unhover(thumb);
    expect(bytes(looks(thumb).fill)[3]).toBeGreaterThan(0);
    expect(looks(one(el, '.message-action[aria-pressed="false"]')).fill).toBe(CLEAR);
    expect(looks(thumb).ink).toBe(colour(el, "--_accent-text"));
    expect(inkContrast(thumb)).toBeGreaterThanOrEqual(3);
  });

  it("is the accent on a checkbox and a radio, in the transcript and in an editor", async () => {
    const question = asking("question", { theme });
    const form = await skillForm({ theme });
    for (const el of [question, form]) {
      const boxes = all(el, "input:is([type='radio'], [type='checkbox'])");
      expect(boxes.length).toBeGreaterThan(0);
      for (const box of boxes) {
        expect(getComputedStyle(box).accentColor).toBe(colour(el, "--_accent"));
      }
    }
  });

  it("leaves Connect and New chat in the text colour", async () => {
    const connecting = await unconnected({ theme });
    const row = looks(one(connecting, ".connect-row-button"));
    expect(row).toMatchObject({ ink: colour(connecting, "--_fg"), fill: CLEAR });
    const history = await drawer({ theme });
    expect(looks(one(history, ".drawer-new")).ink).toBe(colour(history, "--_fg"));
  });

  it("dashes a queued message at 3:1 or more", async () => {
    const chip = one(await composing({ theme }), ".queued-chip");
    expect(looks(chip).line).toContain("1px dashed");
    expect(lineContrast(chip)).toBeGreaterThanOrEqual(3);
  });
});

describe.each(DEFAULT_THEMES)("the default theme, as '%s'", (theme) => {
  it("tells an open Steer and a pressed thumb as it did, without a fill", async () => {
    const task = await delegated({ theme });
    const plain = looks(one(task, ".subagent-steer"));
    one(task, ".subagent-steer").click();
    expect(looks(one(task, ".subagent-steer"))).toEqual({
      ...plain,
      ink: colour(task, "--_accent-text"),
    });
    const el = await thumbs({ theme });
    await userEvent.unhover(one(el, PRESSED));
    expect(looks(one(el, PRESSED)).fill).toBe(CLEAR);
  });
});

describe.each(EVERY)("the marked row of a menu, under theme '%s'", (theme) => {
  it.each([
    ["skills", "ltr", "3px"],
    ["skills", "rtl", "-3px"],
    ["mentions", "ltr", "3px"],
    ["mentions", "rtl", "-3px"],
  ] as const)(
    "has an accent bar where its text starts and its text where the others have it, in the %s, %s",
    async (kind, dir, offset) => {
      document.documentElement.dir = dir;
      const el = await menu(kind, { theme });
      const marked = one(el, '.skill-item[aria-selected="true"]');
      const other = one(el, '.skill-item[aria-selected="false"]');
      const { backgroundColor, boxShadow, color } = getComputedStyle(marked);
      expect(boxShadow).toBe(`${colour(el, "--_accent-text")} ${offset} 0px 0px 0px inset`);
      expect(getComputedStyle(other).boxShadow).toBe("none");
      expect([backgroundColor, color]).toEqual([colour(el, "--_hover"), colour(el, "--_fg")]);
      const text = document.createRange();
      text.selectNodeContents(marked);
      const place = () => [text.getBoundingClientRect().toJSON(), marked.offsetHeight];
      const drawn = place();
      marked.setAttribute("aria-selected", "false");
      expect(getComputedStyle(marked).boxShadow).toBe("none");
      expect(place()).toEqual(drawn);
      marked.setAttribute("aria-selected", "true");
      marked.style.color = "var(--_accent-text)";
      expect(inkContrast(marked)).toBeGreaterThanOrEqual(3);
      pageSheet("ag-ui-chat::part(skill-item) { box-shadow: none; }");
      expect(getComputedStyle(marked).boxShadow).toBe("none");
    },
  );
});

describe.each(EVERY)("compact density, under theme '%s'", (theme) => {
  it("leaves a queued message the theme's own corner, and tightens the bubbles'", async () => {
    const corners = async (compact: boolean, tokens = {}) => {
      const el = await composing({ theme, tokens });
      if (compact) {
        el.setAttribute("density", "compact");
      }
      const bubble = getComputedStyle(one(el, ".message--user")).borderTopLeftRadius;
      return [looks(one(el, ".queued-chip")).radius, bubble];
    };
    const [own] = await corners(false);
    expect(await corners(true)).toEqual([own, "10px"]);
    expect(await corners(true, { "--ag-ui-msg-radius": "5px" })).toEqual(["5px", "5px"]);
  });
});

describe.each(EVERY)("a host's own tokens and parts, under theme '%s'", (theme) => {
  it("set the corner of the buttons with --ag-ui-control-radius", async () => {
    const own = { theme, tokens: { "--ag-ui-control-radius": "5px" } };
    for (const button of [
      one(asking("approval", own), ".approval-btn--deny"),
      one(asking("question", own), ".question-btn"),
      one(await skillForm(own), "[part~='skill-save']"),
      one(await drawer(own), ".drawer-new"),
      one(await unconnected(own), ".connect-row-button"),
      one(await delegated(own), ".subagent-steer"),
      one(await surfaced(own), "[part~='a2ui-button-control']"),
    ]) {
      expect(looks(button).radius, button.className).toBe("5px");
    }
  });

  it("win over the shared looks", async () => {
    const red = "rgb(1, 2, 3)";
    pageSheet(`
      ag-ui-chat::part(skill-scope) { border-color: ${red}; }
      ag-ui-chat::part(skill-turn-off) { border-color: ${red}; }
      ag-ui-chat::part(skill-cancel) { border-color: transparent; border-radius: 3px; }
      ag-ui-chat::part(subagent-steer) { background: ${red}; }
      ag-ui-chat::part(drawer-new) { color: ${red}; }
      ag-ui-chat::part(skill-item-active) { box-shadow: none; }
    `);
    const form = await skillForm({ theme });
    expect(looks(one(form, ".panel-view-body .skill-row-scope")).line).toBe(`1px solid ${red}`);
    expect(looks(one(form, "[part~='skill-turn-off']")).line).toBe(`1px solid ${red}`);
    const cancel = looks(one(form, "[part~='skill-cancel']"));
    expect([cancel.line, cancel.radius]).toEqual([`1px solid ${CLEAR}`, "3px"]);
    const task = await delegated({ theme });
    one(task, ".subagent-steer").click();
    expect(looks(one(task, ".subagent-steer")).fill).toBe(red);
    expect(looks(one(await drawer({ theme }), ".drawer-new")).ink).toBe(red);
    const marked = one(await menu("skills", { theme }), '.skill-item[aria-selected="true"]');
    expect(getComputedStyle(marked).boxShadow).toBe("none");
  });

  it("colour what is filled, tinted and marked", async () => {
    const tokens = { "--ag-ui-accent": "rgb(10, 90, 160)", "--ag-ui-danger": "rgb(160, 20, 60)" };
    const task: AgUiChat = await delegated({ theme, tokens });
    one(task, ".subagent-answer").click();
    expect(looks(one(task, ".subagent-reply-send")).fill).toBe(tokens["--ag-ui-accent"]);
    const routines = await routineDelete({ theme, tokens });
    expect(looks(one(routines, "[part~='routine-delete-agree']")).fill).toBe(
      tokens["--ag-ui-danger"],
    );
  });
});

describe("a chat's own page", () => {
  it("can set the colour of the transcript's checkboxes", () => {
    pageSheet("ag-ui-chat { accent-color: rgb(1, 2, 3); }");
    const el = asking("question", { theme: "classic" });
    expect(getComputedStyle(one(el, ".question input")).accentColor).toBe("rgb(1, 2, 3)");
    expect(getComputedStyle(chat({})).accentColor).toBe("rgb(1, 2, 3)");
  });
});
