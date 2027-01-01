import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { defineConnectors } from "../../src/connectors/define_connectors.js";
import { CONNECTORS_TAG, ELEMENT_TAG, ROUTINES_TAG, SKILLS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { defineRoutines } from "../../src/routines/define_routines.js";
import { defineSkills } from "../../src/skills/define_skills.js";

/**
 * An editor element whose chat could not read its capabilities document: what
 * it draws, and where focus is through Try again, as a browser has them.
 */

const DOC = "/agent/capabilities/";
const EDITORS = [
  { tag: ROUTINES_TAG, attribute: "data-routines-url", surface: "routines", title: "Routines" },
  { tag: SKILLS_TAG, attribute: "data-skill-editor-url", surface: "skill-editor", title: "Skills" },
  {
    tag: CONNECTORS_TAG,
    attribute: "data-connectors-url",
    surface: "connectors",
    title: "Connectors",
  },
] as const;

/** What the server answers for the document. */
let answer: () => Response | Promise<Response>;

const down = (): Response => new Response("down", { status: 503 });

/** The element in a column of 240px, bound to a chat that has its URL. */
function mount({ tag, attribute }: (typeof EDITORS)[number]): [HTMLElement, AgUiChat] {
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.id = "chat";
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("data-start-open", "");
  chat.setAttribute("placement", "embedded");
  chat.setAttribute(attribute, "/editor/");
  chat.setAttribute("data-capabilities-url", DOC);
  const el = document.createElement(tag);
  el.setAttribute("for", "chat");
  el.style.width = "240px";
  document.body.append(chat, el);
  return [el, chat];
}

const root = (el: HTMLElement) => el.shadowRoot as ShadowRoot;
const button = (el: HTMLElement) => root(el).querySelector<HTMLElement>('[part="editor-retry"]');

beforeAll(async () => {
  defineChat();
  defineRoutines();
  defineSkills();
  defineConnectors();
  await page.viewport(1280, 800);
});

beforeEach(() => {
  answer = down;
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (url: string) =>
    url === DOC
      ? answer()
      : Response.json({ routines: [], grantable: [], skills: [], connectors: [] }),
  );
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(EDITORS)("a <$tag> whose chat could not read what the server offers", (spec) => {
  it("draws an alert and a button inside a narrow column", async () => {
    const [el] = mount(spec);
    await vi.waitFor(() => expect(button(el)).not.toBeNull());
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(`${spec.title} could not be loaded.`);
    const box = el.getBoundingClientRect();
    for (const child of root(el).querySelectorAll('[role="alert"], [part="editor-retry"]')) {
      const { left, right, bottom, height } = child.getBoundingClientRect();
      expect(height).toBeGreaterThan(0);
      expect(left).toBeGreaterThanOrEqual(box.left);
      expect(right).toBeLessThanOrEqual(box.right);
      expect(bottom).toBeLessThanOrEqual(box.bottom);
    }
  });

  it("keeps focus on the button while it reads and when it fails again, then on the view's heading", async () => {
    const [el, chat] = mount(spec);
    await vi.waitFor(() => expect(button(el)).not.toBeNull());
    chat.draft = "half a question";
    const retry = button(el) as HTMLElement;
    retry.focus();
    let release: () => void = () => undefined;
    answer = () =>
      new Promise((resolve) => {
        release = () => resolve(down());
      });
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(retry.querySelector('[part="spinner"]')).not.toBeNull());
    expect(root(el).activeElement).toBe(retry);
    release();
    await vi.waitFor(() => expect(retry.querySelector('[part="spinner"]')).toBeNull());
    expect(root(el).activeElement).toBe(retry);

    answer = () => Response.json({ contractVersion: 1, surfaces: [spec.surface] });
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(button(el)).toBeNull());
    expect(document.activeElement).toBe(el);
    expect(root(el).activeElement?.textContent).toBe(spec.title);
    expect(chat.draft).toBe("half a question");
  });

  it("takes up no room when the document leaves the surface out", async () => {
    answer = () => Response.json({ contractVersion: 1, surfaces: [] });
    const [el, chat] = mount(spec);
    await chat.getCapabilities();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(el.getBoundingClientRect().height).toBe(0);
  });
});
