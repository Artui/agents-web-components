import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { defineChat } from "../../src/core/define_chat.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { asking, chat, drawer, type Tokens } from "../helpers/chat_controls.js";
import {
  all,
  colour,
  DEFAULT_THEMES,
  expectOneRow,
  height,
  lineContrast,
  looks,
  OTHER_THEMES,
  one,
  ownCorner,
  THEMES,
} from "../helpers/control_looks.js";
import { bytes } from "../helpers/ink_contrast.js";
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

/**
 * The buttons of the elements that stand on a page without a chat, and the last ones of a chat to
 * take the shared sizes, measured in a real engine: one height and one centre line in a row, one
 * look for one action, and the same button whatever is around the element.
 */

const A2UI_BUTTONS = '[part~="a2ui-button-control"]';
const A2UI_CHIPS = '[part~="a2ui-choice-picker-option"]';
const FOOTER = ".footer > .frame-button";
const QUESTIONS = ["export", "share", "delete"] as const;
const SCHEMES = ["light", "dark"] as const;

const ask = (card: HTMLElement, name: (typeof QUESTIONS)[number]): HTMLElement[] => {
  one(card, `.frame-button.${name}`).click();
  return all(card, `[part~="${name}-question"] .frame-button`);
};

const close = (card: HTMLElement, name: (typeof QUESTIONS)[number]): void =>
  one(card, `[part~="${name}-cancel"]`).click();

/** The question a widget puts before its Pay writes. */
async function consent(card: HTMLElement): Promise<HTMLElement[]> {
  one(card, A2UI_BUTTONS).click();
  const answers = '[part~="consent"] .frame-button';
  await expect.poll(() => all(card, answers).length).toBe(2);
  return all(card, answers);
}

/** The form a chat opens to save a surface. */
async function saving(el: HTMLElement): Promise<HTMLElement[]> {
  await expect.poll(() => all(el, '[part~="a2ui-save-button"]').length).toBe(1);
  one(el, '[part~="a2ui-save-button"]').click();
  await expect.poll(() => all(el, '[part~="a2ui-save-buttons"] button').length).toBe(2);
  return all(el, '[part~="a2ui-save-buttons"] button');
}

/** Paint the page as the scheme does, so that a line is measured on what a person sees behind it. */
function paint(scheme: (typeof SCHEMES)[number]): void {
  document.documentElement.style.colorScheme = scheme;
  document.body.style.background = scheme === "light" ? "#ffffff" : "#161618";
}

function addRule(css: string): void {
  const style = document.createElement("style");
  style.textContent = css;
  document.body.append(style);
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", standaloneFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  document.body.removeAttribute("style");
  document.documentElement.style.colorScheme = "";
});

describe.each(THEMES)("the rows of controls under theme '%s'", (theme) => {
  it("give the inbox's answers 36px, as a card in the chat has them", async () => {
    expectOneRow(all(await inbox({ theme }), ".action"), 36, 2);
  });

  it("give a conversation's icons and its confirm 30px, and 24px in a pill", async () => {
    for (const [variant, size] of [
      ["list", 30],
      ["pills", 24],
    ] as const) {
      const list = await threads({ theme, variant });
      one(list, ".row-main").focus();
      const icons = all(list, ".row:first-child :is(.rename, .delete)");
      expectOneRow(icons, size, 2);
      expect(icons.map((each) => each.offsetWidth)).toEqual([size, size]);
      expectOneRow(confirming(list), size, 2);
    }
  });

  it("give a saved widget's buttons 30px, and 36px where one answers a question", async () => {
    const card = await savedWidget({ theme });
    expectOneRow(all(card, ".header .frame-button"), 30, 1);
    expectOneRow(all(card, FOOTER), 30, 6);
    for (const [name, count] of [
      ["export", 3],
      ["share", 2],
      ["delete", 2],
    ] as const) {
      expectOneRow(ask(card, name), 36, count);
      expect(all(card, ".export-item").map(height)).toEqual(name === "export" ? [30] : []);
      close(card, name);
    }
    expectOneRow(await consent(card), 36, 2);
  });

  it("give an answer's buttons 30px", async () => {
    const element = await answer({ theme });
    expectOneRow(all(element, ".trigger"), 30, 1);
    expectOneRow(all(element, ".regenerate"), 30, 1);
  });

  it("give the buttons and the choices of a surface 30px, in a chat and in a widget", async () => {
    const el = await surfaced({ theme, width: 520 });
    for (const place of [el, await savedWidget({ theme })]) {
      expectOneRow(all(place, A2UI_BUTTONS), 30, 2);
      expectOneRow(all(place, A2UI_CHIPS), 30, 3);
    }
    expectOneRow(await saving(el), 30, 2);
  });

  it("give Resume and Fork 30px", async () => {
    const el = await checkpoints({ theme, width: 520 });
    expectOneRow(all(el, ".checkpoint-row:first-child .checkpoint-action"), 30, 2);
  });

  it("give a file's Retry and Remove a square of 20px inside its chip", async () => {
    const el = await chips({ theme, width: 520 });
    const marks = all(el, ".attachment-chip--error button");
    expectOneRow(marks, 20, 2);
    expect(marks.map((each) => each.offsetWidth)).toEqual([20, 20]);
    expect(all(el, ".attachment-chip").map(height)).toEqual([30, 30]);
  });
});

