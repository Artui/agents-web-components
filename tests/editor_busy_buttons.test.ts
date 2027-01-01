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
  vi.spyOn(window, "open").mockReturnValue(null);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mounted(kind: EditorKind): Promise<MountedEditor> {
  const at = mountEditor(kind);
  await settleEditor();
  return at;
}

/** Hold the answers to `method`, refused once they come. */
function refuseLater(method: string): void {
  server.refuse.set(method, 403);
  server.held.set(method, []);
}

async function land(method: string): Promise<void> {
  server.release(method);
  await settleEditor();
}

function sent(method: string): number {
  return server.seen.filter((one) => one.startsWith(`${method} `) && !one.endsWith("/test/"))
    .length;
}

/** What a button shows: `busy` with its spinner, `waits` for another, or `free`. */
function look(button: HTMLElement): string {
  const busy = button.getAttribute("aria-busy") === "true";
  expect(button.querySelector('[part="spinner"]') !== null).toBe(busy);
  const off = button.getAttribute("aria-disabled") === "true";
  return busy && off ? "busy" : off ? "waits" : "free";
}

function focused(at: MountedEditor): Element | null {
  return (at.el.shadowRoot as ShadowRoot).activeElement;
}

/** Whether a field takes no edit, and says so to the page's CSS. */
function held(field: HTMLElement): boolean {
  const box = field.closest("[inert]");
  expect(box?.matches('[part~="editor-held"]') ?? false).toBe(box !== null);
  return box !== null;
}

describe.each([
  ["routines", "routine", "routine-prompt-input"],
  ["skills", "skill", "skill-body-input"],
  ["connectors", "connector", "connector-url-input"],
] as const)("the form of a new one, %s", (kind, one, other) => {
  async function pressed() {
    const at = await mounted(kind);
    at.part(`new-${one}-button`).click();
    const name = at.part<HTMLInputElement>(`${one}-name-input`);
    name.value = "written";
    const field = at.part<HTMLInputElement>(other);
    field.value = "https://mcp.example.com/mcp";
    name.focus();
    refuseLater("POST");
    const save = at.part(`${one}-save`);
    save.click();
    return { at, field, save };
  }

  it("is sent once however often it is pressed, and busy until the answer", async () => {
    const { at, save } = await pressed();
    save.click();
    await settleEditor();
    expect(sent("POST")).toBe(1);
    expect(look(save)).toBe("busy");
    expect(focused(at)).toBe(save);
  });

  it("takes no edit until a refusal, which keeps what was typed and lets it be sent again", async () => {
    const { at, field, save } = await pressed();
    expect(held(field)).toBe(true);
    await land("POST");
    expect(at.part(other)).toBe(field);
    expect(held(field)).toBe(false);
    expect(field.value).toBe("https://mcp.example.com/mcp");
    expect(look(save)).toBe("free");
    save.click();
    await settleEditor();
    expect(sent("POST")).toBe(2);
  });
});

it("moves the focus to Save when Enter sends the form, so that holding the field drops none", async () => {
  const at = await mounted("skills");
  at.inRow("1", "skill-row-button").click();
  server.held.set("PUT", []);
  at.part("skill-name-input").focus();
  at.part<HTMLFormElement>("skill-form").requestSubmit();
  expect(focused(at)).toBe(at.part("skill-save"));
  at.part<HTMLFormElement>("skill-form").requestSubmit();
  await settleEditor();
  expect(sent("PUT")).toBe(1);
});

const LOST_ROUTINE = "The routine could not be saved.";
const LOST_SKILL = "The skill could not be saved.";
const LOST_CONNECTOR = "Could not save. Try again.";

