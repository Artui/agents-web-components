import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG, ELEMENT_TAG, ROUTINES_TAG, SKILLS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineRoutines } from "../../src/routines/define_routines.js";
import { defineSkills } from "../../src/skills/define_skills.js";
import views from "../fixtures/connector_views.json";
import connectors from "../fixtures/connectors.json";
import routines from "../fixtures/routines.json";
import skills from "../fixtures/skill_editor.json";

/**
 * The parts of the three editors, in the chat and on their own elements, read
 * as a page's `::part()` rule reaches them: which elements computed the rule.
 */

const REPORT = skills.answers.list.body.skills[0];
const REFUSED = { error: "the server's words", field: null };
const [STANDUP, CLEANUP] = routines.answers.list.body.routines;
const [LINEAR] = connectors.answers.list.body.connectors;

let stored: unknown[] = [];
let refuse: Record<string, unknown> | null = null;
/** What a connector's sign-in is: held, never made, or ended on its server. */
let signIn: "held" | "none" | "ended" = "held";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function answer(url: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? "GET";
  if (url.startsWith("/skills/")) {
    if (method === "GET") {
      return json({ skills: stored });
    }
    return refuse === null ? json({ ...REPORT, enabled: false }) : json(refuse, 400);
  }
  if (url.startsWith("/routines/")) {
    if (url.endsWith("/runs/")) {
      return json(routines.answers.runsFinished.body);
    }
    if (method === "GET") {
      return json({
        ...routines.answers.list.body,
        routines: [STANDUP, { ...CLEANUP, enabled: false }],
        canDelete: true,
      });
    }
    return refuse === null ? json({ ...STANDUP, enabled: false }) : json(refuse, 400);
  }
  if (url.endsWith("/test/")) {
    return signIn === "ended"
      ? json(views.needsSignInTest.body, views.needsSignInTest.status)
      : json(connectors.answers.firstTest.body);
  }
  return json({ connectors: [{ ...LINEAR, authorized: signIn !== "none" }] });
}

const EDITORS = {
  skills: { tag: SKILLS_TAG, attribute: "data-skill-editor-url", url: "/skills/" },
  routines: { tag: ROUTINES_TAG, attribute: "data-routines-url", url: "/routines/" },
  connectors: { tag: CONNECTORS_TAG, attribute: "data-connectors-url", url: "/connectors/" },
} as const;
type Editor = keyof typeof EDITORS;

/** The editor's list, drawn by the chat or by the editor's own element. */
async function mount(
  editor: Editor,
  where: "chat" | "standalone",
  drawn = ".skill-row",
): Promise<HTMLElement> {
  const { tag, attribute, url } = EDITORS[editor];
  const el = document.createElement(where === "chat" ? ELEMENT_TAG : tag);
  el.setAttribute(attribute, url);
  if (where === "chat") {
    el.setAttribute("placement", "embedded");
    el.style.height = "600px";
  }
  document.body.append(el);
  if (where === "chat") {
    const chat = el as AgUiChat;
    ({
      skills: () => chat.openSkillEditor(),
      routines: () => chat.openRoutines(),
      connectors: () => chat.openConnectors(),
    })[editor]();
  }
  await expect.poll(() => all(el, drawn).length).toBeGreaterThan(0);
  return el;
}

function all(el: HTMLElement, selector: string): HTMLElement[] {
  return [...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector)];
}

/** Press the button in the shadow root that reads `text`. */
function press(el: HTMLElement, text: string): void {
  const found = all(el, "button").find((button) => button.textContent === text);
  if (found === undefined) {
    throw new Error(`no button reads ${text}`);
  }
  found.click();
}

/** What a page's rule for `part` reaches: each element's id, or its text without one. */
function reached(el: HTMLElement, part: string): string[] {
  const sheet = document.createElement("style");
  // Not inherited and not seen, so only an element holding the part computes it.
  sheet.textContent = `${el.localName}::part(${part}) { scroll-margin-top: 41px; }`;
  document.head.append(sheet);
  const found = all(el, "*").filter((node) => getComputedStyle(node).scrollMarginTop === "41px");
  sheet.remove();
  return found.map((node) => node.id || (node.textContent as string));
}

/** Whether the shared button part is on every button drawn as one, and on nothing else. */
function sharesEveryButton(el: HTMLElement): void {
  const drawn = all(el, ".skill-editor-btn").map((button) => button.id || button.textContent);
  expect(drawn.length).toBeGreaterThan(0);
  expect(reached(el, "editor-button")).toEqual(drawn);
}

