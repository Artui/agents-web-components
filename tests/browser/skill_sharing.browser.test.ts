import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, SKILLS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineSkills } from "../../src/skills/define_skills.js";
import recorded from "../fixtures/skill_editor.json";

/**
 * Sharing a skill and taking it back, in the chat's panel and on `<ag-ui-skills>`, on what
 * django-ag-ui answered `scripts/record_skill_editor_fixture.py`.
 */

type Key = keyof typeof recorded.answers;

interface Sent {
  readonly method: string;
  readonly url: string;
  readonly body: Record<string, unknown> | null;
}

/** What the list answers now, what a write answers, and what the list answers once one was taken. */
let list: Key;
let write: Key;
let after: Key;
let sent: Sent[];
/** Holds each write's answer back until it is called. */
let release: (() => void) | null;

function respond(key: Key): Response {
  const { status, body } = recorded.answers[key];
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function answer(url: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? "GET";
  const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
  sent.push({ method, url, body });
  if (url === "/catalog/") {
    return new Response("[]", { headers: { "Content-Type": "application/json" } });
  }
  if (method === "GET") {
    return respond(list);
  }
  if (release !== null) {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  }
  const answered = respond(write);
  if (answered.ok) {
    list = after;
  }
  return answered;
}

const writes = () => sent.filter(({ method }) => method !== "GET");
/** The reads of a mount, with or without the question for the skills a person may only read. */
const reads = (mount: string) =>
  sent.filter(({ method, url }) => method === "GET" && url.split("?")[0] === mount);

describe.each(["chat", "standalone"] as const)("sharing a skill, in the %s", (where) => {
  let el: HTMLElement;

  beforeAll(() => {
    defineChat();
    defineSkills();
  });

  beforeEach(() => {
    list = "placingList";
    write = "moveShared";
    after = "placingList";
    sent = [];
    release = null;
    vi.stubGlobal("fetch", vi.fn(answer));
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  const all = (selector: string) => [
    ...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(selector),
  ];
  const one = (part: string) => all(`[part~='${part}']`)[0] as HTMLElement;
  const has = (part: string) => all(`[part~='${part}']`).length > 0;
  const shown = (part: string) => one(part).getBoundingClientRect().height > 0;
  const names = () => all(".skill-row-name").map((name) => name.textContent);

  /** The editor's list in a column `width` wide. */
  async function open(width = 380): Promise<void> {
    const box = document.createElement("div");
    box.style.cssText = `width: ${width}px; height: 600px; display: flex; flex-direction: column`;
    el = document.createElement(where === "chat" ? ELEMENT_TAG : SKILLS_TAG);
    el.setAttribute("data-skill-editor-url", "/editor/");
    el.style.flex = "1 1 auto";
    if (where === "chat") {
      el.setAttribute("placement", "embedded");
      el.setAttribute("data-skills-url", "/catalog/");
    }
    box.append(el);
    document.body.append(box);
    if (where === "chat") {
      (el as AgUiChat).openSkillEditor();
    }
    await expect.poll(() => all(".skill-row, .skill-empty").length).toBeGreaterThan(0);
  }

  async function openSkill(name: string, width?: number): Promise<void> {
    await open(width);
    all(".skill-row-open")[names().indexOf(name)]?.click();
  }

  const press = (part: string) => one(part).click();
  const type = (id: string, text: string) => {
    const field = all(`#${id}`)[0] as HTMLInputElement;
    field.value = text;
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
  };
  const focused = () => (el.shadowRoot as ShadowRoot).activeElement;

  it.each(["list", "scopedList"] as const)(
    "draws nothing new for a server that sends neither key (%s)",
    async (older) => {
      list = older;
      await openSkill("/weekly-report");
      expect(all(".skill-form")).toHaveLength(1);
      expect(all("[part*='skill-share'], [part*='skill-create-scope']")).toEqual([]);
      expect(all(".skill-reach > *").map((each) => each.className)).toEqual([
        "skill-field-label",
        "skill-switch",
        "skill-switch",
        "skill-notice",
      ]);

      press("skill-cancel");
      press("new-skill-button");
      expect(all("input[type='radio']")).toEqual([]);
      write = "createdInDefaultScope";
      press("skill-save");
      await expect.poll(writes).toHaveLength(1);
      expect(writes()[0]?.body).not.toHaveProperty("scope");
    },
  );

  it("asks before it shares, says it is on its way, and reads the list and the menu again", async () => {
    release = () => {};
    await openSkill("/weekly-report");
    expect(one("skill-form").querySelector("[part~='skill-scope-personal']")?.textContent).toBe(
      "Personal",
    );
    expect(one("skill-share").textContent).toBe("Share");
    expect(shown("skill-share-question")).toBe(false);

    press("skill-share");
    expect(writes()).toEqual([]);
    expect(shown("skill-share-question")).toBe(true);
    expect(focused()).toBe(one("skill-share-question"));
    expect(one("skill-share-prompt").textContent).toBe("Share /weekly-report?");
    expect(one("skill-share-who").textContent).toContain("can have the agent repeat");
    expect(one("skill-share-check").textContent).toContain("private details");
    // This skill's flag is off, so the agent does not load it on its own.
    expect(has("skill-share-agent")).toBe(false);

    const before = [reads("/editor/").length, reads("/catalog/").length];
    press("skill-share-agree");
    press("skill-share-agree");
    press("skill-share-cancel");
    expect(one("skill-share-status").textContent).toBe("Sharing...");
    expect(one("skill-share-agree").getAttribute("aria-disabled")).toBe("true");
    expect(shown("skill-share-question")).toBe(true);
    await expect.poll(() => writes().length).toBe(1);
    release?.();
    await expect.poll(() => all(".skill-row").length).toBe(2);
    expect(writes()).toEqual([{ method: "PATCH", url: "/editor/103/", body: { scope: "shared" } }]);
    expect(reads("/editor/").length).toBe((before[0] as number) + 1);
    if (where === "chat") {
      await expect.poll(() => reads("/catalog/").length).toBe((before[1] as number) + 1);
    }
    expect(one("panel-view-status").textContent).toBe("/weekly-report is shared");
  });

  it("takes a skill back, and a skill the caller no longer sees leaves the list", async () => {
    write = "moveLeavesCaller";
    after = "placingListCannotShare";
    await openSkill("/team-handbook");
    expect(one("skill-share").textContent).toBe("Stop sharing");
    press("skill-share");
    expect(one("skill-share-prompt").textContent).toBe("Stop sharing /team-handbook?");
    expect(one("skill-share-who").textContent).toContain(
      "Everyone else loses it, and it returns to the person who made it.",
    );
    expect(has("skill-share-check")).toBe(false);
    press("skill-share-agree");

    await expect.poll(names).toEqual(["/weekly-report"]);
    expect(writes()).toEqual([
      { method: "PATCH", url: "/editor/104/", body: { scope: "personal" } },
    ]);
    expect(one("panel-view-status").textContent).toBe("/team-handbook is no longer shared");
  });

  it.each([
    ["moveNameTaken", "name"],
    ["moveScopeRefused", "scope"],
    ["moveForbidden", "scope"],
  ] as const)("stays on the form with the server's words on %s", async (refusal, at) => {
    write = refusal;
    await openSkill("/weekly-report");
    press("skill-share");
    press("skill-share-agree");

    const { error } = recorded.answers[refusal].body;
    const said = () =>
      all("[part~='editor-error']").filter((line) => line.getBoundingClientRect().height > 0);
    await expect.poll(() => said().map((line) => line.textContent)).toEqual([error]);
    expect(said()[0]?.closest(at === "name" ? "[data-field='name']" : ".skill-reach")).not.toBe(
      null,
    );
    expect(shown("skill-share-question")).toBe(false);
    expect(focused()).toBe(at === "name" ? all("#skill-field-name")[0] : one("skill-share"));
    expect(reads("/editor/")).toHaveLength(1);
    // The fields take changes again.
    expect(all("[inert]")).toEqual([]);
  });

  it("turns the button off while the form holds changes, and says to save first", async () => {
    await openSkill("/weekly-report");
    const button = one("skill-share") as HTMLButtonElement;
    expect([button.disabled, shown("skill-share-unsaved")]).toEqual([false, false]);
    expect(button.hasAttribute("aria-describedby")).toBe(false);
    press("skill-share");
    const body = all("#skill-field-body")[0] as HTMLTextAreaElement;
    body.focus();

    type("skill-field-body", "Something else.");
    expect(focused()).toBe(body);
    expect([button.disabled, shown("skill-share-unsaved")]).toEqual([true, true]);
    expect(one("skill-share-unsaved").textContent).toContain("Save your changes first");
    expect(button.getAttribute("aria-describedby")).toBe(one("skill-share-unsaved").id);
    expect(getComputedStyle(button).opacity).toBe("0.5");
    // A question asked about the saved text does not outlive it.
    expect(shown("skill-share-question")).toBe(false);

    type("skill-field-body", "Collect the tickets.");
    expect([button.disabled, shown("skill-share-unsaved")]).toEqual([false, false]);
    expect(button.hasAttribute("aria-describedby")).toBe(false);
    const flag = all("[part~='skill-switch-input']")[0] as HTMLInputElement;
    flag.click();
    expect(button.disabled).toBe(true);
  });

  it("creates a skill in the scope chosen, the server's default first", async () => {
    await open();
    press("new-skill-button");
    const radios = all("[part~='skill-create-scope-input']") as HTMLInputElement[];
    expect(all("[part~='skill-create-scope']").map((each) => each.textContent)).toEqual([
      "Personal",
      "Company",
    ]);
    expect(radios.map((radio) => radio.checked)).toEqual([true, false]);
    all("[part~='skill-create-scope']")[1]?.click();
    expect(radios.map((radio) => radio.checked)).toEqual([false, true]);

    write = "createScopeInvalid";
    one("skill-save").focus();
    press("skill-save");
    const { error } = recorded.answers.createScopeInvalid.body;
    await expect.poll(() => all(".skill-reach .skill-field-error")[0]?.textContent).toBe(error);
    expect(focused()).toBe(radios[1]);

    write = "createdShared";
    press("skill-save");
    await expect.poll(() => all(".skill-row").length).toBeGreaterThan(0);
    expect(writes().map(({ method, body }) => [method, body?.["scope"]])).toEqual([
      ["POST", "shared"],
      ["POST", "shared"],
    ]);
  });

  it("offers no choice where a create has one scope, and no button where none is named", async () => {
    list = "placingListCannotShare";
    await openSkill("/weekly-report");
    expect(one("skill-form").querySelector("[part~='skill-scope']")?.textContent).toBe("Personal");
    expect(has("skill-share")).toBe(false);
    press("skill-cancel");
    press("new-skill-button");
    expect(all("input[type='radio']")).toEqual([]);
  });

  it.each([380, 240])(
    "keeps the control and its question inside a column of %ipx",
    async (width) => {
      await openSkill("/team-handbook", width);
      press("skill-share");
      const form = one("skill-form").getBoundingClientRect();
      const inside = (selector: string) => {
        const boxes = all(selector).filter((each) => each.getBoundingClientRect().width > 0);
        expect(boxes.length).toBeGreaterThan(0);
        for (const each of boxes) {
          const box = each.getBoundingClientRect();
          expect(box.left, each.outerHTML).toBeGreaterThanOrEqual(form.left - 0.5);
          expect(box.right, each.outerHTML).toBeLessThanOrEqual(form.right + 0.5);
        }
      };
      inside(".skill-share *");
      type("skill-field-body", "Else.");
      inside(".skill-share *");
      press("skill-cancel");
      press("new-skill-button");
      inside(".skill-create-scopes *");
    },
  );
});
