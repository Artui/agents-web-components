import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { EDITOR_URLS, EditorsServer } from "./helpers/editors_server.js";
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
    at.inRow("1", "skill-row-button").click();
    await land("PATCH");
    expect(at.status()).toBe("/weekly-report: No.");
    back(at);
    at.inRow("2", "skill-turn-on").click();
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

/** Take the editor off the page and put it back, as closing and opening its panel does. */
async function reopened(at: MountedEditor): Promise<void> {
  at.el.remove();
  document.body.append(at.el);
  await settleEditor();
}

type Press = (at: MountedEditor) => void;

const row =
  (id: string, part: string): Press =>
  (at) =>
    at.inRow(id, part).click();

/** Open the form or screen of row `id`, then press each of `parts` on it. */
const onScreen =
  (id: string, open: string, ...parts: string[]): Press =>
  (at) => {
    at.inRow(id, open).click();
    for (const part of parts) {
      at.part(part).click();
    }
  };

const create =
  (one: string, fields: Readonly<Record<string, string>>): Press =>
  (at) => {
    at.part(`new-${one}-button`).click();
    for (const [part, value] of Object.entries(fields)) {
      at.part<HTMLInputElement>(part).value = value;
    }
    at.part(`${one}-save`).click();
  };

const WRITES: readonly (readonly [EditorKind, string, string, Press, string])[] = [
  [
    "routines",
    "Save",
    "PUT",
    onScreen("1", "routine-row-button", "routine-save"),
    "Daily digest: No.",
  ],
  ["routines", "Pause", "PATCH", row("2", "routine-toggle"), "Weekly report: No."],
  ["routines", "Run now", "POST", row("2", "routine-run"), "Weekly report: No."],
  [
    "routines",
    "Create",
    "POST",
    create("routine", { "routine-name-input": "written" }),
    "written: No.",
  ],
  ["skills", "Save", "PUT", onScreen("1", "skill-row-button", "skill-save"), "/daily-digest: No."],
  ["skills", "Turn on", "PATCH", row("2", "skill-turn-on"), "/weekly-report: No."],
  [
    "skills",
    "Turn off",
    "PATCH",
    onScreen("1", "skill-row-button", "skill-turn-off"),
    "/daily-digest: No.",
  ],
  [
    "skills",
    "Share",
    "PATCH",
    onScreen("1", "skill-row-button", "skill-share", "skill-share-agree"),
    "/daily-digest: No.",
  ],
  ["skills", "Create", "POST", create("skill", { "skill-name-input": "written" }), "/written: No."],
  ["connectors", "Turn on", "PATCH", row("1", "connector-action"), "GitHub: No."],
  [
    "connectors",
    "Create",
    "POST",
    create("connector", {
      "connector-name-input": "Notion",
      "connector-url-input": "https://mcp.example.com/mcp",
    }),
    "Notion: No.",
  ],
  [
    "connectors",
    "Sign out",
    "DELETE",
    onScreen("1", "connector-row-button", "connector-sign-out"),
    "GitHub: No.",
  ],
  [
    "connectors",
    "Remove",
    "DELETE",
    onScreen("1", "connector-row-button", "connector-remove", "connector-remove-agree"),
    "GitHub: No.",
  ],
];

describe.each(WRITES)("a refused write, %s: %s", (kind, _, method, press, said) => {
  /** Press it, with its answer held and the connector signed in, so that it offers Sign out. */
  async function pressed(): Promise<MountedEditor> {
    server.lists["/c/"] = (server.lists["/c/"] ?? []).map((one) => ({ ...one, authorized: true }));
    if (kind === "connectors" && method === "PATCH") {
      server.lists["/c/"] = server.lists["/c/"].map((one) => ({ ...one, enabled: false }));
    }
    vi.spyOn(window, "open").mockReturnValue(null);
    const at = await mounted(kind);
    refuseLater(method);
    press(at);
    return at;
  }

  it("is said once its view is open again", async () => {
    const at = await pressed();
    await reopened(at);
    await land(method);
    expect(at.status()).toBe(said);
  });

  it("is not said after a reload()", async () => {
    const at = await pressed();
    at.el.reload();
    await settleEditor();
    await land(method);
    expect(at.status()).toBe("");
  });

  it("is not said of a view that is closed", async () => {
    const at = await pressed();
    at.el.remove();
    await land(method);
    expect(at.status()).toBe("");
    document.body.append(at.el);
    await settleEditor();
    expect(at.status()).toBe("");
  });
});