describe.each(SCHEMES)("a pressed Pin, in %s", (scheme) => {
  it("is filled, where the focus is a ring around the button, and both can be seen at once", async () => {
    paint(scheme);
    const card = await savedWidget();
    const pin = one(card, ".frame-button.pin");
    const refresh = one(card, ".frame-button.refresh");
    const plain = looks(refresh);
    const pressed = looks(pin);
    const accent = colour(card, "--_accent");
    expect([pin.getAttribute("aria-pressed"), pressed.fill]).toEqual(["true", accent]);
    expect(pressed.line).toBe(`1px solid ${accent}`);
    expect(getComputedStyle(pin).outlineStyle).toBe("none");
    // The edge of a filled button is its fill.
    expect(lineContrast(pin)).toBeGreaterThanOrEqual(3);

    const ring = (each: HTMLElement) => {
      const { outlineStyle, outlineWidth, outlineOffset, outlineColor } = getComputedStyle(each);
      return [outlineStyle, outlineWidth, outlineOffset, outlineColor];
    };
    const drawn = ["solid", "2px", "2px", colour(card, "--_ring")];
    // The ring is for a person who uses the keyboard.
    await userEvent.keyboard("{Shift}");
    pin.focus();
    expect(ring(pin)).toEqual(drawn);
    expect(looks(pin)).toEqual(pressed);
    refresh.focus();
    expect(ring(refresh)).toEqual(drawn);
    expect(looks(refresh)).toEqual(plain);
    expect(plain.fill).toBe(colour(card, "--_bg"));
  });
});

const HOSTS: readonly [string, Tokens][] = [
  ["its own colours", {}],
  ["a light accent and red", { "--ag-ui-accent": "#facc15", "--ag-ui-danger": "#fca5a5" }],
  [
    "a dark accent and red, and the ink on each",
    {
      "--ag-ui-accent": "#1e3a8a",
      "--ag-ui-on-accent": "#fef3c7",
      "--ag-ui-danger": "#7f1d1d",
      "--ag-ui-on-danger": "#ffe4e6",
      "--ag-ui-radius": "3px",
    },
  ],
];

describe.each(
  SCHEMES.flatMap((scheme) => HOSTS.map(([name, tokens]) => ({ scheme, name, tokens }))),
)("one look for one action, in $scheme with $name", ({ scheme, tokens }) => {
  const theme = scheme === "dark" ? "dark" : "";

  it("draws the inbox's Approve and Deny as the chat's", async () => {
    paint(scheme);
    const approval = asking("approval", { theme, tokens });
    const element = await inbox({ tokens });
    expect(looks(one(element, ".approve"))).toEqual(looks(one(approval, ".approval-btn--approve")));
    expect(looks(one(element, ".deny"))).toEqual(looks(one(approval, ".approval-btn--deny")));
  });

  it("draws the Delete that confirms, and its Cancel, as the chat's drawer does", async () => {
    paint(scheme);
    const el = await drawer({ theme, tokens });
    one(el, ".drawer-row-delete").click();
    // A borderless button has no line to compare; its fill is the whole of its look.
    const look = (button: HTMLElement) => {
      const { fill, ink, radius, text } = looks(button);
      return { fill, ink, radius, text };
    };
    const drawn = look(one(el, ".drawer-confirm-yes"));
    const kept = look(one(el, ".drawer-confirm-no"));
    const [yes, no] = confirming(await threads({ tokens })) as [HTMLElement, HTMLElement];
    expect([look(yes), look(no)]).toEqual([drawn, kept]);
    expect(drawn.fill).toBe(colour(el, "--_danger"));
    const [cancel, agree] = ask(await savedWidget({ tokens }), "delete") as [
      HTMLElement,
      HTMLElement,
    ];
    // It stands in a box that asks, so it is as large as the other answers there.
    expect([look(agree), look(cancel)]).toEqual([
      { ...drawn, text: "600 14px" },
      { ...kept, text: "500 14px" },
    ]);
  });
});

