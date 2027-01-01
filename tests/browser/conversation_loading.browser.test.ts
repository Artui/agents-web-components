import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG, THREADS_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { MemoryStore } from "../../src/core/memory_store.js";
import type { AgUiThreads } from "../../src/threads/ag_ui_threads.js";
import { defineThreads } from "../../src/threads/define_threads.js";

/**
 * Where a conversation that loads says so, and the mark on the row picked: what is on view, and
 * that neither leaves its box.
 */

beforeAll(() => {
  defineChat();
  defineThreads();
});

afterEach(() => {
  document.body.replaceChildren();
});

/** A store whose loads answer only when told to, and that lists two conversations. */
function heldStore() {
  const store = new MemoryStore();
  store.setActiveThread("t1");
  let answer = (): void => {};
  store.loadMessages = () =>
    new Promise((resolve) => {
      answer = () => resolve([{ id: "u1", role: "user", content: "earlier" }]);
    });
  store.listThreads = async () =>
    ["t1", "t2"].map((threadId) => ({
      threadId,
      title: `The quarterly numbers and what to do next, ${threadId}`,
      updatedAt: Date.now(),
      preview: "What the board asked for",
    }));
  return { store, answer: () => answer() };
}

function mount(attributes: Record<string, string>, width: number) {
  const held = heldStore();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.id = "chat";
  el.setAttribute("endpoint", "/agent/");
  for (const [name, value] of Object.entries(attributes)) {
    el.setAttribute(name, value);
  }
  el.style.cssText = `width: ${width}px; height: 420px`;
  el.starters = ["Plan my week"];
  el.conversationStore = held.store;
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  return { ...held, el, root, find: (selector: string) => root.querySelector(selector) };
}

const sees = (element: Element | null) =>
  element?.checkVisibility({ visibilityProperty: true }) === true;

describe("a conversation that takes a moment to load", () => {
  it.each([
    ["embedded", 240],
    ["embedded", 700],
    ["page", 1000],
    ["page", 360],
  ])(
    "says so at the top of the transcript, and moves nothing: %s at %ipx",
    async (placement, width) => {
      const { find, answer } = mount({ placement }, width);
      const composer = () => (find(".input-row") as HTMLElement).getBoundingClientRect().top;
      const before = composer();
      const starter = find(".suggestions");
      expect(starter).not.toBeNull();
      expect(sees(starter)).toBe(false);
      await expect.poll(() => sees(find(".conversation-loading > p"))).toBe(true);

      const line = (find(".conversation-loading > p") as HTMLElement).getBoundingClientRect();
      const box = (find(".messages-wrap") as HTMLElement).getBoundingClientRect();
      expect(line.top).toBeGreaterThan(box.top);
      expect(line.top - box.top).toBeLessThan(40);
      expect(line.left).toBeGreaterThanOrEqual(box.left);
      expect(line.right).toBeLessThanOrEqual(box.right);
      expect(sees(starter)).toBe(false);
      expect(composer()).toBe(before);

      answer();
      await expect.poll(() => find(".message")?.textContent).toContain("earlier");
      expect(find(".conversation-loading")).toBeNull();
      expect(composer()).toBe(before);
    },
  );

  it("gives way to what the page draws meanwhile", async () => {
    const { el, find } = mount({ placement: "embedded" }, 400);
    await expect.poll(() => sees(find(".conversation-loading > p"))).toBe(true);

    el.appendMessage("assistant", "from the page");

    expect(sees(find(".conversation-loading > p"))).toBe(false);
  });
});

describe("the row picked in the list", () => {
  it.each([
    ["list", 200, false],
    ["list", 200, true],
    ["pills", 320, false],
  ] as const)(
    "has its mark inside the row: %s at %ipx, detail %s",
    async (variant, width, detail) => {
      const { answer } = mount({ placement: "embedded" }, 400);
      answer();
      const bar = document.createElement("div");
      bar.style.width = `${width}px`;
      const list = document.createElement(THREADS_TAG) as AgUiThreads;
      list.setAttribute("for", "chat");
      list.setAttribute("variant", variant);
      list.toggleAttribute("data-row-detail", detail);
      bar.append(list);
      document.body.prepend(bar);
      const root = list.shadowRoot as ShadowRoot;
      await expect.poll(() => root.querySelectorAll(".row").length).toBe(2);
      const row = () => root.querySelector('[data-thread-id="t2"]') as HTMLElement;
      const height = row().offsetHeight;
      (row().querySelector(".row-main") as HTMLElement).click();
      expect(row().querySelector(".opening")?.checkVisibility()).toBe(false);

      const ring = () => row().querySelector(".busy-spinner");
      await expect.poll(() => sees(ring())).toBe(true);

      const at = (ring() as HTMLElement).getBoundingClientRect();
      const box = row().getBoundingClientRect();
      expect((ring() as HTMLElement).offsetWidth).toBe(12);
      expect(getComputedStyle(ring() as HTMLElement).animationDuration).toBe("0.7s");
      expect(at.left).toBeGreaterThan(box.left);
      expect(at.right).toBeLessThan(box.right);
      expect(Math.abs(at.top + at.height / 2 - (box.top + box.height / 2))).toBeLessThan(1.5);
      expect(row().offsetHeight).toBe(height);

      answer();
      await expect.poll(ring).toBeNull();
    },
  );
});
