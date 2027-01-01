import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONNECTORS_CHANGED_CUSTOM_NAME,
  CUSTOM_AGENT_EVENT,
  ELEMENT_TAG,
} from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { EDITOR_URLS, EditorsServer } from "./helpers/editors_server.js";
import { type MountedEditor, mountEditor } from "./helpers/mount_editor.js";

const PANELS = [
  {
    kind: "routines",
    title: "Routines",
    first: "Daily digest",
    attribute: "data-routines-url",
    surface: "routines",
    line: "routine-unavailable",
    chunk: "../src/ui/routines/routines_panel.js",
    open: (chat: AgUiChat) => chat.openRoutines(),
    close: (chat: AgUiChat) => chat.closeRoutines(),
  },
  {
    kind: "skills",
    title: "Skills",
    first: "/daily-digest",
    attribute: "data-skill-editor-url",
    surface: "skill-editor",
    line: "skill-unavailable",
    chunk: "../src/ui/skill_editor/skill_editor_panel.js",
    open: (chat: AgUiChat) => chat.openSkillEditor(),
    close: (chat: AgUiChat) => chat.closeSkillEditor(),
  },
  {
    kind: "connectors",
    title: "Connectors",
    first: "GitHub",
    attribute: "data-connectors-url",
    surface: "connectors",
    line: "connector-unavailable",
    chunk: "../src/connectors/connectors_panel.js",
    open: (chat: AgUiChat) => chat.openConnectors(),
    close: (chat: AgUiChat) => chat.closeConnectors(),
  },
] as const;

type Panel = (typeof PANELS)[number];

const DOC = "/agent/capabilities/";
/** Longer than a load takes to say it is under way. */
const MOMENT = 400;
/** Longer than a read may take. */
const TOO_LONG = 61_000;

let server: EditorsServer;

beforeEach(() => {
  vi.useFakeTimers();
  defineChat();
  document.body.replaceChildren();
  server = new EditorsServer();
  server.install();
});

afterEach(() => {
  for (const { chunk } of PANELS) {
    vi.doUnmock(chunk);
  }
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Let what was answered be read and drawn, and a chunk asked for arrive. */
async function settle(): Promise<void> {
  await vi.dynamicImportSettled();
  await vi.advanceTimersByTimeAsync(5);
}

function chatWith(attributes: Record<string, string>): AgUiChat {
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.id = "chat";
  chat.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attributes)) {
    chat.setAttribute(name, value);
  }
  document.body.append(chat);
  return chat;
}

/** The chat with every editor's URL, and what its panel shows. */
function inChat({ kind }: Panel): { chat: AgUiChat; at: MountedEditor } {
  const chat = chatWith(
    Object.fromEntries(PANELS.map((panel) => [panel.attribute, EDITOR_URLS[panel.kind]])),
  );
  return { chat, at: mountEditor(kind, chat) };
}

const panelShown = (chat: AgUiChat): boolean =>
  chat.shadowRoot?.querySelector(".chat")?.hasAttribute("data-panel-view") ?? false;
const view = (at: MountedEditor): HTMLElement => at.part("panel-view");
const back = (at: MountedEditor): HTMLElement =>
  view(at).querySelector(".header-btn--back") as HTMLElement;
const loading = (at: MountedEditor): string | null | undefined =>
  at.part("editor-loading")?.textContent;
const focused = (at: MountedEditor): Element | null =>
  (at.el.shadowRoot as ShadowRoot).activeElement;