describe("an icon in place of a character", () => {
  it.each([
    [".attachment-chip-remove", 15, DEFAULT_UI_STRINGS.removeAttachment],
    [".attachment-chip-retry", 15, DEFAULT_UI_STRINGS.retryUpload],
    [".reference-remove", 14, null],
  ])("draws %s and keeps its name", async (selector, size, name) => {
    const button = one(await chips(), selector);
    const mark = button.querySelector("svg.glyph") as SVGElement;
    const { width, height: tall } = mark.getBoundingClientRect();
    expect(button.textContent).toBe("");
    expect([width, tall].map(Math.round)).toEqual([size, size]);
    expect(getComputedStyle(mark).stroke).toBe(getComputedStyle(button).color);
    expect(mark.getAttribute("aria-hidden")).toBe("true");
    const label = button.getAttribute("aria-label");
    if (name === null) {
      expect(label).toContain("Open invoices");
    } else {
      expect(label).toBe(name);
    }
  });

  it("draws a conversation's Rename and Delete, named after the conversation", async () => {
    const list = await threads();
    one(list, ".row-main").focus();
    for (const [name, label] of [
      ["rename", "Rename Standup notes"],
      ["delete", "Delete Standup notes"],
    ]) {
      const button = one(list, `.row:first-child .${name}`);
      expect([button.textContent, button.getAttribute("aria-label")]).toEqual(["", label]);
      const mark = button.querySelector("svg.glyph") as SVGElement;
      expect(mark.getBoundingClientRect().width).toBe(16);
      expect(getComputedStyle(mark).stroke).toBe(getComputedStyle(button).color);
    }
  });
});

/** Each element, with a way to every control it draws, the ones in its questions among them. */
const ELEMENTS: readonly [string, (parent: HTMLElement) => Promise<HTMLElement[]>][] = [
  ["the inbox", async (parent) => all(await inbox({ parent }), ".action")],
  [
    "the thread list",
    async (parent) => {
      const list = await threads({ parent });
      return [...confirming(list), ...all(list, ".rename, .delete")];
    },
  ],
  ["the pills", async (parent) => confirming(await threads({ parent, variant: "pills" }))],
  [
    "a saved widget",
    async (parent) => {
      const card = await savedWidget({ parent });
      ask(card, "delete");
      return all(card, `.frame-button, .shared-mark, ${A2UI_BUTTONS}, ${A2UI_CHIPS}`);
    },
  ],
  ["an answer", async (parent) => all(await answer({ parent }), ".trigger, .regenerate")],
];

describe.each(ELEMENTS)("%s", (_name, draw) => {
  it("draws the same buttons alone, beside a chat and under a page's odd type", async () => {
    const drawn = async (parent: HTMLElement) => {
      const controls = await draw(parent);
      expect(controls.length).toBeGreaterThan(1);
      return controls.map(looks);
    };
    const place = (css = "") => {
      const parent = document.createElement("main");
      parent.style.cssText = css;
      document.body.append(parent);
      return parent;
    };
    const alone = await drawn(place());
    expect(await drawn(place("font: italic 23px/3 fantasy; letter-spacing: 1px"))).toEqual(alone);
    chat({});
    expect(await drawn(place())).toEqual(alone);
  });
});

it("draws a surface's controls in a chat as in a widget", async () => {
  const pick = (el: HTMLElement) => all(el, `${A2UI_BUTTONS}, ${A2UI_CHIPS}:not([data-selected])`);
  const [pay, later, ...choices] = pick(await savedWidget()).map(looks);
  const [send, wait, ...others] = pick(await surfaced()).map(looks);
  expect([send, wait]).toEqual([pay, later]);
  expect(others).toEqual(choices.slice(1));
});

