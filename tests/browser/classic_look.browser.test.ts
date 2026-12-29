import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { defineChat } from "../../src/core/define_chat.js";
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
import {
  collapsedUnread,
  connectorRemove,
  connectorTools,
  editor,
  placesFetch,
  routineForm,
  thumbs,
} from "../helpers/forced_places.js";
import { bytes, inkContrast } from "../helpers/ink_contrast.js";
import { surfaced } from "../helpers/standalone_controls.js";
import { delegated, unconnected } from "../helpers/transcript_scenes.js";

/** The classic theme's own look: its corners, its question cards, its labels and its dark colours. */

const SCHEMES = ["classic", "classic dark"];
const CARDS = [
  ["approval", ".approval"],
  ["confirm", ".confirm"],
  ["consent", ".confirm"],
  ["question", ".question"],
] as const;
const LABELS = ".skill-row-scope, .connector-tag, .routine-destructive";
const CHIP = "[part~='a2ui-choice-picker-option']";

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", placesFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  document.head.querySelector("style[data-test]")?.remove();
});

async function skillForm(options: Options): Promise<HTMLElement> {
  const el = await editor("skills", options, "chat");
  one(el, ".skill-row:nth-child(2) .skill-row-open").click();
  await expect.poll(() => all(el, "[part~='skill-share']").length).toBe(1);
  return el;
}

/** A question whose first option is picked, which its button waits for. */
function picked(options: Options): HTMLElement {
  const el = asking("question", options);
  one(el, ".question-options input").click();
  return el;
}

/** The drawer with the first conversation's title being changed, or the question its Delete asks. */
async function drawerRow(press: "rename" | "delete", options: Options): Promise<HTMLElement> {
  const el = await drawer(options);
  one(el, `.drawer-row-${press}`).click();
  return el;
}

/** A chat with the button that leaves a full-screen MCP App, which only that view shows. */
function withExit(options: Options): HTMLElement {
  const el = chat(options);
  const exit = document.createElement("button");
  exit.className = "mcp-app-view-exit";
  exit.textContent = DEFAULT_UI_STRINGS.mcpAppExitFullscreen;
  one(el, ".messages").append(exit);
  return el;
}

/** The corner of every control under one theme, by its part or its class. */
async function corners(tokens: Tokens = {}): Promise<Record<string, string>> {
  const options = { theme: "classic", tokens };
  const task = await delegated(options);
  one(task, ".subagent-steer").click();
  const read: readonly (readonly [HTMLElement, readonly string[]])[] = [
    [asking("approval", options), [".approval-btn--deny"]],
    [task, [".subagent-cancel", ".subagent-reply-send"]],
    [await skillForm(options), ["[part~='skill-save']"]],
    [await routineForm(options, "chat"), [".routine-day"]],
    [await connectorTools(options, "chat"), [".connector-seg"]],
    [
      await surfaced(options),
      ["[part~='a2ui-button-control']", CHIP, "[part~='a2ui-save-button']"],
    ],
    [await composing(options), [".attachment-chip--ready"]],
    [await drawerRow("rename", options), [".drawer-rename-input", ".drawer-new"]],
    [await unconnected(options), [".connect-row-button"]],
    [withExit(options), [".mcp-app-view-exit"]],
  ];
  return Object.fromEntries(
    read.flatMap(([el, selectors]) =>
      selectors.map((selector) => [selector, looks(one(el, selector)).radius]),
    ),
  );
}

const TASK = [".subagent-cancel", ".subagent-reply-send"];
const PANEL = [".drawer-new", ".connect-row-button", ".mcp-app-view-exit"];

describe("the corners of theme 'classic'", () => {
  it("are 8px, and 6px on a task's small buttons", async () => {
    const read = await corners();
    expect(Object.keys(read)).toHaveLength(14);
    for (const [selector, corner] of Object.entries(read)) {
      expect(corner, selector).toBe(TASK.includes(selector) ? "6px" : "8px");
    }
  });

  it("are the host's --ag-ui-control-radius on every one of them", async () => {
    for (const [selector, corner] of Object.entries(
      await corners({ "--ag-ui-control-radius": "3px", "--ag-ui-radius": "20px" }),
    )) {
      expect(corner, selector).toBe("3px");
    }
  });

  it("still take --ag-ui-radius on the three that took it", async () => {
    const read = await corners({ "--ag-ui-radius": "20px" });
    for (const [selector, corner] of Object.entries(read)) {
      const own = TASK.includes(selector) ? "6px" : "8px";
      expect(corner, selector).toBe(PANEL.includes(selector) ? "20px" : own);
    }
  });
});

