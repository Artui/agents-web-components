import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerA2ui } from "../../src/a2ui.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestQuestion } from "../../src/ui/interrupts/question_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { asking, chat, composing, drawer, type Options } from "../helpers/chat_controls.js";
import { all, CLEAR, colour, height, looks, one } from "../helpers/control_looks.js";
import { EXPORT_CATALOG } from "../helpers/export_widget.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";
import {
  connectorRemove,
  connectorTools,
  editor,
  placesFetch,
  routineForm,
  steps,
  thumbs,
} from "../helpers/forced_places.js";
import { bytes, inkContrast } from "../helpers/ink_contrast.js";
import { checkpoints, surfaced } from "../helpers/standalone_controls.js";
import { delegated, unconnected } from "../helpers/transcript_scenes.js";

/** What the soft theme draws its own way: pills, one tinted card, round fields and tinted labels. */

const CARDS = ["approval", "question", "confirm"] as const;
const LABELS = ".skill-row-scope, .connector-tag, .routine-destructive";
const TEXT_BUTTONS = ".skill-editor-btn, [part~='a2ui-button-control'], [part~='a2ui-save-button']";
const FIELDS = "input:not([type='checkbox'], [type='radio'], [type='file']), select, textarea";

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

/** The form of the skill the caller shared, with its scope and Stop sharing. */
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

/** A question answered in the reader's own words. */
function wording(options: Options): AgUiChat {
  const el = chat(options);
  void requestQuestion(one(el, ".messages"), { question: "Which year?" });
  return el;
}

/** A generated card with a text field and a choice that can be searched. */
async function generatedForm(options: Options): Promise<AgUiChat> {
  const el = chat(options, { endpoint: "/agent/" });
  const components = [
    { id: "root", component: "Column", children: ["name", "tags"] },
    { id: "name", component: "TextField", label: "Name", value: { "@path": "/name" } },
    {
      id: "tags",
      component: "ChoicePicker",
      label: "Tags",
      filterable: true,
      options: [{ label: "Red", value: "red" }],
      value: { "@path": "/tags" },
    },
  ];
  const { catalogId } = EXPORT_CATALOG;
  const surface = { surfaceId: "s1", catalogId, components, dataModel: { name: "", tags: [] } };
  const operations = [{ version: "1.0", createSurface: surface }];
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.activity("a2ui-surface", { a2ui_operations: operations }, "a2ui-surface-1");
        emit.runEnd();
      },
    }).agent;
  registerA2ui(el, { catalog: EXPORT_CATALOG });
  void el.sendMessage("the form");
  await expect.poll(() => all(el, "[part~='a2ui-choice-picker-filter']").length).toBe(1);
  return el;
}

/** Whether every line of the words of `button` is inside its rounded corners. */
function expectWordsInside(button: HTMLElement): void {
  const box = button.getBoundingClientRect();
  const set = Number.parseFloat(getComputedStyle(button).borderTopLeftRadius);
  const corner = Math.min(set, box.height / 2, box.width / 2);
  const words = document.createRange();
  words.selectNodeContents(button);
  const lines = [...words.getClientRects()];
  expect(lines.length).toBeGreaterThan(0);
  for (const { left, right, top, bottom } of lines) {
    for (const [x, y] of [
      [left - box.left, top - box.top],
      [box.right - right, top - box.top],
      [left - box.left, box.bottom - bottom],
      [box.right - right, box.bottom - bottom],
    ] as const) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      const past = Math.hypot(Math.max(corner - x, 0), Math.max(corner - y, 0));
      expect(past, button.textContent ?? "").toBeLessThanOrEqual(corner);
    }
  }
}