describe("a button's states", () => {
  it("draw an answer's icons in outline, as a chat does", async () => {
    document.documentElement.style.colorScheme = "dark";
    const marks = all(await answer(), ".message-action svg").map((each) => {
      const { fill, stroke, strokeWidth, strokeLinecap, strokeLinejoin } = getComputedStyle(each);
      const ink = getComputedStyle(each.parentElement as HTMLElement).color;
      return [fill, stroke === ink, strokeWidth, strokeLinecap, strokeLinejoin];
    });
    const el = await surfaced();
    const { strokeWidth, strokeLinecap, strokeLinejoin } = getComputedStyle(one(el, ".send svg"));
    expect(marks).toEqual(
      Array(3).fill(["none", true, strokeWidth, strokeLinecap, strokeLinejoin]),
    );
  });

  it("draw nothing of the inbox that is hidden", async () => {
    const root = (await inbox()).shadowRoot as ShadowRoot;
    const hidden = [...root.querySelectorAll("[hidden]")];
    expect(hidden.map((each) => each.className)).toEqual([
      "badge",
      "heading",
      "loading",
      "failed",
      "stale",
      "action retry",
      "empty",
    ]);
    expect([...new Set(hidden.map((each) => getComputedStyle(each).display))]).toEqual(["none"]);
  });

  const wash = (each: HTMLElement) => getComputedStyle(each).boxShadow.endsWith("inset");

  it("wash it under the pointer, over its own fill", async () => {
    const card = await savedWidget();
    const [cancel, agree] = ask(card, "delete");
    const list = await threads();
    const el = await surfaced();
    const controls = [
      ...all(await inbox(), ".action"),
      ...confirming(list),
      ...all(card, ".pin, .refresh"),
      cancel,
      agree,
      ...all(await answer(), ".trigger, .regenerate"),
      ...all(el, A2UI_BUTTONS),
      ...(await saving(el)),
    ] as HTMLElement[];
    expect(controls).toHaveLength(14);
    expect(new Set(controls.map((each) => looks(each).radius))).toEqual(new Set(["8px"]));
    for (const each of controls) {
      const { fill } = looks(each);
      expect(wash(each), each.outerHTML.slice(0, 80)).toBe(false);
      await userEvent.hover(each);
      expect(wash(each), each.outerHTML.slice(0, 80)).toBe(true);
      expect([looks(each).fill, getComputedStyle(each).filter]).toEqual([fill, "none"]);
      await userEvent.unhover(each);
    }
  });

  it("keep a gradient accent's fill under the pointer", async () => {
    const tokens = {
      "--ag-ui-accent": "linear-gradient(rgb(30, 58, 138), rgb(126, 34, 206))",
      "--ag-ui-on-accent": "#ffffff",
    };
    const card = await savedWidget({ tokens });
    const el = await surfaced({ tokens });
    const controls = [
      one(await inbox({ tokens }), ".approve"),
      one(card, ".frame-button.pin"),
      one(card, A2UI_BUTTONS),
      one(el, A2UI_BUTTONS),
      (await saving(el))[0] as HTMLElement,
      one(await checkpoints({ tokens }), ".checkpoint-resume"),
    ];
    for (const each of controls) {
      await userEvent.hover(each);
      const { backgroundImage } = getComputedStyle(each);
      expect([backgroundImage.includes("rgb(30, 58, 138)"), wash(each)], each.outerHTML).toEqual([
        true,
        true,
      ]);
      await userEvent.unhover(each);
    }
  });

  it("fade the inbox's answers, and nothing more, while one is on its way", async () => {
    const element = await inbox();
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    one(element, ".approve").click();
    await expect.poll(() => (one(element, ".approve") as HTMLButtonElement).disabled).toBe(true);
    for (const each of all(element, ".action")) {
      await userEvent.hover(each, { force: true });
      expect([getComputedStyle(each).opacity, wash(each), height(each)]).toEqual([
        "0.5",
        false,
        36,
      ]);
    }
  });

  it("wash the button of an open question, which is not the main action", async () => {
    const card = await savedWidget();
    const button = one(card, ".frame-button.export");
    const { ink, line } = looks(button);
    ask(card, "export");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(looks(button).fill).toBe(colour(card, "--_hover"));
    expect([looks(button).ink, looks(button).line]).toEqual([ink, line]);
    expect(looks(one(card, ".frame-button.delete")).ink).toBe(colour(card, "--_danger"));
  });

  it("wash neither a surface's button nor its save while one is on its way", async () => {
    const card = await savedWidget();
    const el = await surfaced();
    const [submit] = (await saving(el)) as [HTMLElement];
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const pay = one(card, A2UI_BUTTONS) as HTMLButtonElement;
    pay.click();
    await expect.poll(() => pay.disabled).toBe(true);
    submit.click();
    await expect.poll(() => submit.getAttribute("aria-disabled")).toBe("true");
    for (const each of [pay, submit]) {
      await userEvent.hover(each, { force: true });
      expect(wash(each), each.outerHTML.slice(0, 80)).toBe(false);
    }
  });

  it("fill the button that agrees to a Share with the accent", async () => {
    const card = await savedWidget();
    const [, agree] = ask(card, "share") as [HTMLElement, HTMLElement];
    const { fill, text } = looks(agree);
    expect([fill, text]).toEqual([colour(card, "--_accent"), "600 14px"]);
  });

  it("ring the export's choice around it, as a button is ringed", async () => {
    const card = await savedWidget();
    ask(card, "export");
    await userEvent.keyboard("{Shift}");
    const choice = one(card, ".export-item");
    choice.focus();
    const { outlineStyle, outlineWidth, outlineOffset, outlineColor } = getComputedStyle(choice);
    expect([outlineStyle, outlineWidth, outlineOffset, outlineColor]).toEqual([
      "solid",
      "2px",
      "2px",
      colour(card, "--_ring"),
    ]);
  });

  it("fill an unread dot with a page's colour, and draw no ring on it", async () => {
    addRule("ag-ui-threads::part(row-unread) { background: rgb(0, 160, 0) }");
    const list = await threads();
    list.rowDetail = true;
    await expect.poll(() => all(list, '[part~="row-unread"]').length).toBe(1);
    const { backgroundColor, boxShadow } = getComputedStyle(one(list, '[part~="row-unread"]'));
    expect([backgroundColor, boxShadow]).toEqual(["rgb(0, 160, 0)", "none"]);
  });

  it("leave the mark of a shared widget a label, 20px and without a line", async () => {
    const card = await savedWidget({ scope: "shared" });
    const { fill, line } = looks(one(card, ".shared-mark"));
    expect(height(one(card, ".shared-mark"))).toBe(20);
    expect([fill, line.split(" ")[0]]).toEqual([colour(card, "--_hover"), "0px"]);
  });
});

