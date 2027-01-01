import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestQuestion } from "../../src/ui/interrupts/question_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import {
  asking,
  chat,
  composing,
  drawer,
  type Options,
  type Tokens,
} from "../helpers/chat_controls.js";
import { all, CLEAR, colour, looks, one } from "../helpers/control_looks.js";
import { expectNoLine, forceColours, PALETTES } from "../helpers/forced_colours.js";
import {
  connectorRemove,
  connectorTools,
  editor,
  menu,
  placesFetch,
  routineForm,
  steps,
  thumbs,
} from "../helpers/forced_places.js";
import { inkContrast } from "../helpers/ink_contrast.js";
import { sidedChat } from "../helpers/sided_chat.js";
import { checkpoints, chips, surfaced } from "../helpers/standalone_controls.js";
import { delegated, starting, unconnected } from "../helpers/transcript_scenes.js";

/** The ledger theme's own look: monospace capitals on square buttons, one card that asks, plain labels. */

const CARDS = ["approval", "question", "confirm", "consent"] as const;
const LABELS = ".skill-row-scope, .connector-tag, .routine-destructive";
const TEXT_BUTTONS = ".skill-editor-btn, [part~='a2ui-button-control'], [part~='a2ui-save-button']";
const PICKED = ".routine-day, .connector-seg-btn, [part~='a2ui-choice-picker-option']";
const FIELDS =
  "input:not([type='checkbox'], [type='radio'], [type='file']), select, textarea:not(.input)";
const STANDING = [".mcp-app-view-exit", ".run-notice-undo", ".model-file-download"];
/** Those whose corner and size the base sheet fixes, by the text around them. */
const FLOATING = [".code-copy", ".jump-latest", ".quote-selection"];

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", placesFetch);
});

afterEach(async () => {
  await forceColours();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("dir");
  document.body.replaceChildren();
  document.head.querySelector("style[data-test]")?.remove();
});

const ledger = (tokens: Tokens = {}, width = 375): Options => ({ theme: "ledger", tokens, width });

function page(css: string): void {
  const sheet = document.createElement("style");
  sheet.dataset["test"] = "";
  sheet.textContent = css;
  document.head.append(sheet);
}

/** A button of the chat's own that only a run, a view or a file draws, by its class. */
function stand(el: HTMLElement, selector: string): HTMLElement {
  const drawn = document.createElement("button");
  drawn.className = selector.slice(1);
  drawn.textContent = "Exit";
  one(el, ".messages").append(drawn);
  return drawn;
}

const card = (el: HTMLElement): HTMLElement => one(el, ".approval, .question, .confirm");

async function skillForm(options: Options): Promise<HTMLElement> {
  const el = await editor("skills", options, "chat");
  one(el, ".skill-row:nth-child(2) .skill-row-open").click();
  await expect.poll(() => all(el, "[part~='skill-share']").length).toBe(1);
  return el;
}

async function routineDelete(options: Options): Promise<HTMLElement> {
  const el = await editor("routines", options, "chat");
  one(el, "[part~='routine-delete']").click();
  await expect.poll(() => all(el, "[part~='routine-delete-agree']").length).toBe(1);
  return el;
}

async function deleting(options: Options): Promise<AgUiChat> {
  const el = await drawer(options);
  one(el, ".drawer-row-delete").click();
  await expect.poll(() => all(el, ".drawer-confirm-yes").length).toBe(1);
  return el;
}

/** The drawer with one row under its new name and the filter over them. */
async function renaming(options: Options): Promise<AgUiChat> {
  const el = await drawer(options);
  one(el, ".drawer-row-rename").click();
  await expect.poll(() => all(el, ".drawer-rename-input").length).toBe(1);
  // Two rows are too few for the drawer to offer it.
  (el.shadowRoot as ShadowRoot).querySelector(".drawer-filter")?.removeAttribute("hidden");
  return el;
}

/** An approval whose arguments are being edited, field by field or as JSON. */
function editing(mode: "fields" | "json", options: Options): AgUiChat {
  const el = asking("approval", options);
  one(el, `.approval-mode:nth-child(${mode === "fields" ? 1 : 2})`).click();
  return el;
}

