import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG, ELEMENT_TAG, ROUTINES_TAG, SKILLS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineRoutines } from "../../src/routines/define_routines.js";
import { defineSkills } from "../../src/skills/define_skills.js";
import connectors from "../fixtures/connectors.json";
import routines from "../fixtures/routines.json";
import skills from "../fixtures/skill_editor.json";

/**
 * The shared rule for buttons, labels and selected choices, where the editors
 * use it: used sizes and computed colours, in the chat and on the elements
 * alone, under every built-in theme.
 */

const [LINEAR] = connectors.answers.list.body.connectors;
const EDITORS = {
  skills: { tag: SKILLS_TAG, attribute: "data-skill-editor-url" },
  routines: { tag: ROUTINES_TAG, attribute: "data-routines-url" },
  connectors: { tag: CONNECTORS_TAG, attribute: "data-connectors-url" },
} as const;
type Editor = keyof typeof EDITORS;
type Where = "chat" | "standalone";

const DEFAULT_THEMES = ["", "dark", "acme"];
const OTHER_THEMES = ["classic", "classic dark", "code", "soft", "soft dark", "ledger"];
const THEMES = [...DEFAULT_THEMES, ...OTHER_THEMES];
const IN_EVERY_THEME = (["chat", "standalone"] as const).flatMap((where) =>
  THEMES.map((theme) => [where, theme] as const),
);

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
}

async function answer(url: string): Promise<Response> {
  if (url.startsWith("/skills/")) {
    return json(skills.answers.placingList.body);
  }
  if (url.endsWith("/runs/")) {
    return json(routines.answers.runsFinished.body);
  }
  if (url.startsWith("/routines/")) {
    return json({ ...routines.answers.list.body, canDelete: true });
  }
  if (url.endsWith("/test/")) {
    return json(connectors.answers.changedTest.body);
  }
  return json({
    connectors: [
      { ...LINEAR, sharedCredential: true },
      { ...LINEAR, id: "2", name: "Signed out", authorized: false },
      { ...LINEAR, id: "3", name: "Switched off", enabled: false },
    ],
  });
}

function all(el: HTMLElement, selector: string): HTMLElement[] {
  return [...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector)];
}

function one(el: HTMLElement, selector: string): HTMLElement {
  const [found] = all(el, selector);
  if (found === undefined) {
    throw new Error(`no ${selector} in the shadow root`);
  }
  return found;
}

/** The button in the shadow root that reads `text`, within `scope`. */
function button(el: HTMLElement, text: string, scope = ""): HTMLElement {
  const found = all(el, `${scope} button`).find((each) => each.textContent === text);
  if (found === undefined) {
    throw new Error(`no button in ${scope} reads ${text}`);
  }
  return found;
}

/** The editor's list in a column `width` wide, drawn by the chat or by its own element. */
async function mount(
  editor: Editor,
  where: Where,
  theme = "",
  tokens: Readonly<Record<string, string>> = {},
  width = 375,
): Promise<HTMLElement> {
  const { tag, attribute } = EDITORS[editor];
  const box = document.createElement("div");
  box.style.cssText = `width: ${width}px; height: 640px; display: flex; flex-direction: column`;
  const el = document.createElement(where === "chat" ? ELEMENT_TAG : tag);
  el.setAttribute(attribute, `/${editor}/`);
  el.style.flex = "1 1 auto";
  if (theme !== "") {
    el.setAttribute("theme", theme);
  }
  for (const [name, value] of Object.entries(tokens)) {
    el.style.setProperty(name, value);
  }
  if (where === "chat") {
    el.setAttribute("placement", "embedded");
  }
  box.append(el);
  document.body.append(box);
  if (where === "chat") {
    const chat = el as AgUiChat;
    ({
      skills: () => chat.openSkillEditor(),
      routines: () => chat.openRoutines(),
      connectors: () => chat.openConnectors(),
    })[editor]();
  }
  await expect.poll(() => all(el, ".skill-row").length).toBeGreaterThan(1);
  return el;
}

/** The form of the skill the caller shared, whose scope stands beside Stop sharing. */
async function sharedSkill(
  ...at: Parameters<typeof mount> extends [Editor, ...infer R] ? R : never
) {
  const el = await mount("skills", ...at);
  one(el, ".skill-row:nth-child(2) .skill-row-open").click();
  await expect.poll(() => all(el, "[part~='skill-share']").length).toBe(1);
  return el;
}

/** The tools of a connector that changed, whose footer holds the most buttons. */
async function changedConnector(
  ...at: Parameters<typeof mount> extends [Editor, ...infer R] ? R : never
) {
  const el = await mount("connectors", ...at);
  one(el, ".skill-row-open").click();
  await expect.poll(() => all(el, "[part~='connector-save']").length).toBe(1);
  return el;
}