describe.each([
  [
    "routines",
    "Pause",
    "routine-toggle",
    "1",
    "PATCH",
    ["routine-run", "routine-delete"],
    LOST_ROUTINE,
    "Daily digest",
  ],
  [
    "routines",
    "Run now",
    "routine-run",
    "1",
    "POST",
    ["routine-toggle", "routine-delete"],
    LOST_ROUTINE,
    "Daily digest",
  ],
  ["skills", "Turn on", "skill-turn-on", "2", "PATCH", [], LOST_SKILL, "/weekly-report"],
  ["connectors", "Turn on", "connector-action", "1", "PATCH", [], LOST_CONNECTOR, "GitHub"],
] as const)("a row's button, %s: %s", (kind, _, part, id, method, others, lost, named) => {
  const looks = (at: MountedEditor) => [part, ...others].map((name) => look(at.inRow(id, name)));
  const working = ["busy", ...others.map(() => "waits")];
  const free = ["free", ...others.map(() => "free")];

  it("is busy until the answer, with the focus, and the row sends nothing else", async () => {
    const at = await mounted(kind);
    refuseLater(method);
    const label = at.inRow(id, part).textContent;
    at.inRow(id, part).focus();
    at.inRow(id, part).click();
    expect(looks(at)).toEqual(working);
    expect(at.inRow(id, part).textContent).toBe(label);
    expect(focused(at)).toBe(at.inRow(id, part));
    const before = server.seen.length;
    for (const name of [part, ...others]) {
      at.inRow(id, name).click();
    }
    await settleEditor();
    expect(server.seen).toHaveLength(before);
    expect(at.parts("routine-delete-question")).toHaveLength(0);
    await land(method);
    expect(looks(at)).toEqual(free);
    expect(focused(at)).toBe(at.inRow(id, part));
    expect(at.status()).toBe("No.");
    at.inRow(id, part).click();
    await settleEditor();
    expect(sent(method)).toBe(2);
  });

  it("stays busy through a refresh, and is free in the list read after a reload", async () => {
    const at = await mounted(kind);
    refuseLater(method);
    at.inRow(id, part).click();
    await at.el.refresh();
    expect(looks(at)).toEqual(working);
    at.el.reload();
    await settleEditor();
    expect(looks(at)).toEqual(free);
    at.inRow(id, part).click();
    await land(method);
    // The answer from before the reload frees nothing of the press since.
    expect(looks(at)).toEqual(working);
  });

  it("is still busy after the editor was closed, and sends nothing twice", async () => {
    const at = await mounted(kind);
    server.held.set(method, []);
    const before = server.lists[EDITOR_URLS[kind]] as Record<string, unknown>[];
    at.inRow(id, part).click();
    // The list is read again while the server has yet to keep the write.
    server.lists[EDITOR_URLS[kind]] = before;
    await reopened(at);
    expect(looks(at)).toEqual(working);
    at.inRow(id, part).click();
    await settleEditor();
    expect(sent(method)).toBe(1);
    const reads = server.reads(EDITOR_URLS[kind]);
    await land(method);
    expect(server.reads(EDITOR_URLS[kind])).toBe(reads + 1);
    expect(at.parts(part).filter((button) => look(button) !== "free")).toEqual([]);
  });

  it("is free again when the connection fails, closed meanwhile or not", async () => {
    const at = await mounted(kind);
    server.refuse.set(method, 0);
    at.inRow(id, part).click();
    await settleEditor();
    expect(looks(at)).toEqual(free);
    expect(at.status()).toBe(lost);
    server.held.set(method, []);
    at.inRow(id, part).click();
    await reopened(at);
    expect(looks(at)).toEqual(working);
    expect(at.status()).toBe("");
    await land(method);
    expect(looks(at)).toEqual(free);
    expect(at.status()).toBe(`${named}: ${lost}`);
  });

  it("is still busy once the host sets strings, and sends nothing twice", async () => {
    const at = await mounted(kind);
    server.held.set(method, []);
    const before = server.lists[EDITOR_URLS[kind]] as Record<string, unknown>[];
    at.inRow(id, part).click();
    // The list is read again while the server has yet to keep the write.
    server.lists[EDITOR_URLS[kind]] = before;
    at.el.strings = {};
    await settleEditor();
    expect(looks(at)).toEqual(working);
    at.inRow(id, part).click();
    await settleEditor();
    expect(sent(method)).toBe(1);
  });
});