describe.each(PANELS)("the $kind panel in a chat", (panel) => {
  it("has its title and Back before its chunk, and says that it loads once that takes a moment", async () => {
    const { chat, at } = inChat(panel);
    server.held.set("GET", []);
    panel.open(chat);
    expect(panelShown(chat)).toBe(true);
    expect(view(at).hidden).toBe(false);
    expect(at.title()).toBe(panel.title);
    expect(back(at).hidden).toBe(false);
    expect(focused(at)).toBe(back(at));
    await settle();
    expect(at.title()).toBe(panel.title);
    expect(loading(at)).toBe("");
    await vi.advanceTimersByTimeAsync(MOMENT);
    expect(loading(at)).toBe(`Loading ${panel.kind}...`);
    expect(at.part("editor-loading").querySelector('[part="spinner"]')).not.toBeNull();
    server.release("GET");
    await settle();
    expect(at.names()[0]).toBe(panel.first);
    expect(loading(at)).toBeUndefined();
    expect(focused(at)).toBe(back(at));
  });

  it("goes back while the list loads, and the late answer does not bring it back", async () => {
    const { chat, at } = inChat(panel);
    server.held.set("GET", []);
    panel.open(chat);
    await settle();
    back(at).click();
    expect(panelShown(chat)).toBe(false);
    server.release("GET");
    await vi.advanceTimersByTimeAsync(MOMENT);
    expect(panelShown(chat)).toBe(false);
    expect(view(at).hidden).toBe(true);
    expect(loading(at)).toBeUndefined();
  });

  it("goes back while its chunk loads, and the late chunk does not bring it back", async () => {
    const { chat, at } = inChat(panel);
    panel.open(chat);
    back(at).click();
    expect(panelShown(chat)).toBe(false);
    expect(focused(at)?.tagName).toBe("TEXTAREA");
    await settle();
    await vi.advanceTimersByTimeAsync(MOMENT);
    expect(panelShown(chat)).toBe(false);
    expect(server.reads(EDITOR_URLS[panel.kind])).toBe(0);
  });

  it("stays while another panel is closed", async () => {
    const { chat, at } = inChat(panel);
    panel.open(chat);
    for (const other of PANELS) {
      if (other !== panel) {
        other.close(chat);
      }
    }
    expect(panelShown(chat)).toBe(true);
    await settle();
    expect(at.names()[0]).toBe(panel.first);
  });

  it("says that the list failed, and Try again reads it until it comes", async () => {
    const { chat, at } = inChat(panel);
    server.refuse.set("GET", 500);
    panel.open(chat);
    await settle();
    expect(at.part(panel.line).textContent).toBe(`${panel.title} could not be loaded.`);
    expect(at.part(panel.line).getAttribute("role")).toBe("alert");
    await retryUntilItComes(panel, at);
    expect(focused(at)).toBe(back(at));
  });

  it("gives up on a list that never comes", async () => {
    const { chat, at } = inChat(panel);
    server.held.set("GET", []);
    panel.open(chat);
    await settle();
    await vi.advanceTimersByTimeAsync(TOO_LONG);
    expect(at.parts(panel.line)).toHaveLength(1);
    expect(loading(at)).toBeUndefined();
    server.held.clear();
    at.part("editor-retry").click();
    await settle();
    expect(at.names()[0]).toBe(panel.first);
  });

  it("says that its chunk failed, and Try again loads it and then the list", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.doMock(panel.chunk, () => {
      throw new Error("chunk missing");
    });
    const { chat, at } = inChat(panel);
    panel.open(chat);
    await settle();
    expect(panelShown(chat)).toBe(true);
    expect(at.title()).toBe(panel.title);
    expect(at.part("editor-unavailable").textContent).toBe(`${panel.title} could not be loaded.`);
    const button = at.part("editor-retry");
    button.focus();
    button.click();
    expect(button.getAttribute("aria-busy")).toBe("true");
    await settle();
    expect(at.part("editor-retry")).toBe(button);
    expect(focused(at)).toBe(button);

    vi.doUnmock(panel.chunk);
    // The same press carries on into the list, whose failure is then the one that is said.
    server.refuse.set("GET", 500);
    button.click();
    await settle();
    expect(at.parts("editor-unavailable")).toHaveLength(0);
    expect(at.parts(panel.line)).toHaveLength(1);
    expect(at.part("editor-retry")).toBe(button);
    await retryUntilItComes(panel, at);
  });

  it("goes back from a chunk that failed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.doMock(panel.chunk, () => {
      throw new Error("chunk missing");
    });
    const { chat, at } = inChat(panel);
    panel.open(chat);
    await settle();
    back(at).click();
    expect(panelShown(chat)).toBe(false);
  });
});