function wording(options: Options): AgUiChat {
  const el = chat(options);
  void requestQuestion(one(el, ".messages"), { question: "Which year?" });
  return el;
}

async function saving(options: Options): Promise<AgUiChat> {
  const el = await surfaced(options);
  one(el, "[part~='a2ui-save-button']").click();
  await expect.poll(() => all(el, "[part~='a2ui-save-input']").length).toBe(1);
  return el;
}

async function replying(options: Options): Promise<AgUiChat> {
  const el = await delegated(options);
  one(el, ".subagent-steer").click();
  return el;
}

const lettering = (el: HTMLElement) => {
  const { fontFamily, fontSize, fontWeight, letterSpacing, textTransform } = getComputedStyle(el);
  return { fontFamily, fontSize, fontWeight, letterSpacing, textTransform };
};

const corners = (el: HTMLElement): readonly string[] => {
  const style = getComputedStyle(el);
  return [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ];
};
const SQUARE = ["2px", "2px", "2px", "2px"];

const name = (el: HTMLElement): string => el.getAttribute("part") ?? el.className;

/** The family the theme gives code, as the browser writes it. */
function mono(el: HTMLElement): string {
  const probe = document.createElement("span");
  probe.style.fontFamily = "var(--_code-font)";
  (el.shadowRoot as ShadowRoot).append(probe);
  const { fontFamily } = getComputedStyle(probe);
  probe.remove();
  return fontFamily;
}

describe("a text button under theme 'ledger'", () => {
  it("is square, in 11px semi-bold monospace capitals, wherever it is drawn", async () => {
    const seen: string[] = [];
    for (const el of [
      ...CARDS.map((kind) => asking(kind, ledger())),
      await deleting(ledger()),
      await replying(ledger()),
      await checkpoints(ledger()),
      await skillForm(ledger()),
      await routineDelete(ledger()),
      await connectorRemove(ledger(), "chat"),
      await saving(ledger()),
      // Last, since it answers for the page's server itself.
      await unconnected(ledger()),
    ]) {
      const family = mono(el);
      const buttons = all(
        el,
        `${TEXT_BUTTONS}, [part~='a2ui-save-submit'], [part~='a2ui-save-close']`,
      );
      expect(buttons.length).toBeGreaterThan(0);
      for (const each of buttons) {
        expect(lettering(each), name(each)).toEqual({
          fontFamily: family,
          fontSize: "11px",
          fontWeight: "600",
          letterSpacing: "0.66px",
          textTransform: "uppercase",
        });
        expect(corners(each), name(each)).toEqual(SQUARE);
        seen.push(name(each));
      }
    }
    const parts = seen.join(" ");
    for (const part of [
      "approval-approve",
      "approval-mode",
      "confirm-always",
      "question-button",
      "drawer-new",
      "drawer-confirm-yes",
      "subagent-reply-send",
      "connector-connect-button",
      "skill-save",
      "routine-delete-agree",
      "connector-remove-agree",
      "a2ui-button-control",
      "a2ui-save-button",
      "a2ui-save-submit",
    ]) {
      expect(parts).toContain(part);
    }
  });

  it.each([...STANDING, ...FLOATING])("is so on %s", (selector) => {
    const el = chat(ledger());
    const button = stand(el, selector);
    expect(corners(button)).toEqual(SQUARE);
    expect(lettering(button)).toMatchObject({ fontSize: "11px", textTransform: "uppercase" });
  });

  it("is so on a code block's Copy", async () => {
    const el = await sidedChat(ledger());
    const copy = one(el, ".code-copy");
    expect.soft(corners(copy)).toEqual(SQUARE);
    expect.soft(lettering(copy)).toEqual({
      fontFamily: mono(el),
      fontSize: "11px",
      fontWeight: "600",
      letterSpacing: "0.66px",
      textTransform: "uppercase",
    });
    expect(copy.textContent).toBe("Copy");
  });

  it("keeps the string the host wrote", () => {
    const el = asking("approval", ledger());
    expect(one(el, ".approval-btn--approve").textContent).toBe("Approve");
  });
});

