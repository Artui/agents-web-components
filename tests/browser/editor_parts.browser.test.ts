import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG, ELEMENT_TAG, ROUTINES_TAG, SKILLS_TAG } from "../../src/constants.js";
import { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineRoutines } from "../../src/routines/define_routines.js";
import type { AgUiSkills } from "../../src/skills/ag_ui_skills.js";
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
const { changedTest, refusedTest, refusedUrl } = connectors.answers;

let stored: unknown[] = [];
let refuse: Record<string, unknown> | null = null;
/** What a connector's sign-in is: held, never made, or ended on its server. */
let signIn: "held" | "none" | "ended" = "held";
/** The connectors listed in place of the one `signIn` describes. */
let listed: readonly unknown[] | null = null;
/** What a connector's test answers, by its id, where `signIn` does not say. */
let tested: Readonly<Record<string, Recorded>> = {};

interface Recorded {
  readonly status: number;
  readonly body: unknown;
}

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
  const own = tested[url.split("/")[2] as string];
  if (url.endsWith("/test/") && own !== undefined) {
    return json(own.body, own.status);
  }
  if (method === "POST" && url === "/connectors/") {
    return json(refuse, 400);
  }
  if (url.endsWith("/test/")) {
    return signIn === "ended"
      ? json(views.needsSignInTest.body, views.needsSignInTest.status)
      : json(connectors.answers.firstTest.body);
  }
  return json({ connectors: listed ?? [{ ...LINEAR, authorized: signIn !== "none" }] });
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
  extra: Readonly<Record<string, string>> = {},
): Promise<HTMLElement> {
  const { tag, attribute, url } = EDITORS[editor];
  const el = document.createElement(where === "chat" ? ELEMENT_TAG : tag);
  el.setAttribute(attribute, url);
  for (const [name, value] of Object.entries(extra)) {
    el.setAttribute(name, value);
  }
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

/** Type `text` into the field with `id`. */
function fill(el: HTMLElement, id: string, text: string): void {
  (all(el, `#${id}`)[0] as HTMLInputElement).value = text;
}

/** Whether the shared button part is on every button drawn as one, and on nothing else. */
function sharesEveryButton(el: HTMLElement): void {
  const drawn = all(el, ".panel-view .skill-editor-btn").map(
    (button) => button.id || button.textContent,
  );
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
    listed = null;
    tested = {};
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

  it("tells whose skill a row is, by the scope's value", async () => {
    const extra = { "data-strings": JSON.stringify({ "skillScope:night shift": "Nights" }) };
    stored = ["personal", "shared", "night shift", undefined].map((scope, at) => ({
      ...REPORT,
      id: String(at),
      scope,
    }));
    const el = await mount("skills", where, ".skill-row", where === "chat" ? extra : {});
    if (where === "standalone") {
      (el as AgUiSkills).strings = { "skillScope:night shift": "Nights" };
      await expect.poll(() => reached(el, "skill-scope")).toHaveLength(3);
    }
    expect(reached(el, "skill-scope")).toEqual(["Personal", "Company", "Nights"]);
    expect(reached(el, "skill-scope-personal")).toEqual(["Personal"]);
    expect(reached(el, "skill-scope-shared")).toEqual(["Company"]);
    expect(reached(el, "skill-scope-night-shift")).toEqual(["Nights"]);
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
    expect(reached(el, "editor-error")).toContain(REFUSED.error);
    expect(reached(el, "routine-input-invalid")).toEqual([]);

    refuse = routines.answers.nameTooLong.body;
    press(el, "Save");
    await expect.poll(() => reached(el, "routine-input-invalid")).toEqual(["routine-field-name"]);
    expect(reached(el, "routine-field-error")).toContain("routine-error-name");
    expect(all(el, "#routine-error-name").map((line) => line.textContent)).toEqual([
      routines.answers.nameTooLong.body.error,
    ]);
  });

  it("says which days of a routine are chosen", async () => {
    const el = await mount("routines", where);
    all(el, ".skill-row-open")[0]?.click();
    const days = all(el, ".routine-day");
    const chosen = () =>
      days.filter((day) => day.querySelector("input")?.checked).map((day) => day.textContent);
    const [first] = chosen();
    expect(chosen().length).toBeLessThan(7);
    expect(reached(el, "routine-day")).toHaveLength(7);
    expect(reached(el, "routine-day-chosen")).toEqual(chosen());

    for (const day of days) {
      day.click();
      expect(reached(el, "routine-day-chosen")).toEqual(chosen());
    }
    expect(chosen()).not.toContain(first);
    expect(reached(el, "routine-day")).toHaveLength(7);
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

  it("reaches the buttons of a routine's delete question", async () => {
    const el = await mount("routines", where);
    press(el, "Delete");
    for (const name of ["routine-delete-agree", "routine-delete-cancel"]) {
      expect(reached(el, name), name).toHaveLength(1);
    }
    sharesEveryButton(el);
  });

  it("says why a routine is still there, until its delete is asked again", async () => {
    refuse = REFUSED;
    const el = await mount("routines", where);
    const failed = () => reached(el, "routine-delete-status-failed");
    press(el, "Delete");
    all(el, "[part~='routine-delete-agree']")[0]?.click();
    expect(reached(el, "routine-delete-status")).toEqual(["Deleting..."]);
    expect(failed()).toEqual([]);
    await expect.poll(failed).toEqual([REFUSED.error]);
    expect(reached(el, "routine-delete-status")).toEqual([REFUSED.error]);
    press(el, "Delete");
    expect(failed()).toEqual([]);
  });

  it("reaches Make this a routine, once the chat holds a prompt", async () => {
    const seed = { prompt: "Summarise yesterday's tickets", name: "Summarise" };
    vi.spyOn(AgUiChat.prototype, "routineSeed").mockReturnValue(seed);
    if (where === "standalone") {
      const chat = document.createElement(ELEMENT_TAG);
      chat.id = "talk";
      document.body.append(chat);
    }
    const el = await mount("routines", where, ".skill-row", { for: "talk" });
    expect(reached(el, "make-routine")).toEqual(["Make this a routine"]);
    sharesEveryButton(el);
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
    for (const name of [
      "connector-remove",
      "connector-toggle",
      "connector-sign-out",
      "connector-test",
    ]) {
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

  it.each([
    ["Connect", false],
    ["Sign out", true],
  ])("reaches a read-only connector's %s, on its row and its screen", async (text, authorized) => {
    listed = [{ ...views.availableReadOnly, authorized }];
    const el = await mount("connectors", where);
    expect(reached(el, "connector-action")).toEqual([text]);
    sharesEveryButton(el);
    all(el, ".skill-row-open")[0]?.click();
    expect(reached(el, "connector-action")).toEqual([text]);
    sharesEveryButton(el);
  });

  it("reaches the connect button of a connector whose sign-in ended", async () => {
    signIn = "ended";
    const el = await mount("connectors", where);
    all(el, ".skill-row-open")[0]?.click();
    await expect.poll(() => reached(el, "connector-action")).toEqual(["Connect"]);
    sharesEveryButton(el);
  });

  it("reaches a connector row's texts, and says which status asks to be read", async () => {
    const named = (id: string, more: object = {}) => ({ ...LINEAR, id, name: `n${id}`, ...more });
    listed = [
      named("1"),
      named("2", { authorized: false }),
      named("3"),
      named("4"),
      named("5"),
      named("6"),
      named("7", { enabled: false }),
      named("8", { editable: false, tools: [], authorized: false }),
      named("9", { editable: false, tools: [], enabled: false }),
    ];
    tested = {
      "1": views.viewApproved,
      "3": changedTest,
      "4": views.viewTest,
      "5": views.needsSignInTest,
      "6": refusedTest,
    };
    const el = await mount("connectors", where);
    await expect.poll(() => reached(el, "connector-reason")).toEqual([refusedTest.body.error]);
    expect(reached(el, "connector-name")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `n${n}`));
    expect(reached(el, "connector-host")).toEqual(Array(9).fill(LINEAR?.host));
    expect(reached(el, "connector-meta")).toHaveLength(9);
    expect(reached(el, "connector-row")).toHaveLength(9);
    expect(reached(el, "connector-row-off")).toEqual([
      expect.stringContaining("n7"),
      expect.stringContaining("n9"),
    ]);

    const status = (name: string) =>
      all(el, `.skill-row[data-status="${name}"] .connector-status`).map((one) => one.textContent);
    expect(reached(el, "connector-status")).toHaveLength(9);
    await expect
      .poll(() => reached(el, "connector-status-attention"))
      .toEqual(
        [status("auth")[0], status("changed"), status("view-changed"), status("sign-in")]
          .flat()
          .concat(status("auth")[1] as string),
      );
    expect(reached(el, "connector-status-attention")).toHaveLength(5);
    expect(reached(el, "connector-status-refused")).toEqual(status("refused"));
    expect(reached(el, "connector-status-connected")).toEqual(status("connected"));
    expect(reached(el, "connector-status-connected")).toHaveLength(2);
  });

  it("says which connector does not answer, and which wait for the team's sign-in", async () => {
    const team = { editable: false, tools: [], sharedCredential: true };
    listed = [
      { ...LINEAR, id: "1" },
      { ...LINEAR, id: "2", ...team, authorized: true },
      { ...LINEAR, id: "3", ...team, authorized: false },
      { ...LINEAR, id: "4", enabled: false },
    ];
    tested = { "1": { status: 502, body: { error: "no answer" } } };
    const el = await mount("connectors", where);
    const status = (name: string) =>
      all(el, `.skill-row[data-status="${name}"] .connector-status`).map((one) => one.textContent);
    await expect.poll(() => reached(el, "connector-status-unreachable")).toHaveLength(1);
    expect(reached(el, "connector-status-unreachable")).toEqual(status("unreachable"));
    expect(status("team")).toHaveLength(1);
    expect(reached(el, "connector-status-connected")).toEqual(status("team"));
    expect(status("team-missing")).toHaveLength(1);
    expect(reached(el, "connector-status-team-missing")).toEqual(status("team-missing"));
    expect(reached(el, "connector-status")).toHaveLength(4);
  });

  it("tells a tool whose view changed from one that changed or is new", async () => {
    tested = { "1": views.viewTest };
    const el = await mount("connectors", where);
    all(el, ".skill-row-open")[0]?.click();
    await expect.poll(() => reached(el, "connector-tag-view-changed")).toEqual(["View changed"]);
    expect(reached(el, "connector-tag")).toEqual(["View changed", "New"]);
    expect(reached(el, "connector-tag-changed")).toEqual([]);
    expect(reached(el, "connector-tag-new")).toEqual(["New"]);
  });

  it("reaches the line shown when the connectors cannot be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({}, 500)),
    );
    const el = await mount("connectors", where, ".panel-view-unavailable");
    expect(reached(el, "connector-unavailable")).toHaveLength(1);
  });

  it("reaches a label, a hint, an input, a switch and an error in the add form", async () => {
    const el = await mount("connectors", where, ".skill-row", {
      "data-connector-presets": JSON.stringify([{ name: "P", url: "https://p.example/mcp" }]),
    });
    press(el, "Add a connector");
    const fields = ["preset", "name", "url", "token"];
    for (const name of fields) {
      expect(reached(el, `connector-${name}-input`), name).toEqual([`connector-field-${name}`]);
    }
    for (const name of ["editor-label", "connector-field-label"]) {
      expect(reached(el, name), name).toHaveLength(4);
    }
    expect(reached(el, "connector-field-hint")).toHaveLength(4);
    expect(reached(el, "connector-shared-hint")).toHaveLength(1);
    // The switch's second line is a hint too.
    expect(reached(el, "editor-hint")).toHaveLength(5);
    expect(reached(el, "editor-switch")).toEqual(reached(el, "connector-shared"));
    expect(reached(el, "connector-shared")).toHaveLength(1);
    expect(reached(el, "editor-switch-label")).toEqual(reached(el, "connector-shared-label"));
    expect(reached(el, "connector-shared-label")).toHaveLength(1);
    for (const name of ["editor-switch-input", "connector-shared-input"]) {
      expect(reached(el, name), name).toEqual(["connector-field-shared"]);
    }
    expect(reached(el, "connector-field-error")).toHaveLength(4);
    expect(reached(el, "connector-form-error")).toHaveLength(1);
    expect(reached(el, "editor-error")).toHaveLength(5);
    expect(reached(el, "connector-input-invalid")).toEqual([]);

    press(el, "Save and connect");
    expect(reached(el, "connector-input-invalid")).toEqual([
      "connector-field-name",
      "connector-field-url",
    ]);
    for (const name of ["name", "url"]) {
      expect(reached(el, `connector-${name}-input`), name).toEqual([`connector-field-${name}`]);
    }

    vi.spyOn(window, "open").mockReturnValue(null);
    fill(el, "connector-field-name", "Mine");
    fill(el, "connector-field-url", "https://10.0.0.1/mcp");
    refuse = refusedUrl.body;
    press(el, "Save and connect");
    await expect
      .poll(() => reached(el, "connector-input-invalid"))
      .toEqual(["connector-field-url"]);
    expect(reached(el, "connector-field-error")).toContain(refusedUrl.body.error);

    refuse = REFUSED;
    press(el, "Save and connect");
    await expect.poll(() => reached(el, "connector-form-error")).toEqual([REFUSED.error]);
    expect(reached(el, "connector-input-invalid")).toEqual([]);
    expect(reached(el, "connector-url-input")).toEqual(["connector-field-url"]);
  });

  it("reaches the address and the spinner while a connector waits", async () => {
    signIn = "none";
    vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
    const el = await mount("connectors", where);
    press(el, "Connect");
    expect(reached(el, "connector-spinner")).toHaveLength(1);
    expect(reached(el, "connector-url")).toEqual([LINEAR?.host]);
  });

  it("reaches a tool row's texts and switch, and says which tools are off or gone", async () => {
    const [search, create] = changedTest.body.tools;
    tested = { "1": changedTest };
    const el = await mount("connectors", where);
    all(el, ".skill-row-open")[0]?.click();
    await expect.poll(() => reached(el, "connector-tool")).toHaveLength(3);
    expect(reached(el, "connector-url")).toEqual([LINEAR?.url]);
    expect(reached(el, "connector-tools-head")).toHaveLength(1);
    expect(reached(el, "connector-count")).toHaveLength(1);
    expect(reached(el, "connector-tool-name")).toEqual([
      search?.name,
      create?.name,
      ...changedTest.body.removed,
    ]);
    expect(reached(el, "editor-switch-label")).toEqual([search?.name, create?.name]);
    for (const name of ["editor-hint", "connector-tool-description"]) {
      expect(reached(el, name), name).toHaveLength(3);
      expect(reached(el, name), name).toContain(search?.description);
    }
    for (const name of ["editor-switch", "connector-tool-switch"]) {
      expect(reached(el, name), name).toHaveLength(2);
    }
    for (const name of ["editor-switch-input", "connector-tool-input"]) {
      expect(reached(el, name), name).toHaveLength(2);
    }
    expect(reached(el, "connector-tag")).toEqual(["Changed", "New", "Removed"]);
    expect(reached(el, "connector-tag-changed")).toEqual(["Changed"]);
    expect(reached(el, "connector-tag-new")).toEqual(["New"]);
    expect(reached(el, "connector-tag-removed")).toEqual(["Removed"]);
    expect(reached(el, "connector-ask")).toHaveLength(2);
    expect(reached(el, "connector-tool-removed")).toEqual([
      expect.stringContaining(changedTest.body.removed[0] as string),
    ]);

    expect(reached(el, "connector-tool-off")).toEqual([
      expect.stringContaining(create?.name as string),
    ]);
    for (const box of all(el, ".connector-tool input")) {
      box.click();
    }
    expect(reached(el, "connector-tool-off")).toEqual([
      expect.stringContaining(search?.name as string),
    ]);
    expect(reached(el, "connector-tool")).toHaveLength(3);
  });

  it("reaches the tools of a connector's view, and why a tool asks every time", async () => {
    tested = { "1": views.appToolsTest };
    const el = await mount("connectors", where);
    all(el, ".skill-row-open")[0]?.click();
    await expect.poll(() => reached(el, "connector-app-tools-title")).toHaveLength(1);
    expect(reached(el, "connector-app-tools-note")).toHaveLength(1);
    expect(reached(el, "connector-locked")).toHaveLength(all(el, ".connector-locked").length);
    expect(reached(el, "connector-locked").length).toBeGreaterThan(0);
    expect(reached(el, "connector-tool-name")).toHaveLength(all(el, ".connector-tool").length);
  });

  it("reaches the reason on the screen of a connector its server refused", async () => {
    tested = { "1": refusedTest };
    const el = await mount("connectors", where);
    all(el, ".skill-row-open")[0]?.click();
    await expect.poll(() => reached(el, "connector-reason")).toEqual([refusedTest.body.error]);
    expect(reached(el, "connector-notice")).toEqual([refusedTest.body.error]);
  });

  it("reaches the names of a read-only connector's tools", async () => {
    listed = [views.availableReadOnly];
    const el = await mount("connectors", where);
    all(el, ".skill-row-open")[0]?.click();
    const { tools, appTools, host } = views.availableReadOnly;
    expect(reached(el, "connector-tool-name")).toEqual([...tools, ...appTools]);
    expect(reached(el, "connector-tool")).toEqual([...tools, ...appTools]);
    expect(reached(el, "connector-url")).toEqual([host]);
    expect(reached(el, "connector-tools-head")).toHaveLength(1);
    expect(reached(el, "connector-count")).toHaveLength(1);
  });
});