/** The focus ring of each button lies outside its fill, and no box around it cuts the ring off. */
async function expectRingOutside(buttons: readonly HTMLElement[]): Promise<void> {
  await userEvent.keyboard("{Shift}");
  expect(buttons).toHaveLength(2);
  for (const each of buttons) {
    each.focus();
    const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(each);
    expect([outlineStyle, outlineWidth, outlineOffset]).toEqual(["solid", "2px", "1px"]);
    const reach = Number.parseFloat(outlineOffset) + Number.parseFloat(outlineWidth);
    const box = each.getBoundingClientRect();
    for (let node = each.parentElement; node !== null; node = node.parentElement) {
      if (getComputedStyle(node).overflow !== "visible") {
        const edge = node.getBoundingClientRect();
        expect(box.left - reach).toBeGreaterThanOrEqual(edge.left);
        expect(box.top - reach).toBeGreaterThanOrEqual(edge.top);
        expect(box.right + reach).toBeLessThanOrEqual(edge.left + node.clientWidth);
        expect(box.bottom + reach).toBeLessThanOrEqual(edge.top + node.clientHeight);
      }
    }
  }
}

describe("the focus ring of a filled button and the one beside it", () => {
  it("lies outside both of the inbox's answers", async () => {
    await expectRingOutside(all(await inbox(), ".action"));
  });

  it.each(["list", "pills"] as const)(
    "lies outside both of a conversation's confirm, in %s",
    async (variant) => {
      await expectRingOutside(confirming(await threads({ variant })));
    },
  );
});

