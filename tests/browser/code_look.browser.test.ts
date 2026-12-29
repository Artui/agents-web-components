import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp } from "vitest/browser";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { requestQuestion } from "../../src/ui/interrupts/question_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { asking, chat, drawer, type Options, type Tokens } from "../helpers/chat_controls.js";
import { all, CLEAR, colour, looks, one } from "../helpers/control_looks.js";
import { expectNoLine, forceColours, PALETTES, system } from "../helpers/forced_colours.js";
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
import { bytes, inkContrast } from "../helpers/ink_contrast.js";
import { checkpoints, chips, surfaced } from "../helpers/standalone_controls.js";
import { delegated, starting, unconnected } from "../helpers/transcript_scenes.js";

/** The code theme's own look: its corners, its question cards, its labels and its reds. */

const LABELS = ".skill-row-scope, .connector-tag, .routine-destructive";
const RED = "rgb(255, 123, 114)";
const WHITE = [255, 255, 255, 255];

/** A corner a host's radius token sets, and the token. */
const DRIVEN: readonly (readonly [string, string])[] = [
  ["--ag-ui-composer-radius", ".composer"],
  ["--ag-ui-msg-radius", ".queued-chip"],
  ["--ag-ui-radius", ".drawer-filter"],
  ["--ag-ui-radius", ".drawer-new"],
  ["--ag-ui-radius", ".connect-row"],
  ["--ag-ui-radius", ".connect-row-button"],
  ["--ag-ui-radius", ".mcp-app-view-exit"],
  ["--ag-ui-radius", ".run-notice-undo"],
  ["--ag-ui-radius", ".model-file-download"],
  ["--ag-ui-control-radius", ".skill-editor-btn"],
  ["--ag-ui-control-radius", ".drawer-new"],
  ["--ag-ui-control-radius", ".connect-row-button"],
];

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

const code = (tokens: Tokens = {}, width = 375): Options => ({ theme: "code", tokens, width });

/** An element of the chat's own that only a run, a view or a file draws, by its class. */
function stand(el: HTMLElement, selector: string): HTMLElement {
  const drawn = document.createElement("button");
  drawn.className = selector.slice(1);
  one(el, ".messages").append(drawn);
  return drawn;
}

/** The drawer, with the first conversation's name being edited. */
async function renaming(options: Options): Promise<AgUiChat> {
  const el = await drawer(options);
  one(el, ".drawer-row-rename").click();
  await expect.poll(() => all(el, ".drawer-rename-input").length).toBe(1);
  return el;
}

/** The drawer, with the question a row's Delete asks. */
async function deleting(options: Options): Promise<AgUiChat> {
  const el = await drawer(options);
  one(el, ".drawer-row-delete").click();
  await expect.poll(() => all(el, ".drawer-confirm-yes").length).toBe(1);
  return el;
}

async function skillForm(options: Options): Promise<HTMLElement> {
  const el = await editor("skills", options, "chat");
  one(el, ".skill-row:nth-child(2) .skill-row-open").click();
  await expect.poll(() => all(el, "[part~='skill-share']").length).toBe(1);
  return el;
}

/** Every chat that shows a label. */
const labelled = async (options: Options): Promise<readonly HTMLElement[]> => [
  await editor("skills", options, "chat"),
  await skillForm(options),
  await connectorTools(options, "chat"),
  await routineForm(options, "chat"),
];

const corners = (each: HTMLElement): readonly string[] => {
  const style = getComputedStyle(each);
  return [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ];
};

const edges = (card: HTMLElement): Readonly<Record<string, string>> => {
  const { borderTop, borderRight, borderBottom, borderLeft } = getComputedStyle(card);
  return { borderTop, borderRight, borderBottom, borderLeft };
};