describe.each(["ledger", "ledger dark"])("a card that asks under theme '%s'", (theme) => {
  it("is one card, whichever of the four asks", () => {
    const drawn = CARDS.map((kind) => {
      const el = asking(kind, { theme });
      const style = getComputedStyle(card(el));
      const ink = `1px solid ${colour(el, "--_fg")}`;
      expect([style.borderTop, style.borderRight, style.borderBottom, style.borderLeft]).toEqual([
        ink,
        ink,
        ink,
        `3px solid ${colour(el, "--_accent")}`,
      ]);
      expect(corners(card(el))).toEqual(SQUARE);
      return [style.border, style.backgroundColor, style.padding, style.rowGap].join(" | ");
    });
    expect(new Set(drawn).size).toBe(1);
  });

  it.each(["approval", "question"] as const)("has a grey line once answered: %s", (kind) => {
    const el = asking(kind, { theme });
    card(el).setAttribute("data-resolved", "");
    const { borderLeftColor, borderTopColor } = getComputedStyle(card(el));
    expect([borderLeftColor, borderTopColor]).toEqual([
      colour(el, "--_border"),
      colour(el, "--_border"),
    ]);
  });
});

describe.each(["ltr", "rtl"] as const)("where the text starts under theme 'ledger', %s", (dir) => {
  const [start, end] = dir === "ltr" ? (["Left", "Right"] as const) : (["Right", "Left"] as const);

  beforeEach(() => {
    document.documentElement.dir = dir;
  });

  it.each(CARDS)("is the accent edge of a card: %s", (kind) => {
    const style = getComputedStyle(card(asking(kind, ledger())));
    expect([style[`border${start}Width`], style[`border${end}Width`]]).toEqual(["3px", "1px"]);
  });

  it("is the line of the reader's message, with its padding", async () => {
    const style = getComputedStyle(one(await thumbs(ledger()), ".message--user"));
    expect([style[`border${start}Width`], style[`border${end}Width`]]).toEqual(["2px", "0px"]);
    expect([style[`padding${start}`], style[`padding${end}`]]).toEqual(["12px", "0px"]);
    expect([style.paddingTop, style.paddingBottom]).toEqual(["2px", "2px"]);
    expect(style[`borderBottom${start}Radius`]).toBe("0px");
  });

  it("is where the mark before the title stands, apart from it", () => {
    const mark = getComputedStyle(one(chat(ledger()), ".header-title"), "::before");
    expect([mark[`margin${end}`], mark[`margin${start}`]]).toEqual(["8px", "0px"]);
  });
});