describe("a host's own tokens", () => {
  it("size every control", async () => {
    const tokens = {
      "--ag-ui-control-size-sm": "26px",
      "--ag-ui-control-size-md": "33px",
      "--ag-ui-control-size-lg": "41px",
    };
    const heights = (controls: HTMLElement[]) => [...new Set(controls.map(height))];
    expect(heights(all(await inbox({ tokens }), ".action"))).toEqual([41]);
    const list = await threads({ tokens });
    one(list, ".row-main").focus();
    expect(heights(all(list, ".rename, .delete"))).toEqual([33]);
    expect(heights(confirming(list))).toEqual([33]);
    expect(heights(confirming(await threads({ tokens, variant: "pills" })))).toEqual([26]);
    const card = await savedWidget({ tokens });
    expect(heights(all(card, `${FOOTER}, ${A2UI_BUTTONS}, ${A2UI_CHIPS}`))).toEqual([33]);
    expect(heights(ask(card, "delete"))).toEqual([41]);
    expect(heights(all(await answer({ tokens }), ".trigger, .regenerate"))).toEqual([33]);
    expect(heights(all(await checkpoints({ tokens }), ".checkpoint-action"))).toEqual([33]);
  });

  it("grow every control alike with larger text", async () => {
    const tokens = { "--ag-ui-text-sm": "20px" };
    const list = await threads({ tokens });
    const card = await savedWidget({ tokens });
    const controls = [
      ...confirming(list),
      ...all(card, `${FOOTER}, ${A2UI_BUTTONS}`),
      ...all(await answer({ tokens }), ".trigger, .regenerate"),
      ...all(await surfaced({ tokens }), A2UI_BUTTONS),
    ];
    // Lines of 1.4, a padding of 4px and a line of 1px on both sides.
    expect(new Set(controls.map(height))).toEqual(new Set([38]));
  });

  it.each(["--ag-ui-line", "--ag-ui-border"])("colour the lines by %s", async (name) => {
    const tokens = { [name]: "rgb(1, 2, 3)" };
    const card = await savedWidget({ tokens });
    const plain = [
      one(await inbox({ tokens }), ".deny"),
      one(card, ".frame-button.refresh"),
      ask(card, "delete")[0],
      confirming(await threads({ tokens }))[1],
      one(await answer({ tokens }), ".trigger"),
      one(await checkpoints({ tokens }), ".checkpoint-fork"),
    ] as HTMLElement[];
    expect(plain.map((each) => looks(each).line)).toEqual(
      plain.map(() => "1px solid rgb(1, 2, 3)"),
    );
  });

  it("colour the main actions, the danger and the corners", async () => {
    const tokens = {
      "--ag-ui-accent": "rgb(10, 20, 200)",
      "--ag-ui-danger": "rgb(200, 20, 10)",
      "--ag-ui-radius": "9px",
    };
    const card = await savedWidget({ tokens });
    const [cancel, agree] = ask(card, "delete") as [HTMLElement, HTMLElement];
    const [yes, no] = confirming(await threads({ tokens })) as [HTMLElement, HTMLElement];
    const approve = one(await inbox({ tokens }), ".approve");
    const main = [
      approve,
      one(card, ".pin"),
      one(await checkpoints({ tokens }), ".checkpoint-resume"),
    ];
    expect(main.map((each) => looks(each).fill)).toEqual(main.map(() => "rgb(10, 20, 200)"));
    expect([agree, yes].map((each) => looks(each).fill)).toEqual([
      "rgb(200, 20, 10)",
      "rgb(200, 20, 10)",
    ]);
    // Written in the shade that reads, which is the colour itself here.
    const ink = bytes(looks(one(card, ".frame-button.delete")).ink);
    expect(ink).toEqual(bytes("rgb(200, 20, 10)"));
    const cornered = [...main, agree, cancel, yes, no, one(await answer({ tokens }), ".trigger")];
    expect(cornered.map((each) => looks(each).radius)).toEqual(cornered.map(() => "6px"));
  });
});