describe("the corners of theme 'code'", () => {
  it.each<readonly [string, () => Promise<HTMLElement> | HTMLElement, readonly string[]]>([
    ["an approval", () => asking("approval", code()), [".approval", ".approval-btn--approve"]],
    ["a confirmation", () => asking("confirm", code()), [".confirm", ".confirm-btn--always"]],
    ["a question", () => asking("question", code()), [".question", ".question-btn"]],
    ["the header and the composer", () => chat(code()), [".header-btn", ".composer", ".send"]],
    ["a row of chips", () => chips(code()), [".queued-chip", ".attachment-chip", ".reference"]],
    ["the chip's own list", () => chips(code()), [".reference-include", ".reference-remove"]],
    ["the starters", () => starting(code()), [".skill-chip"]],
    ["a task", () => delegated(code()), [".tool-call", ".subagent-steer", ".subagent-cancel"]],
    ["the drawer", () => drawer(code()), [".drawer-new", ".drawer-close", ".drawer-row-delete"]],
    ["a rename", () => renaming(code()), [".drawer-rename-input"]],
    ["an answer's icons", () => thumbs(code()), [".message-action"]],
    ["a connector left out", () => unconnected(code()), [".connect-row", ".connect-row-button"]],
    [
      "a generated card",
      () => surfaced(code()),
      [
        "[part~='a2ui-button-control']",
        "[part~='a2ui-choice-picker-option']",
        "[part~='a2ui-save-button']",
      ],
    ],
    [
      "a skill's form",
      () => skillForm(code()),
      ["[part~='skill-save']", ".skill-form textarea", "[part~='skill-name-input']"],
    ],
    [
      "a routine's form",
      () => routineForm(code(), "chat"),
      [".routine-day", ".routine-form select", ".routine-form input[type='text']"],
    ],
    ["a connector's tools", () => connectorTools(code(), "chat"), [".connector-seg"]],
  ])("are 3px in %s", async (_name, draw, selectors) => {
    const el = await draw();
    for (const selector of selectors) {
      for (const each of all(el, selector).length === 0 ? [one(el, selector)] : all(el, selector)) {
        expect(corners(each), selector).toEqual(["3px", "3px", "3px", "3px"]);
      }
    }
  });

  it.each([".mcp-app-view-exit", ".run-notice-undo", ".model-file-download", ".jump-latest"])(
    "are 3px on %s",
    (selector) => {
      expect(looks(stand(chat(code()), selector)).radius).toBe("3px");
    },
  );

  it("are 3px on a button of the More menu, which restates its own", () => {
    const el = chat(code());
    const held = document.createElement("div");
    held.className = "header-menu";
    held.innerHTML = '<button class="header-btn">Runs</button>';
    one(el, ".messages").append(held);
    expect(looks(held.firstElementChild as HTMLElement).radius).toBe("3px");
  });

  it("stay as they were on the panel, a bubble and a card in a step group", async () => {
    const el = await steps(code());
    expect(looks(one(el, ".chat")).radius).toBe("12px");
    expect(corners(one(el, ".message--user"))).toEqual(["14px", "14px", "4px", "14px"]);
    expect(looks(one(el, ".tool-group .tool-call")).radius).toBe("0px");
  });
});

describe.each(["ltr", "rtl"] as const)("a question card under theme 'code', %s", (dir) => {
  const [start, end] =
    dir === "ltr"
      ? (["borderLeft", "borderRight"] as const)
      : (["borderRight", "borderLeft"] as const);

  beforeEach(() => {
    document.documentElement.dir = dir;
  });

  it.each(["approval", "confirm", "question", "consent"] as const)(
    "has a grey line and a 3px accent edge where its text starts: %s",
    (kind) => {
      const el = asking(kind, code());
      const grey = `1px solid ${colour(el, "--_border")}`;
      expect(edges(one(el, ".approval, .confirm, .question"))).toEqual({
        borderTop: grey,
        [end]: grey,
        borderBottom: grey,
        [start]: `3px solid ${colour(el, "--_accent")}`,
      });
    },
  );

  it.each(["approval", "question"] as const)("has a grey edge once answered: %s", (kind) => {
    const el = asking(kind, code());
    const card = one(el, `.${kind}`);
    card.setAttribute("data-resolved", "");
    expect(edges(card)[start]).toBe(`3px solid ${colour(el, "--_border")}`);
  });

  it("gives way to a page's own border on the card's part", () => {
    const sheet = document.createElement("style");
    sheet.dataset["test"] = "";
    sheet.textContent = "ag-ui-chat::part(approval) { border: 5px solid rgb(1, 2, 3); }";
    document.head.append(sheet);
    const card = one(asking("approval", code()), ".approval");
    expect(new Set(Object.values(edges(card)))).toEqual(new Set(["5px solid rgb(1, 2, 3)"]));
  });
});