/** Take the editor off the page and put it back, as closing and opening its panel does. */
async function reopened(at: MountedEditor): Promise<void> {
  at.el.remove();
  document.body.append(at.el);
  await settleEditor();
}

describe.each([
  ["routines", "routine", "routine-prompt-input"],
  ["skills", "skill", "skill-body-input"],
] as const)("the form of a stored one, left while it is written, %s", (kind, one, other) => {
  const bodies = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === "PUT")
      .map(([, init]) => JSON.parse(init?.body as string));

  async function saving(): Promise<MountedEditor> {
    const at = await mounted(kind);
    at.inRow("1", `${one}-row-button`).click();
    server.held.set("PUT", []);
    at.part<HTMLTextAreaElement>(other).value = "typed";
    at.part(`${one}-save`).click();
    return at;
  }

  it.each([
    ["with Back", async (at: MountedEditor) => at.part("back-button").click()],
    ["with a close", reopened],
  ])("%s, is held when it is opened again, then shows what was saved", async (_, leave) => {
    const at = await saving();
    await leave(at);
    expect(at.title()).not.toContain("Edit");
    at.inRow("1", `${one}-row-button`).click();
    expect(held(at.part(other))).toBe(true);
    expect(look(at.part(`${one}-save`))).toBe("busy");
    at.part(`${one}-save`).click();
    await settleEditor();
    expect(sent("PUT")).toBe(1);
    await land("PUT");
    expect(held(at.part(other))).toBe(false);
    expect(at.part<HTMLTextAreaElement>(other).value).toBe("typed");
    at.part(`${one}-save`).click();
    await settleEditor();
    expect(bodies()[1]).toEqual(bodies()[0]);
  });

  it("is free again when the connection fails", async () => {
    const at = await mounted(kind);
    at.inRow("1", `${one}-row-button`).click();
    server.refuse.set("PUT", 0);
    at.part(`${one}-save`).click();
    expect(held(at.part(other))).toBe(true);
    await settleEditor();
    expect(held(at.part(other))).toBe(false);
    expect(look(at.part(`${one}-save`))).toBe("free");
  });
});

it("keeps a routine paused when it is saved from a form opened before the answer", async () => {
  const at = await mounted("routines");
  server.held.set("PATCH", []);
  at.inRow("1", "routine-toggle").click();
  at.inRow("1", "routine-row-button").click();
  await land("PATCH");
  at.part("routine-save").click();
  await settleEditor();
  expect(server.lists["/r/"]?.find((row) => row["id"] === "1")?.["enabled"]).toBe(false);
});

it("is still busy in a chat's panel opened again, and free there for another person", async () => {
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
  server.held.set("PATCH", []);
  at.inRow("1", "routine-toggle").click();
  at.part("back-button").click();
  chat.openRoutines();
  await settleEditor();
  expect(look(at.inRow("1", "routine-toggle"))).toBe("busy");
  chat.setAttribute("user-key", "grace");
  await settleEditor();
  chat.openRoutines();
  await settleEditor();
  expect(look(at.inRow("1", "routine-toggle"))).toBe("free");
});

it("leaves the form of another one as it is when the answer comes", async () => {
  for (const [kind, one, id] of [
    ["routines", "routine", "2"],
    ["skills", "skill", "1"],
  ] as const) {
    const at = await mounted(kind);
    server.held.set("PATCH", []);
    at.inRow(
      kind === "skills" ? "2" : "1",
      kind === "skills" ? "skill-turn-on" : "routine-toggle",
    ).click();
    await reopened(at);
    at.inRow(id, `${one}-row-button`).click();
    const field = at.part(`${one}-name-input`);
    await land("PATCH");
    expect(at.part(`${one}-name-input`)).toBe(field);
    at.el.remove();
  }
});

