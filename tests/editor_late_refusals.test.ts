import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorsServer } from "./helpers/editors_server.js";
import {
  type EditorKind,
  type MountedEditor,
  mountEditor,
  settleEditor,
} from "./helpers/mount_editor.js";

let server: EditorsServer;

beforeEach(() => {
  document.body.replaceChildren();
  server = new EditorsServer();
  server.install();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function mounted(kind: EditorKind, strings?: object): Promise<MountedEditor> {
  const at = mountEditor(kind);
  if (strings !== undefined) {
    at.el.strings = strings;
  }
  await settleEditor();
  return at;
}

/** Refuse the next write of `method`, holding its answer. */
function refuseLater(method: string): void {
  server.refuse.set(method, 403);
  server.held.set(method, []);
}

async function land(method: string): Promise<void> {
  server.release(method);
  await settleEditor();
}

function back(at: MountedEditor): void {
  at.part("back-button").click();
}

describe("a refused routine write that lands late", () => {
  const save = (at: MountedEditor, name: string): void => {
    at.part("new-routine-button").click();
    at.part<HTMLInputElement>("routine-name-input").value = name;
    at.part("routine-save").click();
  };

  it("names the new routine whose form was left", async () => {
    const at = await mounted("routines");
    refuseLater("POST");
    save(at, " written ");
    back(at);
    at.inRow("1", "routine-row-button").click();
    await land("POST");
    expect(at.status()).toBe("written: No.");
  });

  it("calls a new routine with no name by the form's title", async () => {
    const at = await mounted("routines");
    refuseLater("POST");
    save(at, "  ");
    back(at);
    await land("POST");
    expect(at.status()).toBe("New routine: No.");
  });

  it("names the stored routine, in the host's words", async () => {
    const at = await mounted("routines", { routineRefusedElsewhere: "{reason} ({name})" });
    refuseLater("PUT");
    at.inRow("1", "routine-row-button").click();
    at.part<HTMLInputElement>("routine-name-input").value = "Renamed";
    at.part("routine-save").click();
    back(at);
    await land("PUT");
    expect(at.status()).toBe("No. (Daily digest)");
  });

  it("names the row whose delete is answered over a form, and has it on the row too", async () => {
    const at = await mounted("routines");
    refuseLater("DELETE");
    at.inRow("2", "routine-delete").click();
    at.inRow("2", "routine-delete-agree").click();
    at.inRow("1", "routine-row-button").click();
    await land("DELETE");
    expect(at.status()).toBe("Weekly report: No.");
    back(at);
    expect(at.inRow("2", "routine-delete-status").textContent).toBe("No.");
  });

  it.each([
    ["PATCH", "routine-toggle"],
    ["POST", "routine-run"],
  ])("names the row whose %s is answered over a form", async (method, button) => {
    const at = await mounted("routines");
    refuseLater(method);
    at.inRow("2", button).click();
    at.inRow("1", "routine-row-button").click();
    await land(method);
    expect(at.status()).toBe("Weekly report: No.");
  });

  it("names a routine whose row a newer list no longer has", async () => {
    const at = await mounted("routines");
    refuseLater("PATCH");
    at.inRow("2", "routine-toggle").click();
    server.lists["/r/"] = (server.lists["/r/"] ?? []).slice(0, 1);
    await at.el.refresh();
    await land("PATCH");
    expect(at.status()).toBe("Weekly report: No.");
  });

  it.each([
    ["PATCH", "routine-toggle"],
    ["POST", "routine-run"],
  ])("keeps today's words for a %s whose row is on screen", async (method, button) => {
    const at = await mounted("routines");
    refuseLater(method);
    at.inRow("2", button).click();
    at.inRow("1", "routine-row-button").click();
    back(at);
    await land(method);
    expect(at.status()).toBe("No.");
  });
});

describe("a refused skill write that lands late", () => {
  const save = (at: MountedEditor, name: string): void => {
    at.part("new-skill-button").click();
    at.part<HTMLInputElement>("skill-name-input").value = name;
    at.part("skill-save").click();
  };

  it("names the new skill whose form was left", async () => {
    const at = await mounted("skills");
    refuseLater("POST");
    save(at, "written");
    back(at);
    at.inRow("1", "skill-row-button").click();
    await land("POST");
    expect(at.status()).toBe("/written: No.");
  });

  it("says a new skill with no name is the new one, in the host's words", async () => {
    const at = await mounted("skills", { newSkillRefusedElsewhere: "Unsaved: {reason}" });
    refuseLater("POST");
    save(at, " ");
    back(at);
    await land("POST");
    expect(at.status()).toBe("Unsaved: No.");
  });

  it("has its own words for that by default", async () => {
    const at = await mounted("skills");
    refuseLater("POST");
    save(at, "");
    back(at);
    await land("POST");
    expect(at.status()).toBe("New skill: No.");
  });

  it("names the stored skill by the name it was saved under, in the host's words", async () => {
    const at = await mounted("skills", { skillRefusedElsewhere: "{reason} ({name})" });
    refuseLater("PUT");
    at.inRow("1", "skill-row-button").click();
    at.part<HTMLInputElement>("skill-name-input").value = "";
    at.part("skill-save").click();
    back(at);
    await land("PUT");
    expect(at.status()).toBe("No. (daily-digest)");
  });

  it("names the row whose Turn on is answered over a form, and not while the list shows", async () => {
    const at = await mounted("skills");
    refuseLater("PATCH");
    at.inRow("2", "skill-turn-on").click();
    at.inRow("2", "skill-turn-on").click();
    at.inRow("1", "skill-row-button").click();
    await land("PATCH");
    expect(at.status()).toBe("/weekly-report: No.");
    back(at);
    await land("PATCH");
    expect(at.status()).toBe("No.");
  });

  it("names the skill whose Share was left", async () => {
    const at = await mounted("skills");
    refuseLater("PATCH");
    at.inRow("1", "skill-row-button").click();
    at.part("skill-share").click();
    at.part("skill-share-agree").click();
    back(at);
    await land("PATCH");
    expect(at.status()).toBe("/daily-digest: No.");
  });
});