describe.each(PANELS)("the $kind element on its own", (panel) => {
  it("has its title before the list, and says that it loads once that takes a moment", async () => {
    server.held.set("GET", []);
    const at = mountEditor(panel.kind);
    expect(view(at).hidden).toBe(false);
    expect(at.title()).toBe(panel.title);
    // Its first screen has nothing to go back to.
    expect(back(at).hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(MOMENT);
    expect(loading(at)).toBe(`Loading ${panel.kind}...`);
    server.release("GET");
    await settle();
    expect(at.names()[0]).toBe(panel.first);
    expect(loading(at)).toBeUndefined();
    expect(document.activeElement).toBe(document.body);
  });

  it("has its title before the chat's capabilities document, and keeps its loading line into the list", async () => {
    let declare: () => void = () => undefined;
    const lists = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url !== DOC) {
        return lists(url, init);
      }
      await new Promise<void>((resolve) => {
        declare = resolve;
      });
      return Response.json({ contractVersion: 1, surfaces: [panel.surface] });
    });
    chatWith({ "data-capabilities-url": DOC });
    server.held.set("GET", []);
    const at = mountEditor(panel.kind);
    at.el.setAttribute("for", "chat");
    expect(at.title()).toBe(panel.title);
    await vi.advanceTimersByTimeAsync(MOMENT);
    const line = at.part("editor-loading").firstChild;
    expect(line?.textContent).toBe(`Loading ${panel.kind}...`);
    declare();
    await settle();
    expect(at.part("editor-loading").firstChild).toBe(line);
  });

  it("says that the list failed, and Try again reads it until it comes", async () => {
    server.refuse.set("GET", 500);
    const at = mountEditor(panel.kind);
    await settle();
    expect(at.parts(panel.line)).toHaveLength(1);
    await retryUntilItComes(panel, at);
    expect(focused(at)?.textContent).toBe(panel.title);
  });

  it("keeps the failure through a refresh() that fails, and draws the list of one that does not", async () => {
    server.refuse.set("GET", 500);
    const at = mountEditor(panel.kind);
    await settle();
    const line = at.part(panel.line);
    void at.el.refresh();
    await settle();
    expect(at.part(panel.line)).toBe(line);
    server.refuse.clear();
    void at.el.refresh();
    await settle();
    expect(at.parts(panel.line)).toHaveLength(0);
    expect(at.names()[0]).toBe(panel.first);
  });

  it("draws no loading line over the list for a refresh()", async () => {
    const at = mountEditor(panel.kind);
    await settle();
    server.held.set("GET", []);
    void at.el.refresh();
    await vi.advanceTimersByTimeAsync(MOMENT);
    expect(loading(at)).toBeUndefined();
    expect(at.names()[0]).toBe(panel.first);
  });

  it("says it all in the element's own strings", async () => {
    server.held.set("GET", []);
    const at = mountEditor(panel.kind);
    at.el.strings = {
      [`${panel.kind}Loading`]: "Un instant",
      [`${panel.kind}Unavailable`]: "Rien",
      tryAgain: "Encore",
    };
    await vi.advanceTimersByTimeAsync(MOMENT);
    expect(loading(at)).toBe("Un instant");
    await vi.advanceTimersByTimeAsync(TOO_LONG);
    expect(at.part(panel.line).textContent).toBe("Rien");
    expect(at.part("editor-retry").textContent).toBe("Encore");
  });
});

/** Press Try again over a list that fails once more, then over one that comes. */
async function retryUntilItComes({ kind, line, first }: Panel, at: MountedEditor): Promise<void> {
  const url = EDITOR_URLS[kind];
  expect(at.parts("editor-retry")).toHaveLength(1);
  const button = at.part("editor-retry");
  const said = at.part(line);
  const reads = server.reads(url);
  button.focus();
  button.click();
  button.click();
  expect(button.getAttribute("aria-busy")).toBe("true");
  await settle();
  expect(server.reads(url)).toBe(reads + 1);
  // A new line is read out again, and the button keeps focus.
  expect(at.part(line)).not.toBe(said);
  expect(at.parts(line)).toHaveLength(1);
  expect(at.part("editor-retry")).toBe(button);
  expect(button.getAttribute("aria-busy")).toBe("false");
  expect(focused(at)).toBe(button);
  server.refuse.clear();
  button.click();
  await settle();
  expect(at.names()[0]).toBe(first);
  expect(at.parts("editor-retry")).toHaveLength(0);
}

describe("the connectors' list on the way back from another screen", () => {
  it("has its title at once, and says what was done there through the wait", async () => {
    server.lists["/c/"] = (server.lists["/c/"] ?? []).map((row) => ({ ...row, enabled: true }));
    const at = mountEditor("connectors");
    await settle();
    at.inRow("1", "connector-row-button").click();
    server.held.set("GET", []);
    at.part("connector-toggle").click();
    await settle();
    expect(at.title()).toBe("Connectors");
    expect(back(at).hidden).toBe(true);
    const said = at.status();
    expect(said).not.toBe("");
    server.release("GET");
    await settle();
    expect(at.names()[0]).toBe("GitHub");
    expect(at.status()).toBe(said);
  });

  it("opens the connector asked for after a list that failed first", async () => {
    const { chat, at } = inChat(PANELS[2]);
    server.refuse.set("GET", 500);
    chat.openConnectors("2");
    await settle();
    server.refuse.clear();
    expect(at.parts("editor-retry")).toHaveLength(1);
    at.part("editor-retry").click();
    await settle();
    expect(at.title()).toBe("Linear");
  });

  it("stays on the list when a later refresh is the first to have the connector asked for", async () => {
    const { chat, at } = inChat(PANELS[2]);
    chat.openConnectors("9");
    await settle();
    expect(at.title()).toBe("Connectors");
    const rows = server.lists["/c/"] ?? [];
    server.lists["/c/"] = [...rows, { ...rows[0], id: "9", name: "Notion" }];
    // As a run that saved a connector says it, which has an open list read again.
    const detail = { name: CONNECTORS_CHANGED_CUSTOM_NAME, value: null };
    chat.dispatchEvent(new CustomEvent(CUSTOM_AGENT_EVENT, { detail }));
    await settle();
    expect(at.title()).toBe("Connectors");
    expect(at.names()).toContain("Notion");
  });
});