describe("what is picked, filled in or attached under theme 'ledger'", () => {
  it("is square and monospace, in the letters it was written in, on a day and a segment", async () => {
    for (const el of [
      await routineForm(ledger(), "chat"),
      await connectorTools(ledger(), "chat"),
      await surfaced(ledger()),
    ]) {
      const picked = all(el, PICKED);
      expect(picked.length).toBeGreaterThan(1);
      for (const each of picked) {
        expect(lettering(each), name(each)).toMatchObject({
          fontFamily: mono(el),
          textTransform: "none",
        });
        const box = each.closest<HTMLElement>(".connector-seg") ?? each;
        expect(corners(box), name(each)).toEqual(SQUARE);
      }
    }
  });

  it.each<readonly [string, () => Promise<HTMLElement> | HTMLElement, string]>([
    ["a file", () => composing(ledger()), ".attachment-chip"],
    ["a starter", () => starting(ledger()), ".skill-chip"],
    ["a tool's card", () => delegated(ledger()), ".tool-call"],
    ["an editor's question", () => routineDelete(ledger()), ".routine-confirm"],
    ["a connector left out", () => unconnected(ledger()), ".connect-row"],
  ])("is square: %s", async (_name, draw, selector) => {
    const found = all(await draw(), selector);
    expect(found.length).toBeGreaterThan(0);
    for (const each of found) {
      expect(corners(each)).toEqual(SQUARE);
    }
  });

  it("leaves a card in a step group to the group's own edges", async () => {
    const el = await steps(ledger());
    expect(looks(one(el, ".tool-group .tool-call")).radius).toBe("0px");
  });

  it("has the stronger line on every field, the drawer's own two included", async () => {
    for (const [draw, within, count] of [
      [() => editing("fields", ledger()), ".approval", 2],
      [() => editing("json", ledger()), ".approval", 1],
      [() => wording(ledger()), ".question", 1],
      [() => replying(ledger()), ".subagent-reply", 1],
      [() => skillForm(ledger()), ".skill-form", 3],
      [() => routineForm(ledger(), "chat"), ".skill-form", 5],
      [() => saving(ledger()), ".messages", 1],
      [() => renaming(ledger()), ".drawer", 2],
    ] as const) {
      const el = await draw();
      const fields = all(el, `${within} :is(${FIELDS})`);
      expect(fields.length, within).toBeGreaterThanOrEqual(count);
      for (const field of fields) {
        expect(corners(field), name(field)).toEqual(SQUARE);
        // A name being edited keeps the accent line it had.
        const accent = field.matches(".drawer-rename-input, .approval-args:focus-visible");
        const line = accent ? "--_accent" : "--_line-strong";
        expect(looks(field).line, name(field)).toBe(`1px solid ${colour(el, line)}`);
      }
    }
  });

  it("keeps the red line of a field that was refused", () => {
    const el = editing("fields", ledger());
    const field = one(el, "input.approval-field-input");
    field.setAttribute("aria-invalid", "true");
    expect(looks(field).line).toBe(`1px solid ${colour(el, "--_danger")}`);
  });
});

describe("a label under theme 'ledger'", () => {
  const labelled = async (): Promise<readonly HTMLElement[]> => [
    await skillForm(ledger()),
    await connectorTools(ledger(), "chat"),
    await routineForm(ledger(), "chat"),
  ];

  it("is monospace capitals, with no fill and no line", async () => {
    const seen = new Set<string>();
    for (const el of await labelled()) {
      for (const label of all(el, LABELS)) {
        seen.add(label.classList[0] as string);
        expect(lettering(label)).toMatchObject({
          fontFamily: mono(el),
          textTransform: "uppercase",
        });
        const { fill, line } = looks(label);
        expect([fill, line]).toEqual([CLEAR, `1px solid ${CLEAR}`]);
        const { paddingLeft, paddingRight } = getComputedStyle(label);
        expect([paddingLeft, paddingRight]).toEqual(["0px", "0px"]);
        expect(label.textContent).not.toBe(label.textContent.toUpperCase());
      }
    }
    expect(seen.size).toBe(3);
  });

  it.each(PALETTES)("does not look like a button in forced colours, %s", async (palette) => {
    await forceColours(palette);
    for (const el of await labelled()) {
      const labels = all(el, LABELS);
      expect(labels.length).toBeGreaterThan(0);
      labels.forEach(expectNoLine);
    }
  });
});

