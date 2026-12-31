import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROUTINES_CHANGE_EVENT, SKILLS_CHANGE_EVENT } from "../src/constants.js";
import { EditorsServer } from "./helpers/editors_server.js";
import { type MountedEditor, mountEditor, settleEditor } from "./helpers/mount_editor.js";

/** The two editors whose list and forms share a screen, and the parts a person uses in them. */
const KINDS = [
  {
    kind: "routines",
    event: ROUTINES_CHANGE_EVENT,
    one: "routine",
    typedIn: "routine-prompt-input",
    toggle: "routine-toggle",
    toggled: "paused",
    off: "routine-row-paused",
    offAfter: 1,
    saved: "written",
    second: "Weekly report",
    refusedNew: "written: No.",
  },
  {
    kind: "skills",
    event: SKILLS_CHANGE_EVENT,
    one: "skill",
    typedIn: "skill-body-input",
    toggle: "skill-turn-on",
    toggled: "enabled",
    off: "skill-row-off",
    offAfter: 0,
    saved: "/written",
    second: "/weekly-report",
    refusedNew: "/written: No.",
  },
] as const;

let server: EditorsServer;

beforeEach(() => {
  document.body.replaceChildren();
  server = new EditorsServer();
  server.install();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function shownErrors(at: MountedEditor): (string | null)[] {
  return at
    .parts("editor-error")
    .filter((line) => !line.hidden)
    .map((line) => line.textContent);
}

describe.each(KINDS)("an answer that lands late, $kind", (each) => {
  const { kind, one, typedIn } = each;

  async function mounted() {
    const at = mountEditor(kind);
    const heard: unknown[] = [];
    at.el.addEventListener(each.event, (event) => heard.push((event as CustomEvent).detail));
    await settleEditor();
    return { at, heard };
  }

  /** Save a new one, its answer held, and go back to the list before it comes. */
  function saveAndLeave(at: MountedEditor): void {
    server.held.set("POST", []);
    at.part(`new-${one}-button`).click();
    at.part<HTMLInputElement>(`${one}-name-input`).value = "written";
    at.part(`${one}-save`).click();
    at.part("back-button").click();
  }

  /** Open the first row's form and type in it. */
  function typeInFirst(at: MountedEditor): HTMLInputElement {
    at.inRow("1", `${one}-row-button`).click();
    const field = at.part<HTMLInputElement>(typedIn);
    field.value = "typed meanwhile";
    return field;
  }

  it("leaves the form opened since a save, and the list has it on the way back", async () => {
    const { at, heard } = await mounted();
    saveAndLeave(at);
    const field = typeInFirst(at);
    server.release("POST");
    await settleEditor();
    expect(at.part(typedIn)).toBe(field);
    expect(field.value).toBe("typed meanwhile");
    expect(at.status()).toContain("written");
    expect(heard).toEqual([{ id: "9", change: "created" }]);
    at.part("back-button").click();
    expect(at.names()[0]).toBe(each.saved);
    expect(at.names()).toHaveLength(3);
  });

  it("draws a save on the list the person went back to", async () => {
    const { at } = await mounted();
    saveAndLeave(at);
    server.release("POST");
    await settleEditor();
    expect(at.names()[0]).toBe(each.saved);
  });

  it("leaves the form opened since a row's button was pressed", async () => {
    const { at, heard } = await mounted();
    server.held.set("PATCH", []);
    at.inRow("2", each.toggle).click();
    const field = typeInFirst(at);
    server.release("PATCH");
    await settleEditor();
    expect(at.part(typedIn)).toBe(field);
    expect(field.value).toBe("typed meanwhile");
    expect(heard).toEqual([{ id: "2", change: each.toggled }]);
    at.part("back-button").click();
    expect(at.names()[1]).toBe(each.second);
    expect(at.parts(each.off)).toHaveLength(each.offAfter);
  });

  it("says a refused save in the status line, and in no field of the form opened since", async () => {
    const { at, heard } = await mounted();
    server.refuse.set("POST", 403);
    saveAndLeave(at);
    const field = typeInFirst(at);
    server.release("POST");
    await settleEditor();
    expect(at.part(typedIn)).toBe(field);
    expect(shownErrors(at)).toEqual([]);
    expect(at.status()).toBe(each.refusedNew);
    expect(heard).toEqual([]);
  });

  it("says a refused save in the status line of the list", async () => {
    const { at } = await mounted();
    server.refuse.set("POST", 403);
    saveAndLeave(at);
    server.release("POST");
    await settleEditor();
    expect(at.names()).toHaveLength(2);
    expect(at.status()).toBe(each.refusedNew);
  });
});

describe("a refused Turn off", () => {
  async function pressed(): Promise<MountedEditor> {
    const at = mountEditor("skills");
    await settleEditor();
    server.refuse.set("PATCH", 403);
    server.held.set("PATCH", []);
    at.inRow("1", "skill-row-button").click();
    at.part<HTMLTextAreaElement>("skill-body-input").value = "typed";
    at.part("skill-turn-off").click();
    return at;
  }

  it("stays on the form, which says why and keeps what was typed", async () => {
    const at = await pressed();
    const field = at.part<HTMLTextAreaElement>("skill-body-input");
    server.release("PATCH");
    await settleEditor();
    expect(at.part("skill-body-input")).toBe(field);
    expect(field.value).toBe("typed");
    expect(shownErrors(at)).toEqual(["No."]);
  });

  it("leaves a form opened since alone, as a refused Turn on does", async () => {
    const at = await pressed();
    at.part("back-button").click();
    at.inRow("2", "skill-turn-on").click();
    at.part("new-skill-button").click();
    const field = at.part("skill-body-input");
    for (const name of ["daily-digest", "weekly-report"]) {
      server.release("PATCH");
      await settleEditor();
      expect(at.part("skill-body-input")).toBe(field);
      expect(shownErrors(at)).toEqual([]);
      expect(at.status()).toBe(`/${name}: No.`);
    }
  });

  it("is said in the status line once the person went back", async () => {
    const at = await pressed();
    at.part("back-button").click();
    server.release("PATCH");
    await settleEditor();
    expect(at.names()).toHaveLength(2);
    expect(at.status()).toBe("/daily-digest: No.");
  });
});
