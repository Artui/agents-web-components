import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { attachCopyButtons } from "../../src/ui/excerpts/attach_copy_buttons.js";
import { attachQuoteOffer } from "../../src/ui/excerpts/page_quote_offer.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { asking, chat, drawer, type Options, type Tokens } from "../helpers/chat_controls.js";
import { all, height, one, THEMES } from "../helpers/control_looks.js";
import {
  connectorRemove,
  connectorTools,
  editor,
  menu,
  placesFetch,
  routineForm,
  steps,
  thumbs,
  type Where,
} from "../helpers/forced_places.js";
import {
  answer,
  checkpoints,
  chips,
  confirming,
  inbox,
  savedWidget,
  standaloneFetch,
  surfaced,
  threads,
} from "../helpers/standalone_controls.js";
import { delegated, starting, unconnected } from "../helpers/transcript_scenes.js";

/** How tall what a finger presses is, and that a mouse and a host's own size see nothing of it. */

const EVERY = [...THEMES, "ledger dark"];
const PICKED =
  ".routine-day, .connector-seg-btn, [data-display='chips'] [part~='a2ui-choice-picker-option']";
const LABELS = ".skill-row-scope, .connector-tag, .routine-destructive";
/** Buttons with words that only a run, a view or a file draws, and what each of them is in. */
const STANDING = [
  "tool-call-raw-toggle",
  "tool-call-toggle",
  "thoughts-toggle",
  "child-report-toggle",
  "child-report-link",
  "child-session-link",
  "parent-breadcrumb-link",
  "run-notice-undo",
  "model-file-download",
  "mcp-app-view-exit",
  "quote-selection",
  "subagent-row",
  "code-copy",
];
const OWN = {
  "--ag-ui-control-size-sm": "26px",
  "--ag-ui-control-size-md": "32px",
  "--ag-ui-control-size-lg": "38px",
};

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", placesFetch);
});