describe("a long German label under theme 'ledger'", () => {
  const LONG = "Genehmigen und die Buchung des Besprechungsraums sofort und verbindlich ausführen";

  /** Every one of `controls` is inside `box`, and `box` has nothing to scroll sideways to. */
  function expectInside(box: HTMLElement, controls: readonly HTMLElement[]): void {
    const { left, right } = box.getBoundingClientRect();
    expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
    expect(controls.length).toBeGreaterThan(0);
    for (const each of controls) {
      const edges = each.getBoundingClientRect();
      expect(edges.left, name(each)).toBeGreaterThanOrEqual(left);
      expect(edges.right, name(each)).toBeLessThanOrEqual(right);
      expect(each.scrollWidth, name(each)).toBeLessThanOrEqual(each.clientWidth);
    }
  }

  it.each(["approval", "question"] as const)("wraps inside a card 280px wide: %s", (kind) => {
    const el = chat(ledger({}, 280));
    const strings = { ...DEFAULT_UI_STRINGS, approve: LONG, submit: LONG };
    const list = one(el, ".messages");
    if (kind === "approval") {
      void requestApproval(list, { message: "Raum buchen?" }, { strings });
    } else {
      void requestQuestion(list, { question: "Welcher?", options: [LONG] }, { strings });
    }
    expectInside(card(el), all(el, `.${kind} button`));
    const answer = one(el, kind === "approval" ? ".approval-btn--approve" : ".question-btn");
    expect(answer.offsetHeight).toBeGreaterThan(36);
  });

  it.each([375, 320])("cuts off none of a connector's footer buttons at %ipx", async (width) => {
    const el = await connectorTools(ledger({}, width), "chat");
    const footer = one(el, ".panel-view-footer");
    expect(all(el, ".panel-view-footer button")).toHaveLength(5);
    expectInside(footer, all(el, ".panel-view-footer button"));
    const words = [
      "Entfernen",
      "Ausschalten",
      "Abmelden",
      "Erneut testen",
      "Änderungen genehmigen",
    ];
    all(el, ".panel-view-footer button").forEach((each, at) => {
      each.textContent = words[at] as string;
    });
    expectInside(footer, all(el, ".panel-view-footer button"));
  });
});

describe.each(["ledger", "ledger dark"])("what theme '%s' draws can be read", (theme) => {
  it("at 4.5:1 for the words of a control and 3:1 for its icon", async () => {
    const options = { theme, width: 375 };
    const scenes = [
      ...CARDS.map((kind) => asking(kind, options)),
      await replying(options),
      await chips(options),
      await starting(options),
      await deleting(options),
      await checkpoints(options),
      await thumbs(options),
      await menu("skills", options),
      await saving(options),
      await skillForm(options),
      await routineForm(options, "chat"),
      await routineDelete(options),
      await connectorRemove(options, "chat"),
      await unconnected(options),
    ];
    const controls = `button, ${PICKED}, ${LABELS}`;
    let filled = 0;
    let icons = 0;
    for (const el of scenes) {
      for (const each of all(el, controls)) {
        const seen = each.checkVisibility({ opacityProperty: true });
        if (!seen || each.matches(":disabled, [aria-disabled='true']")) {
          continue;
        }
        const words = each.textContent.trim() !== "";
        filled += words && looks(each).fill !== CLEAR ? 1 : 0;
        icons += words ? 0 : 1;
        expect(inkContrast(each), name(each)).toBeGreaterThanOrEqual(words ? 4.5 : 3);
      }
    }
    expect(filled).toBeGreaterThan(20);
    expect(icons).toBeGreaterThan(10);
  });
});

