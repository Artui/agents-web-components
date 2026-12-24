import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

// The chat loads this panel's chunk on first open; loaded here once, so each
// open below lands within the settle it waits, as when the panel was eager.
beforeAll(async () => {
  await import("../../src/ui/skill_editor/skill_editor_panel.js");
});

const settle = (): Promise<null> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
}

describe("the skill editor's full-panel view (real browser)", () => {
  const original = globalThis.fetch;

  beforeAll(() => {
    defineChat();
    globalThis.fetch = async (input) =>
      String(input).includes("/editor/") ? json({ skills: [] }) : json([]);
  });

  afterAll(() => {
    globalThis.fetch = original;
  });

  it("hides the transcript and composer in place, keeping the header and resize handles, and brings the same nodes back", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("data-skills-url", "/agent/skills/");
    el.setAttribute("data-skill-editor-url", "/agent/skills/editor/");
    document.body.append(el);
    await settle();
    const root = el.shadowRoot as ShadowRoot;
    const chat = root.querySelector(".chat") as HTMLElement;
    const hidden = () =>
      [...chat.children]
        .filter((child) => getComputedStyle(child).display === "none")
        .map((child) => child.className.split(" ")[0]);
    const transcript = root.querySelector(".messages-wrap") as HTMLElement;
    const before = hidden();

    el.openSkillEditor();
    await settle();
    const shown = () => root.querySelector<HTMLElement>(".panel-view");
    // The view stays hidden until its list has loaded, after the attribute is set.
    await expect
      .poll(() => {
        const view = shown();
        return view === null ? "absent" : getComputedStyle(view).display;
      })
      .toBe("flex");
    const view = shown() as HTMLElement;
    expect(chat.hasAttribute("data-panel-view")).toBe(true);
    expect(getComputedStyle(root.querySelector(".header") as HTMLElement).display).not.toBe("none");
    expect(getComputedStyle(transcript).display).toBe("none");
    expect(hidden()).toEqual(expect.arrayContaining(["messages-wrap", "input-row"]));
    expect(hidden()).not.toContain("resize-handle");
    expect(view.getBoundingClientRect().height).toBeGreaterThan(200);

    el.closeSkillEditor();
    await settle();
    expect(root.querySelector(".messages-wrap")).toBe(transcript);
    expect(transcript.isConnected).toBe(true);
    expect(getComputedStyle(view).display).toBe("none");
    expect(hidden()).toEqual(before);
    el.remove();
  });

  it("gives way to the history drawer, which then has a box", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("data-skill-editor-url", "/agent/skills/editor/");
    document.body.append(el);
    await settle();
    const root = el.shadowRoot as ShadowRoot;

    el.openSkillEditor();
    await settle();

    await expect
      .poll(() => el.shadowRoot?.querySelector(".chat")?.hasAttribute("data-panel-view"))
      .toBe(true);
    el.openThreads();
    await settle();
    const box = (root.querySelector(".drawer") as HTMLElement).getBoundingClientRect();
    expect(box.width * box.height).toBeGreaterThan(0);
    expect((root.querySelector(".chat") as HTMLElement).hasAttribute("data-panel-view")).toBe(
      false,
    );
    el.remove();
  });
});

describe("the scope badge after a skill's name (real browser)", () => {
  const original = globalThis.fetch;
  const skill = {
    id: "1",
    name: "a-skill-name-long-enough-to-need-the-whole-line-and-then-some",
    description: "Summarise the week.",
    body: "Collect the tickets.",
    userInvocable: true,
    modelInvocable: false,
    enabled: false,
    scope: "shared",
  };

  beforeAll(() => {
    defineChat();
    globalThis.fetch = async (input) =>
      String(input).includes("/editor/") ? json({ skills: [skill] }) : json([]);
  });

  afterAll(() => {
    globalThis.fetch = original;
  });

  it.each(["380px", "240px"])(
    "stays inside its row's button, beside the name and clear of Turn on, at %s",
    async (width) => {
      const el = document.createElement(ELEMENT_TAG) as AgUiChat;
      el.setAttribute("placement", "floating");
      el.setAttribute("data-start-open", "");
      el.setAttribute("data-skill-editor-url", "/agent/skills/editor/");
      el.style.setProperty("--ag-ui-width", width);
      document.body.append(el);
      await settle();
      el.openSkillEditor();
      await settle();
      // The rows are drawn once the list has loaded, after the view's attribute is set.
      await expect.poll(() => el.shadowRoot?.querySelector(".skill-row-open")).not.toBeNull();
      await settle();
      const root = el.shadowRoot as ShadowRoot;
      const open = (root.querySelector(".skill-row-open") as HTMLElement).getBoundingClientRect();
      const turnOn = (
        root.querySelector(".skill-row > .skill-editor-btn") as HTMLElement
      ).getBoundingClientRect();
      const name = (root.querySelector(".skill-row-name") as HTMLElement).getBoundingClientRect();
      const badge = root.querySelector("[part~='skill-scope']") as HTMLElement;
      const box = badge.getBoundingClientRect();
      expect(badge.textContent).toBe("Company");
      expect(box.width).toBeGreaterThan(0);
      expect(box.left).toBeGreaterThanOrEqual(name.right - 1);
      expect(box.right).toBeLessThanOrEqual(open.right + 0.5);
      expect(box.right).toBeLessThanOrEqual(turnOn.left + 0.5);
      expect(box.top).toBeLessThan(name.bottom);
      el.remove();
    },
  );
});
