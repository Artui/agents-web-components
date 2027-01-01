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

describe.each([
  ["routines", "Pause", "routine-toggle", "1", "PATCH", ["routine-run", "routine-delete"]],
  ["routines", "Run now", "routine-run", "1", "POST", ["routine-toggle", "routine-delete"]],
  ["skills", "Turn on", "skill-turn-on", "2", "PATCH", []],
  ["connectors", "Turn on", "connector-action", "1", "PATCH", []],
] as const)("a row's button, %s: %s", (kind, _, part, id, method, others) => {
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
