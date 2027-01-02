import { afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type * as Bundle from "../../src/bundle.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";

// Its own file: the page keeps every module it loaded for the rest of a file,
// so a panel another test opened would read here as loaded before its trigger.

let bundle: typeof Bundle;

beforeAll(async () => {
  const dir = inject("vendoredDir");
  // Dynamic, because the files do not exist until the global setup built them.
  bundle = (await import(
    /* @vite-ignore */ `/${dir}/agents-web-components.bundle.js`
  )) as typeof Bundle;
  bundle.defineChat();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** Each panel's chunk, by the module it starts from, with the call that opens it. */
const PANELS = [
  ["routines_panel", (el: AgUiChat) => el.openRoutines()],
  ["skill_editor_panel", (el: AgUiChat) => el.openSkillEditor()],
  ["connectors_panel", (el: AgUiChat) => el.openConnectors()],
  ["named_agents_panel", (el: AgUiChat) => el.openNamedAgents()],
  ["how_it_works_panel", (el: AgUiChat) => el.openHowItWorks()],
] as const;

/** The panel chunks the page has fetched so far. */
function fetched(): string[] {
  const names = performance.getEntriesByType("resource").map(({ name }) => name);
  return PANELS.map(([chunk]) => chunk).filter((chunk) =>
    names.some((name) => name.includes(`/agents-web-components.chunks/${chunk}-`)),
  );
}

function mount(): AgUiChat {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ routines: [], skills: [], connectors: [], agents: [] })),
  );
  const el = document.createElement("ag-ui-chat") as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-routines-url", "/agent/routines/");
  el.setAttribute("data-skill-editor-url", "/agent/skills/editor/");
  el.setAttribute("data-connectors-url", "/agent/connectors/");
  el.setAttribute("data-named-agents-url", "/agent/named-agents/");
  el.setAttribute("data-welcome", "card");
  document.body.appendChild(el);
  return el;
}

describe("the vendored chat's panels", () => {
  it("fetch no panel's chunk until it is opened, and each one when it is", async () => {
    // First, while nothing is loaded: without its URL a panel has nothing to fetch a chunk for.
    const without = mount();
    without.removeAttribute("data-named-agents-url");
    without.openNamedAgents();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetched()).toEqual([]);
    without.remove();
    const el = mount();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetched()).toEqual([]);
    const opened: string[] = [];
    for (const [chunk, open] of PANELS) {
      open(el);
      opened.push(chunk);
      await expect.poll(fetched).toEqual(opened);
      await expect
        .poll(() => el.shadowRoot?.querySelector(".chat")?.hasAttribute("data-panel-view"))
        .toBe(true);
    }
  });

  it("styles the routines' empty list as it did when the sheet was one string", async () => {
    // The routines draw their empty list with the skill editor's rules, so
    // loading the routines alone has to bring those too (a fresh element
    // whose skill editor never loaded).
    const el = mount();
    el.openRoutines();
    await expect
      .poll(() => el.shadowRoot?.querySelector<HTMLElement>("[part='routine-empty']"))
      .toBeTruthy();
    const node = el.shadowRoot?.querySelector<HTMLElement>("[part='routine-empty']");
    const style = getComputedStyle(node as HTMLElement);
    expect([style.display, style.textAlign, style.paddingTop, style.flexDirection]).toEqual([
      "flex",
      "center",
      "32px",
      "column",
    ]);
  });
});