describe.each(SCHEMES)("a card that asks, under theme '%s'", (theme) => {
  it.each(CARDS)("has a grey line and an accent top edge: %s", (kind, selector) => {
    const el = asking(kind, { theme });
    const card = one(el, selector);
    const style = getComputedStyle(card);
    const grey = `1px solid ${colour(el, "--_border")}`;
    expect(looks(card).line).toBe(`3px solid ${colour(el, "--_accent-text")}`);
    expect([style.borderRight, style.borderBottom, style.borderLeft]).toEqual([grey, grey, grey]);
    expect(looks(card).radius).toBe("12px");
  });

  it("loses the accent once it is answered", async () => {
    for (const [el, selector, answer] of [
      [asking("approval", { theme }), ".approval", ".approval-btn--deny"],
      [picked({ theme }), ".question", ".question-btn"],
    ] as const) {
      one(el, answer).click();
      const card = one(el, `${selector}[data-resolved]`);
      expect(looks(card).line).toBe(`3px solid ${colour(el, "--_border")}`);
    }
  });
});

describe.each(SCHEMES)("the labels under theme '%s'", (theme) => {
  it("are tinted, with their own corner, and the scope is in the accent's hue", async () => {
    const skill = await skillForm({ theme });
    const scope = one(skill, ".panel-view-body .skill-row-scope");
    const [r = 0, g = 0, b = 0] = bytes(looks(scope).ink);
    expect(Math.min(b - r, b - g)).toBeGreaterThan(60);
    const labels = [
      scope,
      ...all(await connectorTools({ theme }, "chat"), LABELS),
      ...all(await routineForm({ theme }, "chat"), LABELS),
    ];
    expect(labels.length).toBeGreaterThan(2);
    for (const label of labels) {
      const { paddingLeft, paddingRight } = getComputedStyle(label);
      expect([paddingLeft, paddingRight, looks(label).radius]).toEqual(["7px", "7px", "5px"]);
      expect(looks(label).line).toBe(`1px solid ${CLEAR}`);
    }
  });

  it.each(["", "#2563eb", "#e11d48", "#0a785a", "#ffd54a"])(
    "can be read on a row under the pointer, with the accent '%s'",
    async (accent) => {
      const tokens = accent === "" ? {} : { "--ag-ui-accent": accent };
      const el = await editor("skills", { theme, tokens }, "chat");
      const row = one(el, ".skill-row:has(.skill-row-scope)");
      const scope = row.querySelector(".skill-row-scope") as HTMLElement;
      expect(inkContrast(scope)).toBeGreaterThanOrEqual(4.5);
      await userEvent.hover(row);
      expect(looks(row).fill).toBe(colour(el, "--_hover"));
      expect(inkContrast(scope)).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe.each(SCHEMES)("what is drawn on a fill, under theme '%s'", (theme) => {
  it("reads at 4.5:1 on every filled control", async () => {
    const task = await delegated({ theme });
    one(task, ".subagent-steer").click();
    const routines = await editor("routines", { theme }, "chat");
    one(routines, "[part~='routine-delete']").click();
    await expect.poll(() => all(routines, "[part~='routine-delete-agree']").length).toBe(1);
    const filled: readonly (readonly [HTMLElement, string])[] = [
      [asking("approval", { theme }), ".approval-btn--approve"],
      [asking("confirm", { theme }), ".confirm-btn--confirm"],
      [picked({ theme }), ".question-btn"],
      [task, ".subagent-reply-send"],
      [task, ".subagent-steer"],
      [await skillForm({ theme }), "[part~='skill-save']"],
      [await routineForm({ theme }, "chat"), ".routine-day:has(:checked)"],
      [await connectorTools({ theme }, "chat"), ".connector-seg-btn[aria-pressed='true']"],
      [await connectorRemove({ theme }, "chat"), "[part~='connector-remove-agree']"],
      [routines, "[part~='routine-delete-agree']"],
      [await surfaced({ theme }), "[data-variant='primary'] > [part~='a2ui-button-control']"],
      [await surfaced({ theme }), `${CHIP}[data-selected]`],
      [await composing({ theme }), ".attachment-chip--ready"],
      [await drawerRow("delete", { theme }), ".drawer-confirm-yes"],
    ];
    for (const [el, selector] of filled) {
      const control = one(el, selector);
      expect(bytes(looks(control).fill)[3], selector).toBe(255);
      expect(inkContrast(control), selector).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("draws every icon of a control at 3:1", async () => {
    const seen = new Set<string>();
    for (const el of [
      await thumbs({ theme }),
      await composing({ theme }),
      await drawer({ theme }),
      await connectorTools({ theme }, "chat"),
    ]) {
      for (const icon of all(el, ".chat button svg")) {
        const button = icon.closest("button") as HTMLButtonElement;
        if (button.disabled) {
          continue;
        }
        seen.add(button.className);
        expect(inkContrast(icon), button.className).toBeGreaterThanOrEqual(3);
      }
    }
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe("the red of theme 'classic dark'", () => {
  it("is one light red, as text and as a fill, with near-black on the fill", async () => {
    const el = await drawerRow("delete", { theme: "classic dark" });
    expect(looks(one(el, ".drawer-confirm-yes"))).toMatchObject({
      fill: "rgb(248, 113, 113)",
      ink: "rgb(17, 17, 17)",
    });
    expect(looks(one(el, ".drawer-confirm-label")).ink).toBe("rgb(248, 113, 113)");
    expect(colour(asking("approval", { theme: "classic" }), "--_danger")).toBe("rgb(185, 28, 28)");
  });

  it("keeps the count on the unread badge readable", async () => {
    for (const theme of SCHEMES) {
      const el = await collapsedUnread("launcher", theme);
      expect(inkContrast(one(el, ".launcher-badge"))).toBeGreaterThanOrEqual(4.5);
      el.remove();
    }
  });

  it("is the host's own where it sets one, with white on it as before", async () => {
    const tokens = { "--ag-ui-danger": "#9f1239" };
    const el = await drawerRow("delete", { theme: "classic dark", tokens });
    const agree = looks(one(el, ".drawer-confirm-yes"));
    expect([agree.fill, bytes(agree.ink)]).toEqual(["rgb(159, 18, 57)", [255, 255, 255, 255]]);
    const own = { ...tokens, "--ag-ui-on-danger": "#ffe4e6" };
    const chosen = await drawerRow("delete", { theme: "classic dark", tokens: own });
    expect(looks(one(chosen, ".drawer-confirm-yes")).ink).toBe("rgb(255, 228, 230)");
  });
});

describe("a long German label", () => {
  it.each(SCHEMES)("wraps inside a question card at 280px, under theme '%s'", (theme) => {
    const el = chat({ theme, width: 280 });
    const long = "Genehmigen und die Buchung sofort und verbindlich ausführen";
    void requestQuestion(
      one(el, ".messages"),
      {
        question: "Soll die Rückerstattung an alle Kundinnen und Kunden jetzt ausgelöst werden?",
        options: ["Zuerst die Buchhaltung und die Geschäftsleitung benachrichtigen", "Später"],
      },
      { strings: { ...DEFAULT_UI_STRINGS, submit: long } },
    );
    const card = one(el, ".question").getBoundingClientRect();
    const submit = one(el, ".question-btn");
    expect(submit.textContent).toBe(long);
    expect(looks(submit).height).toBeGreaterThan(50);
    expect(card.right).toBeLessThanOrEqual(el.getBoundingClientRect().right);
    for (const part of all(el, ".question *")) {
      const { left, right } = part.getBoundingClientRect();
      expect([left >= card.left, right <= card.right], part.className).toEqual([true, true]);
      expect(part.scrollWidth, part.className).toBeLessThanOrEqual(part.clientWidth + 1);
    }
  });
});

describe("a host's own tokens and parts, under theme 'classic'", () => {
  it("draw a card and a label as the page says", async () => {
    const sheet = document.createElement("style");
    sheet.dataset["test"] = "";
    sheet.textContent = `
      ag-ui-chat::part(approval) { border: 2px solid rgb(1, 2, 3); border-radius: 4px; }
      ag-ui-chat::part(skill-scope) { border-radius: 9px; padding: 1px 2px; color: rgb(4, 5, 6); }
      ag-ui-chat::part(subagent-cancel) { border-radius: 1px; }
    `;
    document.head.append(sheet);
    const options = { theme: "classic" };
    const card = one(asking("approval", options), ".approval");
    expect(looks(card)).toMatchObject({ line: "2px solid rgb(1, 2, 3)", radius: "4px" });
    const scope = one(await skillForm(options), ".panel-view-body .skill-row-scope");
    expect(looks(scope)).toMatchObject({ ink: "rgb(4, 5, 6)", radius: "9px" });
    expect(getComputedStyle(scope).paddingLeft).toBe("2px");
    expect(looks(one(await delegated(options), ".subagent-cancel")).radius).toBe("1px");
  });

  it("colour the card's line and its top edge", () => {
    const tokens = { "--ag-ui-accent": "rgb(10, 60, 40)", "--ag-ui-border": "rgb(1, 2, 3)" };
    const el = asking("question", { theme: "classic", tokens });
    const card = one(el, ".question");
    expect(bytes(getComputedStyle(card).borderTopColor)).toEqual([10, 60, 40, 255]);
    expect(getComputedStyle(card).borderLeft).toBe("1px solid rgb(1, 2, 3)");
  });
});
