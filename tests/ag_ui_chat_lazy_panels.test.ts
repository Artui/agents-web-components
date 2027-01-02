import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";

const ROUTINES_URL = "/agent/routines/";
const CONNECTORS_URL = "/agent/connectors/";
const NAMED_AGENTS_URL = "/agent/named-agents/";
const SKILLS_EDITOR_URL = "/agent/skills/editor/";

let requests: string[] = [];

beforeEach(() => {
  defineChat();
  requests = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      requests.push(String(input));
      return new Response("{}", { status: 503 });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("../src/ui/routines/routines_panel.js");
  document.body.replaceChildren();
});

function mount(): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-routines-url", ROUTINES_URL);
  el.setAttribute("data-connectors-url", CONNECTORS_URL);
  el.setAttribute("data-skill-editor-url", SKILLS_EDITOR_URL);
  el.setAttribute("data-named-agents-url", NAMED_AGENTS_URL);
  document.body.appendChild(el);
  return el;
}

async function settle(): Promise<void> {
  await vi.dynamicImportSettled();
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function panelOpen(el: AgUiChat): boolean {
  return el.shadowRoot?.querySelector(".chat")?.hasAttribute("data-panel-view") ?? false;
}

function title(el: AgUiChat): string | null | undefined {
  return el.shadowRoot?.querySelector(".panel-view-title")?.textContent;
}

describe("a panel <ag-ui-chat> loads on first open", () => {
  it("opens at once, and two opens before its chunk lands build one view and ask once", async () => {
    const el = mount();
    el.openRoutines();
    el.openRoutines();
    expect(panelOpen(el)).toBe(true);
    expect(title(el)).toBe("Routines");
    expect(requests).toHaveLength(0);
    await settle();
    expect(panelOpen(el)).toBe(true);
    expect(title(el)).toBe("Routines");
    expect(requests.filter((url) => url.startsWith(ROUTINES_URL))).toHaveLength(1);
  });

  it("comes back to the conversation when its attribute goes before the chunk lands", async () => {
    const el = mount();
    el.openRoutines();
    el.removeAttribute("data-routines-url");
    await settle();
    expect(panelOpen(el)).toBe(false);
  });

  it("opens nothing in an element that left the page before the chunk landed", async () => {
    const el = mount();
    el.openConnectors();
    el.remove();
    await settle();
    expect(panelOpen(el)).toBe(false);
  });

  it("opens nothing when it is closed before the chunk lands", async () => {
    const el = mount();
    el.openRoutines();
    el.closeRoutines();
    await settle();
    expect(panelOpen(el)).toBe(false);
  });

  it("opens the later of two panels asked for while the first was loading", async () => {
    const el = mount();
    el.openRoutines();
    el.openConnectors();
    await settle();
    expect(title(el)).toBe("Connectors");
    el.closeConnectors();
    expect(panelOpen(el)).toBe(false);
  });

  it("warns and says so when the chunk fails, and loads it on the next open", async () => {
    vi.doMock("../src/ui/routines/routines_panel.js", () => {
      throw new Error("chunk missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const el = mount();
    el.openRoutines();
    await settle();
    expect(
      el.shadowRoot?.querySelector('.panel-view [part="editor-unavailable"]')?.textContent,
    ).toBe("Routines could not be loaded.");
    expect(warn).toHaveBeenCalledWith("<ag-ui-chat>: loading a panel failed", expect.any(Error));
    vi.doUnmock("../src/ui/routines/routines_panel.js");
    el.openRoutines();
    await settle();
    expect(title(el)).toBe("Routines");
    warn.mockRestore();
  });

  const PANELS = [
    ["skill editor", "openSkillEditor", "closeSkillEditor"],
    ["routines", "openRoutines", "closeRoutines"],
    ["connectors", "openConnectors", "closeConnectors"],
    ["named agents", "openNamedAgents", "closeNamedAgents"],
  ] as const;

  it.each(PANELS)(
    "opens nothing when the %s is closed before its chunk lands",
    async (_, open, close) => {
      const el = mount();
      el[open]();
      el[close]();
      await settle();
      expect(panelOpen(el)).toBe(false);
    },
  );

  it.each(PANELS)(
    "opens nothing when a new chat starts before the %s chunk lands",
    async (_, open) => {
      const el = mount();
      el[open]();
      el.newChat();
      await settle();
      expect(panelOpen(el)).toBe(false);
    },
  );
});