it("takes the line of a refused Delete away in the list opened since", async () => {
  const at = await mounted("routines");
  refuseLater("DELETE");
  at.inRow("1", "routine-delete").click();
  at.part("routine-delete-agree").click();
  await reopened(at);
  const line = () => at.parts("routine-delete-status").map((one) => one.textContent);
  expect(line()).toEqual(["Deleting..."]);
  await land("DELETE");
  expect(line()).toEqual([]);
  expect(at.status()).toBe("Daily digest: No.");
  expect(look(at.inRow("1", "routine-delete"))).toBe("free");
});

it.each([
  ["routines", "routine-delete", "routine-delete-agree", "routine-delete-question"],
  ["connectors", "connector-remove", "connector-remove-agree", "connector-remove-question"],
] as const)("keeps an answered question open on Escape, %s", async (kind, ask, agree, question) => {
  const at = await mounted(kind);
  if (kind === "connectors") {
    at.inRow("1", "connector-row-button").click();
  }
  const pressEscape = () =>
    at.part(question).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const open = () => at.parts(question).some((one) => !one.hidden);
  at.part(ask).click();
  pressEscape();
  expect(open()).toBe(false);
  refuseLater("DELETE");
  at.part(ask).click();
  at.part(agree).click();
  pressEscape();
  expect(open()).toBe(true);
  await land("DELETE");
  expect(open()).toBe(false);
});

it("gives a skill's form opened while the skill is moved back to the list, read again", async () => {
  const at = await mounted("skills");
  at.inRow("1", "skill-row-button").click();
  server.held.set("PATCH", []);
  at.part("skill-share").click();
  at.part("skill-share-agree").click();
  at.part("back-button").click();
  at.inRow("1", "skill-row-button").click();
  expect(look(at.part("skill-save"))).toBe("waits");
  // Its own Share has nothing to say of the move, so it is held with the rest.
  expect(held(at.part("skill-share"))).toBe(true);
  await land("PATCH");
  expect(at.title()).toBe("Skills");
});

it("draws a skill's form opened after a close, while the skill is moved, with what was saved", async () => {
  const at = await mounted("skills");
  at.inRow("1", "skill-row-button").click();
  server.held.set("PATCH", []);
  const before = server.lists["/s/"] as Record<string, unknown>[];
  at.part("skill-share").click();
  at.part("skill-share-agree").click();
  // The list is read again while the server has yet to keep the move.
  server.lists["/s/"] = before;
  await reopened(at);
  at.inRow("1", "skill-row-button").click();
  expect(at.parts("skill-share")).toHaveLength(1);
  await land("PATCH");
  expect(at.title()).toBe("Edit skill");
  expect(at.parts("skill-share")).toHaveLength(0);
  expect(held(at.part("skill-body-input"))).toBe(false);
});

it("has a connector's screen busy though its list changed behind it", async () => {
  const at = await mounted("connectors");
  at.inRow("1", "connector-row-button").click();
  server.held.set("PATCH", []);
  at.part("connector-toggle").click();
  at.part("back-button").click();
  await settleEditor();
  at.inRow("1", "connector-row-button").click();
  expect(look(at.part("connector-toggle"))).toBe("busy");
  await land("PATCH");
  expect(look(at.part("connector-toggle"))).toBe("free");
  at.part("connector-toggle").click();
  expect(look(at.part("connector-toggle"))).toBe("busy");
});

it("leaves another row's buttons free", async () => {
  const at = await mounted("routines");
  server.held.set("PATCH", []);
  at.inRow("1", "routine-toggle").click();
  expect(look(at.inRow("2", "routine-toggle"))).toBe("free");
  at.inRow("2", "routine-toggle").click();
  await settleEditor();
  expect(sent("PATCH")).toBe(2);
});

