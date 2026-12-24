import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { MentionsServer } from "./helpers/mentions_server.js";
import { settleChunks } from "./helpers/settle_chunks.js";

const NAMES = ["aria-autocomplete", "aria-controls", "aria-activedescendant"];
const SKILLS = ["sum", "draft"].map((name) => ({ name, title: name, prompt: "Go." }));

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.stubGlobal("fetch", new MentionsServer().fetch);
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount() {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-mentions-url", "/agent/mentions/");
  el.setAttribute("data-skill-editor-url", "/agent/skill-editor/");
  el.setAttribute("data-slash-commands", "");
  el.setAttribute("data-skills", JSON.stringify(SKILLS));
  document.body.appendChild(el);
  await settleChunks();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector("textarea.input") as HTMLTextAreaElement;
  const skills = root.querySelector(".skill-palette:not(#mention-palette)") as HTMLElement;
  const mentions = root.querySelector("#mention-palette") as HTMLElement;
  return {
    input,
    skills,
    mentions,
    rows: () => [...skills.querySelectorAll<HTMLElement>("[role=option]")],
    /** The element the field names as active, found as a screen reader finds it. */
    active: () => root.getElementById(input.getAttribute("aria-activedescendant") ?? "none"),
    controlled: () => root.getElementById(input.getAttribute("aria-controls") ?? "none"),
    said: () => NAMES.filter((name) => input.hasAttribute(name)),
    press: (key: string) =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })),
    type: (text: string) => {
      input.value = text;
      input.setSelectionRange(text.length, text.length);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
  };
}

describe("the / palette, said by the composer", () => {
  it("names the active row as the arrows move, the editor's row included", async () => {
    const { input, skills, rows, active, controlled, press, type } = await mount();
    type("/");
    expect(rows()).toHaveLength(3);
    expect(active()).toBe(rows()[0]);
    expect(controlled()).toBe(skills);
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    press("ArrowDown");
    expect(active()).toBe(rows()[1]);
    press("ArrowDown");
    expect(active()).toBe(skills.querySelector("[part~=skill-manage]"));
    press("ArrowDown");
    expect(active()).toBe(rows()[0]);
  });

  it.each(["Escape", "Enter"])("says nothing once %s closed it", async (key) => {
    const { skills, said, press, type } = await mount();
    type("/");
    expect(said()).toEqual(NAMES);
    press(key);
    expect(skills.hidden).toBe(true);
    expect(said()).toEqual([]);
  });

  it("says nothing once the text is cleared", async () => {
    const { said, type } = await mount();
    type("/");
    expect(said()).toEqual(NAMES);
    type("");
    expect(said()).toEqual([]);
  });

  it("keeps to the menu that is open, from it to a mention and back", async () => {
    const { skills, mentions, active, controlled, said, type } = await mount();
    type("/");
    expect(controlled()).toBe(skills);
    type("@an");
    await vi.waitFor(() => expect(mentions.hidden).toBe(false));
    expect(controlled()).toBe(mentions);
    expect(active()).toBe(mentions.querySelector("[aria-selected=true]"));
    // One write takes the mention out and opens the palette, which then closes the other menu.
    type("/");
    expect(mentions.hidden).toBe(true);
    expect(controlled()).toBe(skills);
    expect(active()).toBe(skills.querySelector("[aria-selected=true]"));
    expect(said()).toEqual(NAMES);
  });
});
