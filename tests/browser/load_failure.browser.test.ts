import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { FakeAgUiServer } from "../helpers/fake_ag_ui_server.js";
import { inkContrast } from "../helpers/ink_contrast.js";

/** A chat this wide on a conversation the server cannot give. */
async function unloaded(width: string, theme = "light"): Promise<ShadowRoot> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-threads-url", "/threads/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("theme", theme);
  el.style.setProperty("--ag-ui-width", width);
  document.body.appendChild(el);
  await el.switchThread("opened");
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return el.shadowRoot as ShadowRoot;
}

const box = (root: ShadowRoot, part: string) =>
  (root.querySelector(`[part~="${part}"]`) as HTMLElement).getBoundingClientRect();

describe("the line under a conversation that could not be loaded (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  beforeEach(() => {
    sessionStorage.clear();
    const server = new FakeAgUiServer();
    server.threadsRefuse = () => new Response("down", { status: 503 });
    vi.stubGlobal("fetch", server.fetch);
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("puts the button under the words in a narrow panel, inside the box", async () => {
    const root = await unloaded("260px");
    const [line, words, button] = ["load-failure", "load-failure-text", "load-failure-retry"].map(
      (part) => box(root, part),
    ) as [DOMRect, DOMRect, DOMRect];
    expect(button.top).toBeGreaterThanOrEqual(words.bottom);
    expect(button.right).toBeLessThanOrEqual(line.right);
    expect(words.right).toBeLessThanOrEqual(line.right);
  });

  it("puts the two on one line where they fit", async () => {
    const root = await unloaded("400px");
    const words = box(root, "load-failure-text");
    const button = box(root, "load-failure-retry");
    expect(button.left).toBeGreaterThanOrEqual(words.right);
    expect(button.top).toBeLessThan(words.bottom);
    expect(button.right).toBeLessThanOrEqual(box(root, "load-failure").right);
  });

  it.each(["light", "dark"])("can be read in the %s theme", async (theme) => {
    const root = await unloaded("400px", theme);
    for (const part of ["load-failure-text", "load-failure-retry"]) {
      const el = root.querySelector(`[part~="${part}"]`) as HTMLElement;
      expect(inkContrast(el), part).toBeGreaterThanOrEqual(4.5);
    }
  });
});