it("keeps a page's rule for a part over the shared ones", async () => {
  const css = "min-height: 0; padding: 1px; border: 3px dotted rgb(1, 2, 3); font-weight: 900";
  const look = { line: "3px dotted rgb(1, 2, 3)", bold: "900" };
  addRule(`
    ag-ui-inbox::part(approve-button), ag-ui-inbox::part(deny-button),
    ag-ui-threads::part(rename), ag-ui-threads::part(delete),
    ag-ui-widgets::part(pin), ag-ui-widgets::part(refresh), ag-ui-widgets::part(delete-agree), ag-ui-widgets::part(delete-cancel),
    ag-ui-widgets::part(consent-agree),
    ag-ui-answer::part(trigger), ag-ui-answer::part(regenerate),
    ag-ui-chat::part(a2ui-button-control), ag-ui-chat::part(a2ui-choice-picker-option),
    ag-ui-chat::part(checkpoint-resume), ag-ui-chat::part(checkpoint-fork),
    ag-ui-chat::part(attachment-chip-remove) { ${css} }`);
  const list = await threads();
  one(list, ".row-main").focus();
  const card = await savedWidget();
  const styled = [
    ...all(await inbox(), ".action"),
    ...all(list, ".row:first-child :is(.rename, .delete)"),
    ...all(card, ".pin, .refresh"),
    ask(card, "delete")[1] as HTMLElement,
    ...all(await answer(), ".trigger, .regenerate"),
    ...all(await surfaced(), `${A2UI_BUTTONS}, ${A2UI_CHIPS}`),
    ...all(await checkpoints(), ".checkpoint-action"),
    ...all(await chips(), ".attachment-chip-remove"),
  ];
  expect(styled).toHaveLength(19);
  for (const each of styled) {
    const { line, text } = looks(each);
    expect({ line, bold: text.split(" ")[0] }, each.outerHTML.slice(0, 80)).toEqual(look);
  }
  const shrunk = all(card, ".pin, .refresh, .delete-agree");
  expect(Math.max(...shrunk.map(height))).toBeLessThan(30);
});

describe("a long German label at 280px", () => {
  const LONG = "Diese Unterhaltung endgültig und unwiderruflich löschen";
  const WORD = "Unterhaltungslöschungsvorgangsabbruchbestätigung";
  const width = 280;

  function expectInside(el: HTMLElement, controls: readonly HTMLElement[], count: number): void {
    const { left, right } = el.getBoundingClientRect();
    expect(controls).toHaveLength(count);
    for (const each of controls) {
      const box = each.getBoundingClientRect();
      const name = each.textContent ?? "";
      expect(box.left, name).toBeGreaterThanOrEqual(left - 0.5);
      expect(box.right, name).toBeLessThanOrEqual(right + 0.5);
      expect(each.scrollWidth, name).toBeLessThanOrEqual(each.clientWidth);
      expect(each.scrollHeight, name).toBeLessThanOrEqual(each.clientHeight);
    }
  }

  it("stays inside the inbox", async () => {
    const element = await inbox({ width, strings: { approve: LONG, deny: WORD } as never });
    expectInside(element, all(element, ".action"), 2);
  });

  it("stays inside the thread list and its confirm", async () => {
    const strings = { deleteConfirm: `${LONG}?`, deleteYes: LONG, deleteNo: WORD } as never;
    const list = await threads({ width, strings });
    expectInside(list, confirming(list), 2);
  });

  it("stays inside a saved widget and each of its questions", async () => {
    const strings = {
      pin: WORD,
      pinned: WORD,
      refresh: LONG,
      print: WORD,
      export: LONG,
      exportCancel: WORD,
      share: LONG,
      shareAgree: LONG,
      shareCancel: WORD,
      delete: LONG,
      deleteAgree: LONG,
      deleteCancel: WORD,
      consentAgree: LONG,
      consentDecline: WORD,
    };
    const card = await savedWidget({ width, strings });
    expectInside(card, all(card, `.header .frame-button, ${FOOTER}`), 7);
    for (const name of QUESTIONS) {
      expectInside(card, ask(card, name), name === "export" ? 3 : 2);
      close(card, name);
    }
    expectInside(card, await consent(card), 2);
  });

  it("stays inside an answer", async () => {
    const strings = { open: LONG, regenerate: WORD } as never;
    const element = await answer({ width, strings });
    expectInside(element, all(element, ".trigger, .regenerate"), 2);
  });

  it("stays inside a surface, in a chat and in a widget", async () => {
    const parts = { width, labels: [LONG, WORD], choices: [LONG, WORD, "Beta"] };
    for (const place of [await surfaced(parts), await savedWidget(parts)]) {
      expectInside(place, all(place, A2UI_BUTTONS), 2);
      expectInside(place, all(place, A2UI_CHIPS), 3);
    }
  });

  it("stays inside the checkpoint menu", async () => {
    const labels = { resume: "Unterhaltung fortsetzen", fork: "Abzweigung erstellen" };
    const el = await checkpoints({ width }, { "data-strings": JSON.stringify(labels) });
    const menu = one(el, ".checkpoints-list");
    expectInside(menu, all(el, ".checkpoint-action"), 3);
  });
});