describe("a question card under theme 'code'", () => {
  it("wraps a long German label inside a chat 280px wide", () => {
    const el = chat(code({}, 280));
    const long = "Aufenthaltsgenehmigung und Krankenversicherung gemeinsam verlängern";
    const strings = { ...DEFAULT_UI_STRINGS, submit: "Antwort an die Sachbearbeitung übermitteln" };
    const request = { question: "Welche?", options: [long, "Keine"] };
    void requestQuestion(one(el, ".messages"), request, { strings });
    const card = one(el, ".question");
    const { left, right } = card.getBoundingClientRect();
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    const [first, second] = all(el, ".question-choice") as [HTMLElement, HTMLElement];
    expect(first.offsetHeight).toBeGreaterThan(second.offsetHeight);
    const answer = one(el, ".question-btn");
    expect(answer.offsetHeight).toBeGreaterThan(36);
    for (const each of [first, answer]) {
      const box = each.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(left + 3);
      expect(box.right).toBeLessThanOrEqual(right - 1);
    }
  });
});

describe("a label under theme 'code'", () => {
  it("is drawn in brackets, with no fill and no line", async () => {
    const seen = new Set<string>();
    for (const el of await labelled(code())) {
      for (const label of all(el, LABELS)) {
        seen.add(label.classList[0] as string);
        const drawn = ["::before", "::after"].map((at) => getComputedStyle(label, at).content);
        expect(drawn).toEqual(['"[" / ""', '"]" / ""']);
        const { fill, line, radius } = looks(label);
        expect([fill, line, radius]).toEqual([CLEAR, `1px solid ${CLEAR}`, "0px"]);
        expect(getComputedStyle(label).columnGap).toBe("0px");
        expect(inkContrast(label)).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(seen.size).toBe(3);
  });

  it("has no bracket in its text, nor in what a screen reader is given", async () => {
    const texts: string[] = [];
    for (const el of await labelled(code())) {
      texts.push(...all(el, LABELS).map((label) => label.textContent));
    }
    expect(texts).toEqual(expect.arrayContaining(["Company", "Destructive"]));
    expect(texts.join("")).not.toMatch(/[[\]]/);
    const names = await spoken();
    expect(names).toEqual(expect.arrayContaining(["Company", "Destructive"]));
    expect(names.filter((name) => /[[\]]/.test(name))).toEqual([]);
  });

  it.each(PALETTES)("does not look like a button in forced colours, %s", async (palette) => {
    await forceColours(palette);
    for (const el of await labelled(code())) {
      const labels = all(el, LABELS);
      expect(labels.length).toBeGreaterThan(0);
      labels.forEach(expectNoLine);
    }
    const form = await routineForm(code(), "chat");
    expect(looks(one(form, ".routine-day:has(:checked)")).fill).toBe(system("Highlight"));
  });
});

/** Every name in the accessibility tree of the page the test runs in. */
async function spoken(): Promise<readonly string[]> {
  interface Frames {
    readonly frame: { readonly id: string; readonly url: string };
    readonly childFrames?: readonly Frames[];
  }
  interface Named {
    readonly name?: { readonly value?: unknown };
  }
  const { frameTree } = (await cdp().send("Page.getFrameTree")) as { frameTree: Frames };
  const own = (at: Frames): readonly Frames[] => [at, ...(at.childFrames ?? []).flatMap(own)];
  const names: string[] = [];
  for (const { frame } of own(frameTree)) {
    const { nodes } = (await cdp().send("Accessibility.getFullAXTree", {
      frameId: frame.id,
    })) as { nodes: readonly Named[] };
    if (frame.url === location.href) {
      names.push(...nodes.map(({ name }) => String(name?.value ?? "")));
    }
  }
  return names;
}

describe("the reds of theme 'code'", () => {
  it("are one, with dark text where they fill", async () => {
    const el = await deleting(code());
    const agree = one(el, ".drawer-confirm-yes");
    expect(looks(agree)).toMatchObject({ fill: RED, ink: "rgb(13, 17, 23)" });
    expect(colour(el, "--_danger-text")).toBe(RED);
    const connector = await connectorRemove(code(), "chat");
    const remove = one(connector, "[part~='connector-remove-agree']");
    expect(looks(remove).fill).toBe(RED);
    expect(inkContrast(remove)).toBeGreaterThanOrEqual(4.5);
  });

  it("are beside the green of a call that is done", async () => {
    const el = await delegated(code());
    one(el, ".tool-call").setAttribute("data-status", "done");
    expect(looks(one(el, ".tool-call-status")).ink).toBe("rgb(126, 231, 135)");
  });

  it("keep white on a red the host sets, on Delete and on the badge", async () => {
    const own = code({ "--ag-ui-danger": "rgb(160, 20, 60)" });
    const el = await deleting(own);
    const agree = looks(one(el, ".drawer-confirm-yes"));
    expect(agree.fill).toBe("rgb(160, 20, 60)");
    expect(bytes(agree.ink)).toEqual(WHITE);
    expect(bytes(colour(el, "--_badge-fg"))).toEqual(WHITE);
    expect(colour(chat(code()), "--_badge-fg")).toBe("rgb(13, 17, 23)");
    const badge = chat(code({ "--ag-ui-badge-bg": "rgb(160, 20, 60)" }));
    expect(bytes(colour(badge, "--_badge-fg"))).toEqual(WHITE);
  });
});

describe("what theme 'code' draws can be read", () => {
  it("at 4.5:1 for the words of a control and 3:1 for its icon", async () => {
    const task = await delegated(code());
    one(task, ".subagent-answer").click();
    const scenes = [
      asking("approval", code()),
      asking("confirm", code()),
      asking("question", code()),
      task,
      await chips(code()),
      await starting(code()),
      await deleting(code()),
      await checkpoints(code()),
      await thumbs(code()),
      await menu("skills", code()),
      await surfaced(code()),
      await skillForm(code()),
      await routineForm(code(), "chat"),
      await connectorRemove(code(), "chat"),
      // Last, since it answers for the page's server itself.
      await unconnected(code()),
    ];
    const controls = "button, .routine-day, [part~='a2ui-choice-picker-option'], .queued-chip";
    let filled = 0;
    let icons = 0;
    for (const el of scenes) {
      for (const each of all(el, controls)) {
        const seen = each.checkVisibility({ opacityProperty: true });
        if (!seen || each.matches(":disabled, [aria-disabled='true']")) {
          continue;
        }
        const words = each.textContent.trim() !== "";
        filled += words && looks(each).fill === colour(el, "--_accent") ? 1 : 0;
        icons += words ? 0 : 1;
        const name = each.getAttribute("part") ?? each.className;
        expect(inkContrast(each), name).toBeGreaterThanOrEqual(words ? 4.5 : 3);
      }
    }
    expect(filled).toBeGreaterThan(5);
    expect(icons).toBeGreaterThan(10);
  });
});

describe("a host's own values under theme 'code'", () => {
  it.each(DRIVEN)("%s sets the corner of %s", async (token, selector) => {
    const options = code({ [token]: "9px" });
    const scenes: Readonly<Record<string, () => Promise<HTMLElement> | HTMLElement>> = {
      ".queued-chip": () => chips(options),
      ".drawer-filter": () => chat(options),
      ".drawer-new": () => drawer(options),
      ".connect-row": () => unconnected(options),
      ".connect-row-button": () => unconnected(options),
      ".skill-editor-btn": () => asking("approval", options),
    };
    const el = await (scenes[selector]?.() ?? chat(options));
    const each = all(el, selector)[0] ?? stand(el, selector);
    expect(looks(each).radius).toBe("9px");
  });

  it("take the control's corner before the theme's where the button has no other", () => {
    const el = chat(code({ "--ag-ui-control-radius": "9px" }));
    expect(looks(stand(el, ".mcp-app-view-exit")).radius).toBe("9px");
    const both = chat(code({ "--ag-ui-control-radius": "9px", "--ag-ui-radius": "5px" }));
    expect(looks(stand(both, ".mcp-app-view-exit")).radius).toBe("5px");
  });

  it("win over the look where a page styles a part", async () => {
    const own = "rgb(1, 2, 3)";
    const sheet = document.createElement("style");
    sheet.dataset["test"] = "";
    sheet.textContent = `
      ag-ui-chat::part(approval) { border: 2px solid ${own}; border-radius: 7px; }
      ag-ui-chat::part(skill-scope) { background: ${own}; border-color: ${own}; border-radius: 7px; }
      ag-ui-chat::part(send) { border-radius: 50%; }
    `;
    document.head.append(sheet);
    const el = asking("approval", code());
    const card = one(el, ".approval");
    expect(new Set(Object.values(edges(card)))).toEqual(new Set([`2px solid ${own}`]));
    expect(looks(card).radius).toBe("7px");
    expect(looks(one(el, ".send")).radius).toBe("50%");
    const label = looks(one(await skillForm(code()), ".panel-view-body .skill-row-scope"));
    expect(label).toMatchObject({ fill: own, line: `1px solid ${own}`, radius: "7px" });
  });
});