it.each([
  ["routines", "routine", "routine-prompt-input", "Daily digest: No."],
  ["skills", "skill", "skill-body-input", "/daily-digest: No."],
] as const)("is said over the form opened again, %s", async (kind, one, field, said) => {
  const at = await mounted(kind);
  at.inRow("1", `${one}-row-button`).click();
  refuseLater("PUT");
  at.part(`${one}-save`).click();
  await reopened(at);
  at.inRow("1", `${one}-row-button`).click();
  await land("PUT");
  expect(at.part(field).closest("[inert]")).toBeNull();
  expect(at.status()).toBe(said);
});

it.each([
  ["for the same person", "ada", "Daily digest: No."],
  ["for another", "grace", ""],
])("in a chat's panel opened again %s", async (_, user, said) => {
  defineChat();
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("user-key", "ada");
  chat.setAttribute("data-routines-url", EDITOR_URLS.routines);
  document.body.append(chat);
  const at = mountEditor("routines", chat);
  chat.openRoutines();
  await vi.dynamicImportSettled();
  await settleEditor();
  refuseLater("PATCH");
  at.inRow("1", "routine-toggle").click();
  chat.closeRoutines();
  chat.setAttribute("user-key", user);
  await settleEditor();
  chat.openRoutines();
  await settleEditor();
  await land("PATCH");
  expect(at.status()).toBe(said);
});

it("is still said once a chat's new routine form opens by itself over the loading list", async () => {
  defineChat();
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("data-routines-url", EDITOR_URLS.routines);
  const asked = [{ id: "u1", role: "user", content: "Sum up the day" }];
  chat.conversationStore = {
    threadId: () => "t",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(asked as never),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
  document.body.append(chat);
  const at = mountEditor("routines", chat);
  chat.openRoutines();
  await vi.dynamicImportSettled();
  await settleEditor();
  refuseLater("PATCH");
  at.inRow("1", "routine-toggle").click();
  at.part("back-button").click();
  server.held.set("GET", []);
  chat.makeRoutine();
  await settleEditor();
  await land("PATCH");
  expect(at.status()).toBe("Daily digest: No.");
  await land("GET");
  expect(at.part<HTMLTextAreaElement>("routine-prompt-input").value).toBe("Sum up the day");
  expect(at.status()).toBe("Daily digest: No.");
});

it.each([
  ["routines", "routine", "data-routines-url", "openRoutines", "closeRoutines"],
  ["skills", "skill", "data-skill-editor-url", "openSkillEditor", "closeSkillEditor"],
] as const)(
  "leaves the form another person opened as it is, %s",
  async (kind, one, url, open, close) => {
    defineChat();
    const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
    chat.setAttribute("endpoint", "/agent/");
    chat.setAttribute("user-key", "ada");
    chat.setAttribute(url, EDITOR_URLS[kind]);
    document.body.append(chat);
    const at = mountEditor(kind, chat);
    const name = (): HTMLInputElement => at.part<HTMLInputElement>(`${one}-name-input`);
    chat[open]();
    await vi.dynamicImportSettled();
    await settleEditor();
    at.inRow("1", `${one}-row-button`).click();
    name().value = "adas-own";
    server.held.set("PUT", []);
    at.part(`${one}-save`).click();
    chat[close]();
    chat.setAttribute("user-key", "grace");
    await settleEditor();
    chat[open]();
    await settleEditor();
    at.inRow("1", `${one}-row-button`).click();
    name().value = "graces-own";
    await land("PUT");
    expect(name().value).toBe("graces-own");
  },
);

it("is still said once a connector's screen opens by itself over the loading list", async () => {
  defineChat();
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("data-connectors-url", EDITOR_URLS.connectors);
  document.body.append(chat);
  const at = mountEditor("connectors", chat);
  chat.openConnectors("1");
  await vi.dynamicImportSettled();
  await settleEditor();
  refuseLater("PATCH");
  at.part("connector-toggle").click();
  chat.closeConnectors();
  server.held.set("GET", []);
  chat.openConnectors("1");
  await settleEditor();
  await land("PATCH");
  expect(at.status()).toBe("GitHub: No.");
  // The list read on opening, and the one the refusal asks for.
  await land("GET");
  await land("GET");
  expect(at.title()).toBe("GitHub");
  expect(at.status()).toBe("GitHub: No.");
});