describe("under a finger", () => {
  beforeEach(async () => {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: true });
    expect(matchMedia("(pointer: coarse)").matches).toBe(true);
  });

  afterEach(async () => {
    await cdp().send("Emulation.setTouchEmulationEnabled", { enabled: false });
  });

  const least = (controls: HTMLElement[]) => Math.min(...controls.map(height));

  it("keeps every button of a widget 44px tall, the ones in its questions too", async () => {
    const card = await savedWidget();
    expect(least(all(card, ".frame-button"))).toBe(44);
    for (const name of QUESTIONS) {
      expect(least(ask(card, name)), name).toBe(44);
      if (name === "export") {
        expect(height(one(card, ".export-item"))).toBe(44);
      }
      close(card, name);
    }
    expect(least(await consent(card))).toBe(44);
  });

  it("gives a surface's buttons and choices 44px, and keeps it for the ones that save it", async () => {
    const el = await surfaced();
    for (const place of [el, await savedWidget()]) {
      expect(least(all(place, `${A2UI_BUTTONS}, ${A2UI_CHIPS}`))).toBe(44);
    }
    expect(height(one(el, '[part~="a2ui-save-button"]'))).toBe(44);
    expect(least(await saving(el))).toBe(44);
  });
});

describe.each(SCHEMES)("the line around a button, in %s", (scheme) => {
  const theme = scheme === "dark" ? "dark" : "";

  it("is as plain to see on a wash as the chat's Deny is on its card", async () => {
    paint(scheme);
    const deny = lineContrast(one(asking("approval", { theme }), ".approval-btn--deny"));
    const card = await savedWidget();
    const lined = [
      one(await inbox(), ".deny"),
      one(card, ".frame-button.refresh"),
      ...QUESTIONS.map((name) => ask(card, name)[0]),
      confirming(await threads())[1],
      confirming(await threads({ variant: "pills" }))[1],
      ...all(await answer(), ".trigger, .regenerate"),
      ...all(await checkpoints({ theme }), ".checkpoint-fork"),
    ] as HTMLElement[];
    expect(lined).toHaveLength(11);
    for (const each of lined) {
      expect(lineContrast(each), each.outerHTML.slice(0, 80)).toBeGreaterThanOrEqual(deny - 0.03);
    }
  });
});

describe("the looks of Resume and Fork, and of a surface's buttons", () => {
  it.each(DEFAULT_THEMES)(
    "are those of the chat's other buttons under theme '%s'",
    async (theme) => {
      const menu = await checkpoints({ theme });
      const el = await surfaced({ theme });
      const approval = asking("approval", { theme });
      const plain = ({ fill, ink, radius }: ReturnType<typeof looks>) => ({ fill, ink, radius });
      const agree = plain(looks(one(approval, ".approval-btn--approve")));
      const deny = plain(looks(one(approval, ".approval-btn--deny")));
      const [pay, later] = all(el, A2UI_BUTTONS) as [HTMLElement, HTMLElement];
      for (const [each, look] of [
        [one(menu, ".checkpoint-resume"), agree],
        [one(menu, ".checkpoint-fork"), deny],
        [pay, agree],
        [later, deny],
      ] as const) {
        expect(plain(looks(each))).toEqual(look);
        expect(looks(each).text).toBe("400 12.5px");
      }
    },
  );

  it.each(OTHER_THEMES)("stay as they were under theme '%s'", async (theme) => {
    const menu = await checkpoints({ theme });
    expect(looks(one(menu, ".checkpoint-resume")).text.split(" ")[0]).toBe("600");
    expect(looks(one(menu, ".checkpoint-fork")).line).toBe(
      `1px solid ${colour(menu, "--_border")}`,
    );
    const own = ownCorner(theme);
    expect(looks(one(menu, ".checkpoint-fork")).radius).toBe(own ?? "6px");
    const drawn = all(await surfaced({ theme }), A2UI_BUTTONS).map(looks);
    expect(drawn.map(({ radius, text }) => [radius, text.split(" ")[0]])).toEqual([
      [own ?? "8px", "600"],
      [own ?? "8px", "600"],
    ]);
  });
});