const centre = (el: HTMLElement): number => {
  const { top, height } = el.getBoundingClientRect();
  return top + height / 2;
};
const height = (el: HTMLElement): number => el.getBoundingClientRect().height;

/** Every button is `size` tall and on one line. */
function expectOneRow(buttons: readonly HTMLElement[], size = 30): void {
  expect(buttons.length).toBeGreaterThan(1);
  expect(buttons.map((each) => [each.textContent, Math.round(height(each) * 10) / 10])).toEqual(
    buttons.map((each) => [each.textContent, size]),
  );
  for (const each of buttons) {
    expect(Math.abs(centre(each) - centre(buttons[0] as HTMLElement))).toBeLessThan(0.6);
  }
}

/** What `colours` paint one over the other on white, as a browser composites them. */
function painted(...colours: readonly string[]): [number, number, number] {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d") as CanvasRenderingContext2D;
  for (const colour of ["#ffffff", ...colours]) {
    context.fillStyle = colour;
    context.fillRect(0, 0, 1, 1);
  }
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

function luminance(rgb: readonly number[]): number {
  const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
    const part = channel / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast of an element's text on its own fill, over the fills in `under`. */
function contrast(el: HTMLElement, ...under: readonly string[]): number {
  const style = getComputedStyle(el);
  const ground = [...under, style.backgroundColor];
  const [light, dark] = [
    luminance(painted(...ground, style.color)),
    luminance(painted(...ground)),
  ].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const CLEAR = "rgba(0, 0, 0, 0)";
const looks = (el: HTMLElement) => {
  const { backgroundColor, borderTopColor, color, borderTopLeftRadius } = getComputedStyle(el);
  return { fill: backgroundColor, line: borderTopColor, ink: color, radius: borderTopLeftRadius };
};

beforeAll(() => {
  defineChat();
  defineSkills();
  defineRoutines();
  defineConnectors();
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(answer));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe.each(IN_EVERY_THEME)("control sizes, in the %s under theme '%s'", (where, theme) => {
  it("centres a skill's 20px scope on its 30px button, and lines up the form's footer", async () => {
    const el = await sharedSkill(where, theme);
    const scope = one(el, ".panel-view-body [part~='skill-scope']");
    const share = one(el, "[part~='skill-share']");
    expect([height(scope), height(share)]).toEqual([20, 30]);
    expect(Math.abs(centre(scope) - centre(share))).toBeLessThan(0.6);
    expectOneRow(all(el, ".panel-view-footer button"));
    share.click();
    expectOneRow(all(el, "[part='skill-share-question'] button"));
  });

  it("lines up a routine's buttons, and those of the question Delete asks", async () => {
    const el = await mount("routines", where, theme);
    expectOneRow(all(el, ".routine-row:first-child .routine-buttons button"));
    one(el, "[part~='routine-delete']").click();
    expectOneRow(all(el, "[part='routine-delete-question'] button"));
  });

  it("gives the connectors one button height, in the rows, the footer and the question", async () => {
    const el = await mount("connectors", where, theme);
    await expect.poll(() => all(el, ".skill-row > .skill-editor-btn").length).toBe(3);
    for (const each of all(el, ".skill-row > .skill-editor-btn")) {
      expect(height(each)).toBe(30);
    }
    one(el, ".skill-row-open").click();
    await expect.poll(() => all(el, "[part~='connector-save']").length).toBe(1);
    for (const each of all(el, ".panel-view-footer button")) {
      expect(height(each)).toBe(30);
    }
    const segments = all(el, ".connector-seg").filter((each) => each.checkVisibility());
    expect(segments.length).toBeGreaterThan(0);
    for (const each of segments) {
      expect(height(each)).toBe(24);
    }
    one(el, "[part~='connector-sign-out']").click();
    expectOneRow(all(el, "[part='connector-sign-out-question'] button"));
  });
});

describe.each(["chat", "standalone"] as const)("an editor's footer, in the %s", (where) => {
  it("keeps the primary action beside another button where five do not fit one line", async () => {
    const el = await changedConnector(where);
    const buttons = all(el, ".panel-view-footer button");
    expect(buttons).toHaveLength(5);
    const save = one(el, "[part~='connector-save']");
    const line = buttons.filter((each) => Math.abs(centre(each) - centre(save)) < 1);
    expect(line.length).toBeGreaterThan(1);
    const box = one(el, ".panel-view-footer").getBoundingClientRect();
    for (const each of buttons) {
      const { left, right } = each.getBoundingClientRect();
      expect([left >= box.left, right <= box.right]).toEqual([true, true]);
    }
  });
});

describe.each(["chat", "standalone"] as const)("the default theme's looks, in the %s", (where) => {
  it.each(DEFAULT_THEMES)(
    "tells a label from a button by its fill and its line, '%s'",
    async (theme) => {
      const el = await sharedSkill(where, theme);
      const label = one(el, ".panel-view-body [part~='skill-scope']");
      const share = one(el, "[part~='skill-share']");
      expect(looks(label).line).toBe(CLEAR);
      expect(looks(share).line).not.toBe(CLEAR);
      expect(looks(label).fill).not.toBe(looks(share).fill);
      expect(looks(share).radius).toBe("8px");
      const panel = getComputedStyle(one(el, ".panel-view")).backgroundColor;
      expect(contrast(label, panel)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(DEFAULT_THEMES)(
    "draws a label at 4.5:1 on a row under the pointer, '%s'",
    async (theme) => {
      const el = await mount("skills", where, theme);
      const host = getComputedStyle(el);
      const probe = document.createElement("span");
      probe.style.background = "var(--_hover)";
      (el.shadowRoot as ShadowRoot).append(probe);
      const row = getComputedStyle(probe).backgroundColor;
      expect(host.getPropertyValue("--_hover")).not.toBe("");
      expect(contrast(one(el, "[part~='skill-scope']"), row)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("draws Cancel with a line beside a filled Save", async () => {
    const el = await sharedSkill(where);
    const [cancel, save] = [one(el, "[part~='skill-cancel']"), one(el, "[part~='skill-save']")];
    expect(looks(cancel).line).toBe(looks(one(el, "[part~='skill-share']")).line);
    expect(looks(save).fill).not.toBe(CLEAR);
    const off = looks(one(el, "[part~='skill-turn-off']"));
    expect([off.line, off.fill]).toEqual([off.ink, CLEAR]);
  });

  it("keeps a row's Delete quiet and fills it in the question it opens", async () => {
    const el = await mount("routines", where);
    expect(looks(one(el, "[part~='routine-delete']")).line).toBe(CLEAR);
    one(el, "[part~='routine-delete']").click();
    const agree = one(el, "[part~='routine-delete-agree']");
    expect(looks(agree).fill).toBe("rgb(185, 28, 28)");
    expect(looks(one(el, "[part~='routine-delete-cancel']")).line).not.toBe(CLEAR);
  });

  it("outlines Connect in the list and leaves Turn on quiet", async () => {
    const el = await mount("connectors", where);
    expect(looks(button(el, "Connect", ".skill-row")).line).not.toBe(CLEAR);
    expect(looks(button(el, "Turn on", ".skill-row")).line).toBe(CLEAR);
  });

  it("marks a selected choice with a wash, not with an outline or the accent", async () => {
    const el = await changedConnector(where);
    const choice = one(el, ".connector-seg-btn[aria-pressed='true']");
    const other = one(el, ".connector-seg-btn[aria-pressed='false']");
    expect(looks(choice).fill).not.toBe(looks(other).fill);
    expect(looks(choice).ink).toBe(looks(other).ink);
  });

  it("takes the corner from the host's radius, or from the control's own token", async () => {
    const radius = async (tokens: Record<string, string>) => {
      const el = await sharedSkill(where, "", tokens);
      return looks(one(el, "[part~='skill-save']")).radius;
    };
    expect(await radius({ "--ag-ui-radius": "6px" })).toBe("4px");
    expect(await radius({ "--ag-ui-radius": "0" })).toBe("0px");
    expect(await radius({ "--ag-ui-radius": "6px", "--ag-ui-control-radius": "9px" })).toBe("9px");
  });
});

describe.each(["chat", "standalone"] as const)("the editors' checkboxes, in the %s", (where) => {
  const open: Readonly<Record<Editor, (el: HTMLElement) => void>> = {
    skills: (el) => one(el, ".skill-row-open").click(),
    routines: (el) => one(el, ".skill-row-open").click(),
    connectors: (el) => one(el, ".skill-row-open").click(),
  };

  it.each(["skills", "routines", "connectors"] as const)(
    "take the accent in %s",
    async (editor) => {
      for (const [tokens, accent] of [
        [{}, "rgb(35, 35, 38)"],
        [{ "--ag-ui-accent": "rgb(10, 120, 90)" }, "rgb(10, 120, 90)"],
      ] as const) {
        const el = await mount(editor, where, "", tokens);
        open[editor](el);
        const boxes = () => all(el, "input[type='checkbox']");
        await expect.poll(() => boxes().length).toBeGreaterThan(0);
        for (const box of boxes()) {
          expect(getComputedStyle(box).accentColor).toBe(accent);
        }
      }
    },
  );
});

describe.each(OTHER_THEMES)("the looks theme '%s' keeps", (theme) => {
  it("draws the editors' buttons and labels as it did", async () => {
    const el = await sharedSkill("chat", theme);
    expect(looks(one(el, "[part~='skill-cancel']")).line).toBe(CLEAR);
    expect(looks(one(el, "[part~='skill-turn-off']")).line).toBe(CLEAR);
    const label = looks(one(el, ".panel-view-body [part~='skill-scope']"));
    expect([label.fill, label.line === CLEAR]).toEqual([CLEAR, false]);
    expect(looks(one(el, "[part~='skill-save']")).radius).toBe("6px");
    const box = one(el, "[part~='skill-switch-input']");
    expect(getComputedStyle(box).accentColor).toBe("auto");
  });
});

describe("a host's own tokens and parts", () => {
  const addRule = (css: string): void => {
    const style = document.createElement("style");
    style.textContent = css;
    document.body.append(style);
  };

  it.each(["chat", "standalone"] as const)(
    "size every button of a row in the %s",
    async (where) => {
      const el = await sharedSkill(where, "", { "--ag-ui-control-size-md": "44px" });
      expectOneRow(all(el, ".panel-view-footer button"), 44);
    },
  );

  it("keep a part's rule over the shared one", async () => {
    addRule("ag-ui-chat::part(skill-scope) { border-color: rgb(1, 2, 3); }");
    addRule("ag-ui-chat::part(skill-cancel) { min-height: 0; padding: 1px; border-radius: 3px; }");
    const el = await sharedSkill("chat");
    expect(looks(one(el, ".panel-view-body [part~='skill-scope']")).line).toBe("rgb(1, 2, 3)");
    const cancel = one(el, "[part~='skill-cancel']");
    expect(looks(cancel).radius).toBe("3px");
    expect(height(cancel)).toBeLessThan(24);
  });
});

describe("text on the danger fill", () => {
  const store: ClientConversationStore = {
    threadId: () => "t0",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(null),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () =>
      Promise.resolve([{ threadId: "t0", title: "Standup", updatedAt: 1, preview: "" }]),
    renameThread: () => {},
  };

  /** The filled Delete of the history drawer's question. */
  async function drawerDelete(theme: string, tokens: Record<string, string>) {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("placement", "embedded");
    el.setAttribute("theme", theme);
    el.style.height = "500px";
    for (const [name, value] of Object.entries(tokens)) {
      el.style.setProperty(name, value);
    }
    el.conversationStore = store;
    document.body.append(el);
    one(el, ".header-btn--history").click();
    await expect.poll(() => all(el, ".drawer-row-delete").length).toBe(1);
    one(el, ".drawer-row-delete").click();
    return el;
  }

  /** `name` as the element draws it, on `ground`. */
  function drawn(el: HTMLElement, ground: string, ink: string): HTMLElement {
    const probe = document.createElement("span");
    probe.style.cssText = `background: var(${ground}); color: var(${ink})`;
    (el.shadowRoot as ShadowRoot).append(probe);
    return probe;
  }

  it.each([...THEMES, "light", "code dark", "ledger dark"])(
    "reads at 4.5:1 on the drawer's Delete and on the unread badge under theme '%s'",
    async (theme) => {
      const el = await drawerDelete(theme, {});
      expect(contrast(one(el, ".drawer-confirm-yes"))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(drawn(el, "--_badge-bg", "--_badge-fg"))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(["light", "dark"])("reads at 4.5:1 on an editor's filled Delete, %s", async (theme) => {
    for (const where of ["chat", "standalone"] as const) {
      const el = await mount("routines", where, theme);
      one(el, "[part~='routine-delete']").click();
      const agree = one(el, "[part~='routine-delete-agree']");
      expect(looks(agree).fill).not.toBe(CLEAR);
      expect(contrast(agree)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["light", "dark"])("keeps what a host's own tokens drew, %s", async (theme) => {
    const inks = async (tokens: Record<string, string>) => {
      const el = await drawerDelete(theme, tokens);
      return [one(el, ".drawer-confirm-yes"), drawn(el, "--_badge-bg", "--_badge-fg")].map((each) =>
        painted(getComputedStyle(each).color).join(),
      );
    };
    const white = "255,255,255";
    expect(await inks({ "--ag-ui-danger": "#7f1d1d" })).toEqual([white, white]);
    expect((await inks({ "--ag-ui-badge-bg": "#1d4ed8" }))[1]).toBe(white);
    expect((await inks({ "--ag-ui-on-danger": "#fef3c7" }))[0]).toBe("254,243,199");
    expect((await inks({ "--ag-ui-badge-fg": "#fef3c7" }))[1]).toBe("254,243,199");
  });
});