describe.each(["soft", "soft dark", "soft auto"])("under theme '%s'", (theme) => {
  it("draws the approval, question and confirm cards as one tinted card", () => {
    const line = (el: HTMLElement) => `1px solid ${colour(el, "--_border")}`;
    for (const kind of [...CARDS, "consent"] as const) {
      const el = asking(kind, { theme });
      const card = one(el, kind === "consent" ? ".confirm" : `.${kind}`);
      const { fill, line: drawn, radius } = looks(card);
      const { paddingTop, paddingLeft } = getComputedStyle(card);
      expect([fill, drawn, radius, paddingTop, paddingLeft], kind).toEqual([
        colour(el, "--_tint"),
        line(el),
        "18px",
        "16px",
        "16px",
      ]);
      card.setAttribute("data-resolved", "");
      expect([looks(card).fill, looks(card).line], kind).toEqual([fill, drawn]);
    }
  });

  it("leaves the main button of a confirm card the heavier one", () => {
    const el = asking("confirm", { theme });
    const weight = (name: string) => getComputedStyle(one(el, `.confirm-btn--${name}`)).fontWeight;
    expect(["confirm", "cancel", "always"].map(weight)).toEqual(["600", "500", "500"]);
  });

  it("keeps the fields of a card on the panel's own fill", () => {
    for (const el of [
      editing("fields", { theme }),
      editing("json", { theme }),
      wording({ theme }),
    ]) {
      const fields = all(el, `.messages :is(${FIELDS})`);
      expect(fields.length).toBeGreaterThan(0);
      for (const field of fields) {
        expect(looks(field).fill, field.className).toBe(colour(el, "--_bg"));
      }
    }
  });

  it("makes every text button a full pill, a generated card's and a taller host's too", async () => {
    const tall = { theme, tokens: { "--ag-ui-control-size-lg": "60px" } };
    const seen: HTMLElement[] = [];
    const left = await unconnected({ theme });
    // That chat's own server took the place of the shared one.
    vi.stubGlobal("fetch", placesFetch);
    for (const el of [
      left,
      ...CARDS.map((kind) => asking(kind, { theme })),
      ...CARDS.map((kind) => asking(kind, tall)),
      await drawer({ theme }),
      await delegated({ theme }),
      await checkpoints({ theme }),
      await skillForm({ theme }),
      await routineDelete({ theme }),
      await connectorRemove({ theme }, "chat"),
      await surfaced({ theme }),
    ]) {
      const buttons = all(el, TEXT_BUTTONS);
      expect(buttons.length).toBeGreaterThan(0);
      for (const each of buttons) {
        expect(Number.parseFloat(looks(each).radius), each.className).toBeGreaterThanOrEqual(
          height(each) / 2,
        );
      }
      seen.push(...buttons);
    }
    const parts = seen.map((each) => each.getAttribute("part") ?? "").join(" ");
    for (const part of [
      "approval-approve",
      "confirm-always",
      "question-button",
      "drawer-new",
      "subagent-steer",
      "connector-connect-button",
      "skill-save",
      "routine-delete-agree",
      "a2ui-button-control",
      "a2ui-save-button",
    ]) {
      expect(parts).toContain(part);
    }
  });

  it("makes one pill of the two segments, which hold their fills inside it", async () => {
    const el = await connectorTools({ theme }, "chat");
    const seg = one(el, ".connector-seg");
    expect(Number.parseFloat(looks(seg).radius)).toBeGreaterThanOrEqual(height(seg) / 2);
    expect(getComputedStyle(seg).overflow).toBe("hidden");
    expect(all(el, ".connector-seg-btn").map((each) => looks(each).radius)).toContain("0px");
  });

  it("gives every text field 12px corners, the drawer's rename and filter included", async () => {
    const task = await delegated({ theme });
    one(task, ".subagent-steer").click();
    const saving = await surfaced({ theme });
    one(saving, "[part~='a2ui-save-button']").click();
    await expect.poll(() => all(saving, "[part~='a2ui-save-input']").length).toBe(1);
    for (const [el, within, count] of [
      [editing("fields", { theme }), ".approval", 2],
      [editing("json", { theme }), ".approval", 1],
      [wording({ theme }), ".question", 1],
      [task, ".subagent-reply", 1],
      [await skillForm({ theme }), ".skill-form", 3],
      [await routineForm({ theme }, "chat"), ".skill-form", 5],
      [await generatedForm({ theme }), ".messages", 2],
      [saving, ".messages", 1],
      // Last: a field that loses the focus is a rename that is over.
      [await renaming({ theme }), ".drawer", 2],
    ] as const) {
      const fields = all(el, `${within} :is(${FIELDS})`);
      expect(fields.length, within).toBeGreaterThanOrEqual(count);
      for (const field of fields) {
        expect(looks(field).radius, field.getAttribute("part") ?? within).toBe("12px");
      }
    }
  });

  it("tints a routine's delete question, with 14px corners", async () => {
    const el = await routineDelete({ theme });
    const { fill, radius } = looks(one(el, ".routine-confirm"));
    expect([fill, radius]).toEqual([colour(el, "--_tint"), "14px"]);
  });

  it("gives a label 7px corners, the scope in the accent's ink", async () => {
    const skill = await skillForm({ theme });
    const seen: string[] = [];
    for (const el of [
      skill,
      await connectorTools({ theme }, "chat"),
      await routineForm({ theme }, "chat"),
    ]) {
      for (const label of all(el, LABELS)) {
        const { paddingLeft, paddingRight } = getComputedStyle(label);
        expect([looks(label).radius, paddingLeft, paddingRight]).toEqual(["7px", "8px", "8px"]);
        seen.push(label.className);
      }
    }
    expect(new Set(seen).size).toBe(3);
    expect(looks(one(skill, ".skill-row-scope"))).toMatchObject({
      fill: colour(skill, "--_tint-2"),
      ink: colour(skill, "--_accent-ink"),
      line: `1px solid ${CLEAR}`,
    });
  });

  it("tints a file, a refused one too", async () => {
    const el = await composing({ theme });
    const files = all(el, ".attachment-chip");
    expect(files.map((each) => looks(each).fill)).toEqual(files.map(() => colour(el, "--_tint")));
    expect(files).toHaveLength(2);
  });

  it("keeps words at 4.5:1 and icons at 3:1 on every fill", async () => {
    const task = await delegated({ theme });
    const answers = await thumbs({ theme });
    const files = await composing({ theme });
    const history = await drawer({ theme });
    const scenes: (readonly [HTMLElement, string])[] = [
      ...CARDS.map((kind) => [asking(kind, { theme }), `.${kind}`] as const),
      [editing("fields", { theme }), ".approval"],
      [task, ".subagent-controls"],
      [files, ".attachment-tray"],
      [await skillForm({ theme }), ".panel-view"],
      [await routineDelete({ theme }), ".routine-confirm"],
      [await routineForm({ theme }, "chat"), ".panel-view"],
      [await connectorRemove({ theme }, "chat"), ".routine-confirm, .panel-view-footer"],
      [await connectorTools({ theme }, "chat"), ".connector-seg, .connector-tag"],
      [await surfaced({ theme }), ".messages"],
      [history, ".drawer-header"],
    ];
    let words = 0;
    for (const [el, within] of scenes) {
      for (const each of all(el, `:is(${within}), :is(${within}) *`)) {
        const said = [...each.childNodes].some(
          (node) => node instanceof Text && node.data.trim() !== "",
        );
        if (said && !each.matches("option, style, :disabled")) {
          const name = `${each.className} "${each.textContent}"`;
          expect(inkContrast(each), name).toBeGreaterThanOrEqual(4.5);
          words += 1;
        }
      }
    }
    expect(words).toBeGreaterThan(60);
    const icons = [
      ...all(answers, ".message-action"),
      ...all(files, ".attachment-chip :is(svg, button)"),
      ...all(history, ".drawer svg"),
      ...all(files, ".composer button svg"),
      ...all(await steps({ theme }), ".tool-group-head svg"),
    ];
    expect(icons.length).toBeGreaterThan(8);
    for (const icon of icons) {
      expect(inkContrast(icon), icon.outerHTML.slice(0, 90)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("a long German label in a card 280px wide", () => {
  const LONG = "Genehmigen und die Buchung des Besprechungsraums sofort und verbindlich ausführen";

  it.each(["approval", "question"] as const)("wraps in the %s, clear of the corners", (kind) => {
    const el = chat({ theme: "soft", width: 280 });
    const strings = { ...DEFAULT_UI_STRINGS, approve: LONG, submit: LONG };
    const list = one(el, ".messages");
    if (kind === "approval") {
      void requestApproval(list, { message: "Raum buchen?" }, { strings });
    } else {
      void requestQuestion(list, { question: "Welcher?", options: [LONG] }, { strings });
    }
    const card = one(el, `.${kind}`).getBoundingClientRect();
    const button = one(el, kind === "approval" ? ".approval-btn--approve" : ".question-btn");
    expect(button.textContent).toBe(LONG);
    const box = button.getBoundingClientRect();
    expect(height(button)).toBeGreaterThan(36);
    expect(box.left).toBeGreaterThanOrEqual(card.left + 16);
    expect(box.right).toBeLessThanOrEqual(card.right - 16);
    // Which line comes nearest a corner depends on where the words break.
    for (let width = 240; width <= 320; width += 1) {
      el.style.width = `${width}px`;
      expectWordsInside(button);
    }
  });
});

describe("a host's own tokens and parts, under soft", () => {
  const theme = "soft";

  it("set the corner of every button and of the segments with --ag-ui-control-radius", async () => {
    const own = { theme, tokens: { "--ag-ui-control-radius": "5px" } };
    for (const [el, control] of [
      [asking("confirm", own), ".confirm-btn--confirm"],
      [asking("approval", own), ".approval-btn--deny"],
      [await skillForm(own), "[part~='skill-save']"],
      [await connectorTools(own, "chat"), ".connector-seg"],
      [await surfaced(own), "[part~='a2ui-save-button']"],
    ] as const) {
      expect(looks(one(el, control)).radius, control).toBe("5px");
    }
  });

  it("keep the colours and the corner they set before", async () => {
    const tokens = {
      "--ag-ui-assistant-bg": "rgb(200, 250, 200)",
      "--ag-ui-input-bg": "rgb(250, 250, 200)",
      "--ag-ui-border": "rgb(1, 1, 1)",
      "--ag-ui-tint": "rgb(230, 240, 250)",
      "--ag-ui-radius": "3px",
    };
    const own = { theme, tokens };
    const file = one(await composing(own), ".attachment-chip--ready");
    const answer = tokens["--ag-ui-assistant-bg"];
    expect(getComputedStyle(file).backgroundImage).toBe(`linear-gradient(${answer}, ${answer})`);
    expect(looks(file).line).toBe("1px solid rgb(1, 1, 1)");
    expect(looks(one(editing("fields", own), "input.approval-field-input")).fill).toBe(
      tokens["--ag-ui-input-bg"],
    );
    expect(looks(one(asking("approval", own), ".approval")).fill).toBe(tokens["--ag-ui-tint"]);
    expect(looks(one(await renaming(own), ".drawer-filter")).radius).toBe("3px");
    const rounder = { theme, tokens: { "--ag-ui-radius": "20px" } };
    expect(looks(one(await renaming(rounder), ".drawer-filter")).radius).toBe("20px");
  });

  it("keep --ag-ui-radius on New chat and Connect, under the control's own token", async () => {
    const radius = { "--ag-ui-radius": "5px" };
    const both = { ...radius, "--ag-ui-control-radius": "9px" };
    for (const [tokens, corner] of [
      [radius, "5px"],
      [both, "9px"],
      [{}, "22px"],
    ] as const) {
      expect(looks(one(await drawer({ theme, tokens }), ".drawer-new")).radius).toBe(corner);
      const row = await unconnected({ theme, tokens });
      expect(looks(one(row, ".connect-row-button")).radius).toBe(corner);
    }
  });

  it("keep a part's rule over the theme's", async () => {
    const page = document.createElement("style");
    page.textContent = `
      ag-ui-chat::part(approval), ag-ui-chat::part(question) { border: 2px solid rgb(1, 2, 3); border-radius: 4px; background: rgb(250, 251, 252); padding: 6px; }
      ag-ui-chat::part(question-input) { border-radius: 2px; }
      ag-ui-chat::part(skill-scope) { color: rgb(1, 2, 3); border-radius: 999px; }
      ag-ui-chat::part(attachment-chip) { background: rgb(4, 5, 6); }
    `;
    document.body.append(page);
    const question = wording({ theme });
    for (const card of [
      one(asking("approval", { theme }), ".approval"),
      one(question, ".question"),
    ]) {
      expect(looks(card)).toMatchObject({
        fill: "rgb(250, 251, 252)",
        line: "2px solid rgb(1, 2, 3)",
        radius: "4px",
      });
      expect(getComputedStyle(card).paddingTop).toBe("6px");
    }
    expect(looks(one(question, ".question-input")).radius).toBe("2px");
    const scope = looks(one(await skillForm({ theme }), ".skill-row-scope"));
    expect([bytes(scope.ink), scope.radius]).toEqual([[1, 2, 3, 255], "999px"]);
    expect(looks(one(await composing({ theme }), ".attachment-chip--ready")).fill).toBe(
      "rgb(4, 5, 6)",
    );
  });
});
