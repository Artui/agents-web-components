import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { AgUiAgents } from "../../src/agents/ag_ui_agents.js";
import { defineAgents } from "../../src/agents/define_agents.js";
import { AGENTS_TAG, ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/**
 * The capabilities answer is applied by a remount, and removing an element
 * drops its focus: what a person types, and where, has to come through it.
 */

const DOC = "/agent/capabilities/";

/** The capabilities requests not answered yet, oldest first. */
let waiting: (() => void)[];

beforeAll(async () => {
  defineChat();
  defineAgents();
  await page.viewport(1280, 800);
});

beforeEach(() => {
  waiting = [];
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === DOC) {
      await new Promise<void>((resolve) => waiting.push(resolve));
      return Response.json({ contractVersion: 1, surfaces: ["routines"] });
    }
    return Response.json(url === "/agents/" ? { agents: [entry("desk"), entry("board")] } : {});
  });
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function entry(id: string) {
  return {
    id,
    name: id,
    description: "",
    endpoint: `/${id}/`,
    // Only the second agent says what it serves.
    capabilities_url: id === "board" ? DOC : null,
    routines_url: "/agent/routines/",
  };
}

function create(attributes: Record<string, string> = {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  for (const [name, value] of Object.entries({
    endpoint: "/agent/",
    "data-start-open": "",
    "data-attachments-url": "/agent/attachments/",
    "data-routines-url": "/agent/routines/",
    ...attributes,
  })) {
    el.setAttribute(name, value);
  }
  return el;
}

const root = (el: AgUiChat) => el.shadowRoot as ShadowRoot;
const composer = (el: AgUiChat) => root(el).querySelector("textarea") as HTMLTextAreaElement;
const header = (el: AgUiChat) => root(el).querySelector(".header") as HTMLElement;

/** What has focus, by name: on the page, then inside the chat. */
const focus = (el: AgUiChat) => [
  document.activeElement?.localName,
  root(el).activeElement?.localName,
];

/** A chat on the page whose capabilities are asked for and not answered. */
async function mount(attributes: Record<string, string> = {}): Promise<AgUiChat> {
  const el = create({ "data-capabilities-url": DOC, ...attributes });
  document.body.append(el);
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  return el;
}

/** Answer, and wait for the remount, which builds the header again. */
async function answer(el: AgUiChat): Promise<void> {
  const built = header(el);
  waiting.shift()?.();
  await vi.waitFor(() => expect(header(el)).not.toBe(built));
}

/** A field on the page, outside the chat, holding focus. */
function pageField(): HTMLInputElement {
  const field = document.createElement("input");
  document.body.prepend(field);
  field.focus();
  return field;
}

describe("the composer when the capabilities answer arrives", () => {
  it("keeps focus, the draft and the selection, so typing goes on where it was", async () => {
    const el = await mount();
    el.focusComposer();
    await userEvent.keyboard("ask about sales");
    composer(el).setSelectionRange(4, 9, "backward");
    await answer(el);
    expect(focus(el)).toEqual([ELEMENT_TAG, "textarea"]);
    const { value, selectionStart, selectionEnd, selectionDirection } = composer(el);
    expect([value, selectionStart, selectionEnd, selectionDirection]).toEqual([
      "ask about sales",
      4,
      9,
      "backward",
    ]);
    await userEvent.keyboard("for");
    expect(el.draft).toBe("ask for sales");
  });

  it("keeps a long draft scrolled to where it was", async () => {
    const el = await mount();
    el.draft = Array.from({ length: 60 }, (_, line) => `line ${line}`).join("\n");
    el.focusComposer();
    composer(el).scrollTop = 500;
    await answer(el);
    expect(focus(el)).toEqual([ELEMENT_TAG, "textarea"]);
    expect(composer(el).scrollTop).toBe(500);
  });

  it("keeps focus after a switch of agent, for a page that asks for it or chats about a widget", async () => {
    const provider = document.createElement(AGENTS_TAG) as AgUiAgents;
    provider.setAttribute("data-agents-url", "/agents/");
    const el = create();
    provider.append(el);
    document.body.append(provider);
    await vi.waitFor(() => expect(provider.agent).toBe("desk"));
    provider.agent = "board";
    el.chatAbout({ id: "42", title: "Open invoices", include: "both" });
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    expect(focus(el)).toEqual([ELEMENT_TAG, "textarea"]);
    await answer(el);
    expect(focus(el)).toEqual([ELEMENT_TAG, "textarea"]);
    expect((root(el).querySelector(".reference") as HTMLElement).hidden).toBe(false);
  });

  it.each<[string, Record<string, string>]>([
    ["", {}],
    [", under data-autofocus too", { "data-autofocus": "" }],
  ])("takes no focus from the page, and keeps the draft%s", async (_, attributes) => {
    const el = await mount(attributes);
    el.focusComposer();
    await userEvent.keyboard("half a question");
    const field = pageField();
    await answer(el);
    expect(focus(el)).toEqual(["input", undefined]);
    expect(el.draft).toBe("half a question");
    await userEvent.keyboard("elsewhere");
    expect(field.value).toBe("elsewhere");
  });

  it("leaves data-autofocus to the next time the page puts the chat in", async () => {
    const el = await mount({ "data-autofocus": "" });
    pageField();
    await answer(el);
    expect(focus(el)).toEqual(["input", undefined]);
    el.remove();
    document.body.append(el);
    expect(focus(el)).toEqual([ELEMENT_TAG, "textarea"]);
  });

  it("takes no focus when nothing on the page had it", async () => {
    const el = await mount();
    await answer(el);
    expect(focus(el)).toEqual(["body", undefined]);
  });
});