it("holds an open question's Delete, and not its Cancel, while the routine is paused", async () => {
  const at = await mounted("routines");
  server.held.set("PATCH", []);
  at.inRow("1", "routine-delete").click();
  at.inRow("1", "routine-toggle").click();
  expect(look(at.part("routine-delete-agree"))).toBe("waits");
  at.part("routine-delete-agree").click();
  await settleEditor();
  expect(sent("DELETE")).toBe(0);
  expect(look(at.part("routine-delete-cancel"))).toBe("free");
  at.part("routine-delete-cancel").click();
  expect(at.parts("routine-delete-question")).toHaveLength(0);
});

it("lets another routine's Delete be asked while one is being paused under its question", async () => {
  const at = await mounted("routines");
  server.held.set("PATCH", []);
  at.inRow("1", "routine-delete").click();
  at.inRow("1", "routine-toggle").click();
  at.inRow("2", "routine-delete").click();
  expect(at.inRow("2", "routine-delete-question")).not.toBeNull();
});

it("holds a routine's form opened while the routine is paused, and its row while it is saved", async () => {
  const at = await mounted("routines");
  refuseLater("PATCH");
  at.inRow("1", "routine-toggle").click();
  at.inRow("1", "routine-row-button").click();
  const save = at.part("routine-save");
  expect([look(save), held(at.part("routine-prompt-input"))]).toEqual(["waits", true]);
  save.click();
  await land("PATCH");
  expect(sent("PUT")).toBe(0);
  expect([look(save), held(at.part("routine-prompt-input"))]).toEqual(["free", false]);

  refuseLater("PUT");
  save.click();
  at.part("back-button").click();
  const looks = () =>
    ["routine-toggle", "routine-run", "routine-delete"].map((name) => look(at.inRow("1", name)));
  expect(looks()).toEqual(["waits", "waits", "waits"]);
  await land("PUT");
  expect(looks()).toEqual(["free", "free", "free"]);
});

describe("the buttons of a stored skill's form", () => {
  const PRESSES = {
    save: (at: MountedEditor) => at.part("skill-save").click(),
    turnOff: (at: MountedEditor) => at.part("skill-turn-off").click(),
    share: (at: MountedEditor) => {
      at.part("skill-share").click();
      at.part("skill-share-agree").click();
    },
  };

  async function opened(): Promise<MountedEditor> {
    const at = await mounted("skills");
    at.inRow("1", "skill-row-button").click();
    return at;
  }

  const looks = (at: MountedEditor) => [
    look(at.part("skill-save")),
    look(at.part("skill-turn-off")),
  ];

  it.each([
    ["Save", "save", "PUT", ["busy", "waits"], true],
    ["Turn off", "turnOff", "PATCH", ["waits", "busy"], true],
    // Its own question says that it is sent, so it is not held with the fields.
    ["Share", "share", "PATCH", ["waits", "waits"], false],
  ] as const)("send one write at a time, %s", async (_, by, method, working, held) => {
    const at = await opened();
    refuseLater(method);
    PRESSES[by](at);
    expect(looks(at)).toEqual(working);
    expect(at.part("skill-share").closest("[inert]") !== null).toBe(held);
    at.part("skill-save").click();
    at.part("skill-turn-off").click();
    await settleEditor();
    expect(sent("PUT") + sent("PATCH")).toBe(1);
    await land(method);
    expect(looks(at)).toEqual(["free", "free"]);
    expect(at.part("skill-share").closest("[inert]")).toBeNull();
    PRESSES[by](at);
    await settleEditor();
    expect(sent(method)).toBe(2);
  });

  it("leave Turn off off after a refused save of edits, which are still unsaved", async () => {
    const at = await opened();
    refuseLater("PUT");
    const body = at.part<HTMLTextAreaElement>("skill-body-input");
    body.value = "typed";
    body.dispatchEvent(new Event("input", { bubbles: true }));
    at.part("skill-save").click();
    await land("PUT");
    expect(at.part<HTMLButtonElement>("skill-turn-off").disabled).toBe(true);
    expect(body.value).toBe("typed");
  });
});