describe.each(["chat", "standalone"] as const)("an editor's parts, in the %s", (where) => {
  beforeAll(() => {
    defineChat();
    defineSkills();
    defineRoutines();
    defineConnectors();
  });

  beforeEach(() => {
    stored = [REPORT, { ...REPORT, id: "2", name: "retired", enabled: false }];
    refuse = null;
    signIn = "held";
    vi.stubGlobal("fetch", vi.fn(answer));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it("reaches a skill's row, and says when the skill is off", async () => {
    const el = await mount("skills", where);
    expect(reached(el, "skill-name")).toEqual(["/weekly-report", "/retired"]);
    expect(reached(el, "skill-description")).toHaveLength(2);
    expect(reached(el, "skill-meta")).toHaveLength(2);
    expect(reached(el, "skill-row-button")).toHaveLength(2);
    expect(reached(el, "skill-turn-on")).toEqual(["Turn on"]);
    // Only a chat can be asked for a draft.
    expect(reached(el, "skill-draft")).toHaveLength(where === "chat" ? 1 : 0);
    sharesEveryButton(el);
    expect(reached(el, "panel-view-sub")).toEqual(["2"]);
    expect(reached(el, "panel-view-actions")).toHaveLength(1);
    expect(reached(el, "skill-row-off")).toEqual([expect.stringContaining("/retired")]);

    all(el, ".skill-row-open")[0]?.click();
    expect(reached(el, "skill-turn-off")).toEqual(["Turn off"]);
    press(el, "Turn off");
    await expect.poll(() => reached(el, "skill-row-off")).toHaveLength(2);
    expect(reached(el, "panel-view-status")).toEqual([expect.stringContaining("weekly-report")]);
  });

  it("reaches the buttons shown while there is no skill", async () => {
    stored = [];
    const el = await mount("skills", where, ".skill-empty");
    expect(reached(el, "skill-write")).toHaveLength(1);
    expect(reached(el, "skill-draft")).toHaveLength(where === "chat" ? 1 : 0);
    sharesEveryButton(el);
  });

  it("reaches a button, a label, a hint, a switch and an error in the skill form", async () => {
    const el = await mount("skills", where);
    all(el, ".skill-row-open")[0]?.click();
    expect(reached(el, "skill-save")).toEqual(["Save"]);
    expect(reached(el, "skill-cancel")).toEqual(["Cancel"]);
    expect(reached(el, "editor-button")).toEqual(["Turn off", "Cancel", "Save"]);
    for (const name of ["editor-label", "skill-field-label"]) {
      expect(reached(el, name)).toHaveLength(4);
    }
    expect(reached(el, "skill-field-hint")).toHaveLength(3);
    // The two switches' second lines are hints too.
    expect(reached(el, "editor-hint")).toHaveLength(5);
    expect(reached(el, "skill-switch-hint")).toHaveLength(2);
    for (const name of ["switch", "switch-label", "switch-input"]) {
      expect(reached(el, `editor-${name}`), name).toHaveLength(2);
      expect(reached(el, `skill-${name}`), name).toHaveLength(2);
    }
    expect(reached(el, "skill-form-notice")).toHaveLength(1);
    for (const name of ["name", "description", "body"]) {
      expect(reached(el, `skill-${name}-input`)).toEqual([`skill-field-${name}`]);
    }

    refuse = { ...REFUSED, field: "name" };
    press(el, "Save");
    await expect.poll(() => reached(el, "skill-input-invalid")).toEqual(["skill-field-name"]);
    expect(reached(el, "skill-field-error")).toContain(REFUSED.error);
    refuse = REFUSED;
    press(el, "Save");
    await expect.poll(() => reached(el, "skill-form-error")).toEqual([REFUSED.error]);
    expect(reached(el, "editor-error")).toContain(REFUSED.error);
    expect(reached(el, "skill-input-invalid")).toEqual([]);
  });

  it("reaches a button, a label, a hint, a switch and an error in the routine form", async () => {
    const el = await mount("routines", where);
    all(el, ".skill-row-open")[0]?.click();
    expect(reached(el, "routine-save")).toEqual(["Save"]);
    sharesEveryButton(el);
    // Name, prompt, schedule, time, hours, timezone and tools.
    for (const name of ["editor-label", "routine-field-label"]) {
      expect(reached(el, name)).toHaveLength(7);
    }
    for (const name of ["editor-hint", "routine-field-hint"]) {
      expect(reached(el, name)).toHaveLength(2);
    }
    expect(reached(el, "routine-kind")).toHaveLength(2);
    for (const name of ["switch", "switch-input"]) {
      expect(reached(el, `editor-${name}`), name).toHaveLength(2);
      expect(reached(el, `routine-${name}`), name).toHaveLength(2);
    }
    expect(reached(el, "routine-tool-name")).toEqual(reached(el, "editor-switch-label"));

    expect(reached(el, "routine-grant-question")).toHaveLength(2);
    expect(reached(el, "routine-grant-prompt")).toHaveLength(2);
    expect(reached(el, "routine-grant-agree")).toHaveLength(2);
    expect(reached(el, "routine-grant-cancel")).toEqual(["Cancel", "Cancel"]);

    refuse = REFUSED;
    press(el, "Save");
    await expect.poll(() => reached(el, "routine-form-error")).toEqual([REFUSED.error]);
    expect(reached(el, "editor-error")).toEqual([REFUSED.error]);
  });

  it("restacks a routine's row through its open button and its actions box", async () => {
    const el = await mount("routines", where);
    const boxes = () =>
      [".routine-row", ".skill-row-open", ".routine-actions", ".routine-buttons"].map((one) =>
        (all(el, one)[0] as HTMLElement).getBoundingClientRect(),
      ) as [DOMRect, DOMRect, DOMRect, DOMRect];
    const [, open, actions] = boxes();
    expect(actions.top).toBeGreaterThanOrEqual(open.bottom);

    const sheet = document.createElement("style");
    const at = el.localName;
    sheet.textContent = `
      ${at}::part(routine-row-button) { order: 2; padding: 0 0 0 30px; }
      ${at}::part(routine-actions) { flex-direction: column; align-items: stretch; padding: 0; }
      ${at}::part(routine-buttons) { margin-inline-start: 0; flex-wrap: wrap; }
    `;
    document.head.append(sheet);
    const [row, lower, upper, buttons] = boxes();
    sheet.remove();
    expect(lower.top).toBeGreaterThanOrEqual(upper.bottom);
    expect([upper.left, upper.width]).toEqual([row.left, row.width]);
    expect([buttons.left, buttons.width]).toEqual([row.left, row.width]);
  });

  it("reaches a routine row's buttons, and says when the routine is paused", async () => {
    const el = await mount("routines", where);
    expect(reached(el, "routine-toggle")).toEqual(["Pause", "Resume"]);
    sharesEveryButton(el);
    expect(reached(el, "routine-meta")).toHaveLength(2);
    expect(reached(el, "routine-row-paused")).toEqual([expect.stringContaining("cleanup")]);
    press(el, "Pause");
    await expect.poll(() => reached(el, "routine-row-paused")).toHaveLength(2);
  });

  it("reaches every button of the connectors, and says which choice is pressed", async () => {
    const el = await mount("connectors", where);
    expect(reached(el, "connector-row-button")).toHaveLength(1);
    expect(reached(el, "connector-add")).toHaveLength(1);
    sharesEveryButton(el);
    press(el, "Add a connector");
    expect(reached(el, "connector-cancel")).toEqual(["Cancel"]);
    expect(reached(el, "connector-save")).toEqual(["Save and connect"]);
    sharesEveryButton(el);
    press(el, "Cancel");
    await expect.poll(() => reached(el, "connector-row-button")).toHaveLength(1);

    all(el, ".skill-row-open")[0]?.click();
    await expect.poll(() => reached(el, "connector-turn-all-on")).toHaveLength(1);
    for (const name of ["connector-remove", "connector-toggle", "connector-test"]) {
      expect(reached(el, name)).toHaveLength(1);
    }
    expect(reached(el, "connector-save")).toHaveLength(1);
    sharesEveryButton(el);

    press(el, reached(el, "connector-turn-all-on")[0] as string);
    const pressed = () => all(el, ".connector-seg-btn[aria-pressed='true']");
    const first = all(el, ".connector-seg-btn");
    expect(reached(el, "connector-seg-button")).toHaveLength(first.length);
    for (const choice of first.slice(0, 2)) {
      choice.click();
      expect(pressed()).toContain(choice);
      expect(reached(el, "connector-seg-button-pressed")).toEqual(
        pressed().map((button) => button.textContent),
      );
    }
  });

  it("reaches a connector's connect button, and the buttons while it waits", async () => {
    signIn = "none";
    vi.spyOn(window, "open").mockReturnValue(null);
    const el = await mount("connectors", where);
    expect(reached(el, "connector-action")).toEqual(["Connect"]);
    sharesEveryButton(el);
    all(el, ".skill-row-open")[0]?.click();
    expect(reached(el, "connector-action")).toEqual(["Connect"]);
    sharesEveryButton(el);

    press(el, "Connect");
    expect(reached(el, "connector-open-again")).toHaveLength(1);
    expect(reached(el, "connector-cancel")).toEqual(["Cancel"]);
    sharesEveryButton(el);
  });

  it("reaches the connect button of a connector whose sign-in ended", async () => {
    signIn = "ended";
    const el = await mount("connectors", where);
    all(el, ".skill-row-open")[0]?.click();
    await expect.poll(() => reached(el, "connector-action")).toEqual(["Connect"]);
    sharesEveryButton(el);
  });
});