describe("a host's own values under theme 'ledger'", () => {
  it("set the corner of what is pressed or picked with --ag-ui-control-radius", async () => {
    const own = ledger({ "--ag-ui-control-radius": "9px" });
    for (const [el, control] of [
      [asking("confirm", own), ".confirm-btn--confirm"],
      [asking("approval", own), ".approval-btn--deny"],
      [await drawer(own), ".drawer-new"],
      [await skillForm(own), "[part~='skill-save']"],
      [await routineForm(own, "chat"), ".routine-day"],
      [await connectorTools(own, "chat"), ".connector-seg"],
      [await surfaced(own), "[part~='a2ui-choice-picker-option']"],
      [await surfaced(own), "[part~='a2ui-save-button']"],
      [await unconnected(own), ".connect-row-button"],
    ] as const) {
      expect(looks(one(el, control)).radius, control).toBe("9px");
    }
    for (const selector of [".mcp-app-view-exit", ...FLOATING]) {
      expect(looks(stand(chat(own), selector)).radius, selector).toBe("9px");
    }
  });

  it("keep --ag-ui-radius on what it rounded, under the control's own token", async () => {
    const radius = { "--ag-ui-radius": "5px" };
    expect(looks(one(await renaming(ledger(radius)), ".drawer-filter")).radius).toBe("5px");
    expect(looks(one(await drawer(ledger(radius)), ".drawer-new")).radius).toBe("5px");
    const row = await unconnected(ledger(radius));
    expect(looks(one(row, ".connect-row")).radius).toBe("5px");
    expect(looks(one(row, ".connect-row-button")).radius).toBe("5px");
    const both = chat(ledger({ ...radius, "--ag-ui-control-radius": "9px" }));
    for (const selector of STANDING) {
      expect(looks(stand(both, selector)).radius, selector).toBe("5px");
    }
  });

  it("keep the size of a button's text and the line of a field", async () => {
    const own = ledger({
      "--ag-ui-text-xs": "9px",
      "--ag-ui-text-sm": "15px",
      "--ag-ui-text-md": "17px",
      "--ag-ui-border": "rgb(1, 2, 3)",
    });
    for (const [el, control, size] of [
      [asking("confirm", own), ".confirm-btn--confirm", "9px"],
      [asking("approval", own), ".approval-btn--approve", "17px"],
      [asking("question", own), ".question-btn", "17px"],
      [await skillForm(own), "[part~='skill-save']", "15px"],
      [await surfaced(own), "[part~='a2ui-button-control']", "15px"],
    ] as const) {
      expect(lettering(one(el, control)).fontSize, control).toBe(size);
    }
    const chatSize = ledger({ "--ag-ui-font-size": "19px", "--ag-ui-text-md": "17px" });
    const deny = one(asking("approval", chatSize), ".approval-btn--deny");
    expect(lettering(deny).fontSize).toBe("19px");
    expect(looks(one(editing("fields", own), "input.approval-field-input")).line).toBe(
      "1px solid rgb(1, 2, 3)",
    );
  });

  it("keep the size of the text around a floating button, and of the button with it", () => {
    const size = (tokens: Tokens, selector: string): number =>
      Math.round(Number.parseFloat(lettering(stand(chat(ledger(tokens)), selector)).fontSize));
    expect(size({ "--ag-ui-text-lg": "20px" }, ".code-copy")).toBe(15);
    for (const selector of [".jump-latest", ".quote-selection"]) {
      expect(size({ "--ag-ui-font-size": "20px" }, selector), selector).toBe(17);
      expect(size({ "--ag-ui-text-md": "20px" }, selector), selector).toBe(17);
    }
  });

  it("win over the look where a page styles a part", async () => {
    const own = "rgb(1, 2, 3)";
    page(`
      ag-ui-chat::part(approval), ag-ui-chat::part(question) { border: 2px solid ${own}; border-radius: 7px; background: ${own}; padding: 6px; }
      ag-ui-chat::part(approval-approve) { font: 500 15px serif; letter-spacing: 0; text-transform: none; border-radius: 7px; }
      ag-ui-chat::part(skill-scope) { background: ${own}; border-color: ${own}; border-radius: 7px; }
      ag-ui-chat::part(question-input) { border-radius: 7px; border-color: ${own}; }
    `);
    const approval = asking("approval", ledger());
    const question = wording(ledger());
    for (const el of [approval, question]) {
      const style = getComputedStyle(card(el));
      expect([style.border, style.borderRadius, style.backgroundColor, style.padding]).toEqual([
        `2px solid ${own}`,
        "7px",
        own,
        "6px",
      ]);
    }
    const approve = one(approval, ".approval-btn--approve");
    expect(lettering(approve)).toEqual({
      fontFamily: "serif",
      fontSize: "15px",
      fontWeight: "500",
      letterSpacing: "normal",
      textTransform: "none",
    });
    expect(looks(approve).radius).toBe("7px");
    const field = looks(one(question, ".question-input"));
    expect([field.line, field.radius]).toEqual([`1px solid ${own}`, "7px"]);
    const label = looks(one(await skillForm(ledger()), ".panel-view-body .skill-row-scope"));
    expect(label).toMatchObject({ fill: own, line: `1px solid ${own}`, radius: "7px" });
  });
});