afterEach(async () => {
  await touch(false);
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

async function touch(enabled: boolean): Promise<void> {
  await cdp().send("Emulation.setTouchEmulationEnabled", { enabled });
  expect(matchMedia("(pointer: coarse)").matches).toBe(enabled);
}

async function skillForm(options: Options, where: Where = "chat"): Promise<HTMLElement> {
  const el = await editor("skills", options, where);
  one(el, ".skill-row:nth-child(2) .skill-row-open").click();
  await expect.poll(() => all(el, "[part~='skill-share']").length).toBe(1);
  return el;
}

async function routineDelete(options: Options, where: Where = "chat"): Promise<HTMLElement> {
  const el = await editor("routines", options, where);
  one(el, "[part~='routine-delete']").click();
  await expect.poll(() => all(el, "[part~='routine-delete-agree']").length).toBe(1);
  return el;
}

async function replying(options: Options): Promise<AgUiChat> {
  const el = await delegated(options);
  one(el, ".subagent-steer").click();
  return el;
}

/** A chat with one of each of the buttons a run, a view or a file draws. */
function standing(options: Options): AgUiChat {
  const el = chat(options);
  for (const name of STANDING) {
    const button = document.createElement("button");
    button.className = name;
    button.textContent = "Open";
    one(el, ".messages").append(button);
  }
  return el;
}

const inChat = async (options: Options): Promise<readonly HTMLElement[]> => {
  const deleting = await drawer(options);
  one(deleting, ".drawer-row-delete").click();
  const saving = await surfaced(options);
  one(saving, "[part~='a2ui-save-button']").click();
  await expect.poll(() => all(saving, "[part~='a2ui-save-input']").length).toBe(1);
  return [
    ...(["approval", "question", "confirm", "consent"] as const).map((kind) =>
      asking(kind, options),
    ),
    standing(options),
    deleting,
    saving,
    await replying(options),
    await steps(options),
    await chips(options),
    await starting(options),
    await menu("skills", options),
    await thumbs(options),
    await checkpoints(options),
    await skillForm(options),
    await routineDelete(options),
    await routineForm(options, "chat"),
    await connectorTools(options, "chat"),
    await connectorRemove(options, "chat"),
    // Last, since it answers for the page's server itself.
    await unconnected(options),
  ];
};

/**
 * What a finger presses by its words: every button that has some, a day, a segment and a chip. Not
 * the launcher behind an open chat, nor a task's row with nothing to open.
 */
const pressed = (el: HTMLElement): HTMLElement[] =>
  all(el, `button:not(.launcher, .subagent-row:disabled), ${PICKED}`).filter(
    (each) => each.textContent.trim() !== "",
  );

const named = (each: HTMLElement): string =>
  `${each.getAttribute("part") ?? each.className} "${each.textContent.trim()}"`;

/** The ones under `least`, by name, so that a failure says which. */
const under = (least: number, controls: readonly HTMLElement[]): readonly string[] =>
  controls.filter((each) => height(each) < least).map((each) => `${named(each)} ${height(each)}`);

describe("under a finger", () => {
  beforeEach(async () => {
    await touch(true);
  });

  it.each(EVERY)("every text button, day and segment is 44px tall, theme '%s'", async (theme) => {
    const seen: HTMLElement[] = [];
    for (const el of await inChat({ theme })) {
      seen.push(...pressed(el));
    }
    expect(under(44, seen)).toEqual([]);
    const names = seen.map(named).join(" ");
    for (const name of [
      "approval-approve",
      "approval-mode",
      "confirm-always",
      "question-button",
      "drawer-new",
      "drawer-confirm-yes",
      "subagent-reply-send",
      "tool-group-head",
      "connector-connect-button",
      "routine-day",
      "routine-last",
      "connector-remove-agree",
      "a2ui-choice-picker-option",
      "a2ui-save-submit",
      ...STANDING,
    ]) {
      expect(names).toContain(name);
    }
    expect(seen.filter((each) => each.matches(".connector-seg-btn")).length).toBeGreaterThan(1);
  });

  it("so are those of the editors on a page of their own", async () => {
    const seen = [
      await skillForm({}, "standalone"),
      await routineDelete({}, "standalone"),
      await routineForm({}, "standalone"),
      await connectorTools({}, "standalone"),
      await connectorRemove({}, "standalone"),
    ].flatMap(pressed);
    expect(seen.length).toBeGreaterThan(20);
    expect(under(44, seen)).toEqual([]);
  });

  it("so are those of the inbox, the thread list, a widget and an answer", async () => {
    vi.stubGlobal("fetch", standaloneFetch);
    const list = await threads();
    const pills = await threads({ variant: "pills" });
    // Drawn one by one: the question about a row takes the row's place.
    for (const draw of [
      async () => all(await inbox(), ".action"),
      () => pressed(list),
      () => confirming(list),
      () => pressed(pills),
      () => confirming(pills),
      async () => pressed(await savedWidget()),
      async () => pressed(await answer()),
    ]) {
      const buttons = await draw();
      expect(buttons.length).toBeGreaterThan(0);
      expect(under(44, buttons)).toEqual([]);
    }
  });

  it("so are the one back to the newest message, a peeking chat's title and the page's quote", () => {
    const el = chat({});
    const held = ["jump-latest", "sheet-strip-title"].map((name) => {
      const button = document.createElement("button");
      button.className = name;
      button.style.display = "inline-flex";
      one(el, ".messages").append(button);
      return button;
    });
    const offer = attachQuoteOffer({
      within: document.body,
      exclude: el,
      label: "Quote",
      onQuote: () => {},
    });
    offer.element.hidden = false;
    expect(under(44, [...held, offer.element])).toEqual([]);
    offer.detach();
  });

  it.each(["", "ledger"])("one line of code holds its copy button under theme '%s'", (theme) => {
    const el = chat({ theme });
    const message = document.createElement("div");
    message.className = "message message--assistant";
    message.innerHTML = "<pre><code>ls</code></pre>";
    one(el, ".messages").append(message);
    attachCopyButtons(message, DEFAULT_UI_STRINGS);
    const block = one(el, "pre");
    expect(height(one(el, ".code-copy"))).toBe(44);
    expect(block.scrollHeight).toBeLessThanOrEqual(block.clientHeight);
  });

  it("a code block shows its copy button, which a mouse finds by hovering", async () => {
    const el = chat({});
    const message = document.createElement("div");
    message.className = "message message--assistant";
    message.innerHTML = "<pre><code>ls</code></pre>";
    one(el, ".messages").append(message);
    attachCopyButtons(message, DEFAULT_UI_STRINGS);
    const shown = (): string => getComputedStyle(one(el, ".code-copy")).opacity;
    await expect.poll(shown).toBe("1");
    const fill = (): string => getComputedStyle(one(el, ".code-copy")).backgroundColor;
    expect(fill()).toBe(getComputedStyle(one(el, "pre")).backgroundColor);
    await touch(false);
    await expect.poll(shown).toBe("0");
  });

  it("a label is as tall as for a mouse", async () => {
    const draw = async (): Promise<readonly number[]> =>
      [
        await skillForm({}),
        await connectorTools({}, "chat"),
        await routineForm({}, "chat"),
      ].flatMap((el) => all(el, LABELS).map(height));
    const finger = await draw();
    await touch(false);
    expect(await draw()).toEqual(finger);
    expect(finger.length).toBeGreaterThan(2);
  });

  it.each(EVERY)("cuts nothing off at 375px, theme '%s'", async (theme) => {
    const options = { theme, width: 375 };
    for (const [el, box, count] of [
      [await replying(options), ".subagent-controls", 4],
      [await connectorTools(options, "chat"), ".panel-view-footer", 5],
    ] as const) {
      const within = one(el, box);
      const { left, right, top, bottom } = within.getBoundingClientRect();
      const buttons = all(el, `${box} button`);
      expect(buttons).toHaveLength(count);
      expect(within.scrollWidth).toBeLessThanOrEqual(within.clientWidth);
      for (const each of buttons) {
        const edges = each.getBoundingClientRect();
        expect(edges.left, named(each)).toBeGreaterThanOrEqual(left);
        expect(edges.right, named(each)).toBeLessThanOrEqual(right);
        expect(edges.top, named(each)).toBeGreaterThanOrEqual(top);
        expect(edges.bottom, named(each)).toBeLessThanOrEqual(bottom);
        expect(each.scrollWidth, named(each)).toBeLessThanOrEqual(each.clientWidth);
      }
    }
  });
});

describe("with a mouse", () => {
  it.each(EVERY)("no control has another size than before, theme '%s'", async (theme) => {
    const sizes = async (el: HTMLElement, selector: string) => height(one(el, selector));
    const tools = await connectorTools({ theme }, "chat");
    const task = await replying({ theme });
    expect([
      await sizes(asking("approval", { theme }), ".approval-btn--approve"),
      await sizes(await drawer({ theme }), ".drawer-new"),
      await sizes(await skillForm({ theme }), "[part~='skill-save']"),
      await sizes(await surfaced({ theme }), "[part~='a2ui-choice-picker-option']"),
      await sizes(await routineForm({ theme }, "chat"), ".routine-day"),
      await sizes(task, ".subagent-steer"),
      await sizes(tools, ".connector-seg"),
      await sizes(tools, ".connector-seg-btn"),
    ]).toEqual([36, 30, 30, 30, 24, 24, 24, 22]);
    const words = [
      ...all(standing({ theme }), STANDING.map((name) => `.${name}`).join(", ")),
      one(await routineDelete({ theme }), "button.routine-last"),
    ];
    expect(words).toHaveLength(STANDING.length + 1);
    expect(Math.max(...words.map(height))).toBeLessThan(32);
  });
});

describe.each([true, false])("a host's own sizes, under a finger: %s", (finger) => {
  beforeEach(async () => {
    await touch(finger);
  });

  const SET: Options & { readonly tokens: Tokens } = { tokens: OWN };

  it("are kept in the chat and its editors", async () => {
    const tools = await connectorTools(SET, "chat");
    const surface = await surfaced(SET);
    for (const [el, control, size] of [
      [asking("approval", SET), ".approval-btn--approve", 38],
      [asking("question", SET), ".question-btn", 38],
      [await drawer(SET), ".drawer-new", 32],
      [await skillForm(SET), "[part~='skill-save']", 32],
      [await skillForm(SET, "standalone"), "[part~='skill-save']", 32],
      [surface, "[part~='a2ui-button-control']", 32],
      [surface, "[part~='a2ui-choice-picker-option']", 32],
      [surface, "[part~='a2ui-save-button']", 32],
      [await replying(SET), ".subagent-steer", 26],
      [await routineForm(SET, "chat"), ".routine-day", 26],
      [await routineForm(SET, "standalone"), ".routine-day", 26],
      [tools, ".connector-seg", 26],
      [tools, ".connector-seg-btn", 24],
    ] as const) {
      expect(height(one(el, control)), control).toBe(size);
    }
  });

  it("are kept in the inbox, the thread list, a widget and an answer", async () => {
    vi.stubGlobal("fetch", standaloneFetch);
    expect(height(one(await inbox(SET), ".approve"))).toBe(38);
    expect(confirming(await threads(SET)).map(height)).toEqual([32, 32]);
    expect(confirming(await threads({ ...SET, variant: "pills" })).map(height)).toEqual([26, 26]);
    const card = await savedWidget(SET);
    expect(height(one(card, "[part~='refresh']"))).toBe(32);
    expect(height(one(card, "[part~='a2ui-button-control']"))).toBe(32);
    expect(height(one(await answer(SET), ".regenerate"))).toBe(32);
  });
});
