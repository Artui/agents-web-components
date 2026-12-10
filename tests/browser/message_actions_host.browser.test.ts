/**
 * A host's own buttons in the message action row, in a real browser: the icon
 * is the host's markup, so whether it is sanitised can only be asserted where
 * DOMPurify works, and whether the buttons fit the row only where boxes exist.
 */

import type { Message } from "@ag-ui/core";
import DOMPurify from "dompurify";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { MessageAction } from "../../src/core/message_action.js";

const SEED: Message[] = [
  { id: "u1", role: "user", content: "hi" },
  { id: "a1", role: "assistant", content: "the answer" },
];

const HOSTILE_ICON =
  '<svg viewBox="0 0 24 24" onload="window.__pwned = true"><script>window.__pwned = true</script>' +
  '<path d="M4 12h16"/><foreignObject><img src="x" onerror="window.__pwned = true"></foreignObject></svg>';

function store(): ClientConversationStore {
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(SEED),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
}

async function mount(actions: readonly MessageAction[], width = 360): Promise<ShadowRoot> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.style.setProperty("--ag-ui-width", `${width}px`);
  el.conversationStore = store();
  el.messageActions = () => actions;
  document.body.appendChild(el);
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return el.shadowRoot as ShadowRoot;
}

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.innerHTML = "";
  delete (window as { __pwned?: boolean }).__pwned;
});

describe("a host action's icon and place in the row", () => {
  it("sanitises the icon: the svg stays, its script and handlers go", async () => {
    const root = await mount([{ id: "ticket", label: "Create a ticket", icon: HOSTILE_ICON }]);
    const button = root.querySelector(".message-action--ticket") as HTMLButtonElement;
    const svg = button.querySelector(".message-action-icon svg") as SVGSVGElement;

    expect(svg).not.toBeNull();
    expect(svg.querySelector("path")).not.toBeNull();
    expect(svg.querySelector("script")).toBeNull();
    expect(svg.querySelector("foreignObject, img")).toBeNull();
    expect(svg.hasAttribute("onload")).toBe(false);
    expect(svg.getAttribute("class")).toBe("glyph");
    expect(button.getAttribute("aria-label")).toBe("Create a ticket");
    expect(button.dataset["tooltip"]).toBe("Create a ticket");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((window as { __pwned?: boolean }).__pwned).toBeUndefined();
  });

  it("sanitises on an instance of its own, so a hook on the shared DOMPurify never reaches an icon", async () => {
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      node.setAttribute("data-hooked", "1");
    });
    try {
      const root = await mount([{ id: "ticket", label: "Create a ticket", icon: HOSTILE_ICON }]);
      const svg = root.querySelector(".message-action--ticket svg") as SVGSVGElement;
      expect(svg).not.toBeNull();
      expect(svg.hasAttribute("data-hooked")).toBe(false);
      expect(svg.querySelector("path")?.hasAttribute("data-hooked")).toBe(false);
    } finally {
      DOMPurify.removeHooks("afterSanitizeAttributes");
    }
  });

  it("sizes an icon like the built-in glyphs", async () => {
    const root = await mount([{ id: "ticket", label: "Create a ticket", icon: HOSTILE_ICON }]);
    const copy = root.querySelector(".message-action--copy svg") as SVGSVGElement;
    const host = root.querySelector(".message-action--ticket svg") as SVGSVGElement;
    expect(host.getBoundingClientRect().width).toBe(copy.getBoundingClientRect().width);
    expect(host.getBoundingClientRect().width).toBeGreaterThan(0);
  });

  it("keeps text-labelled host buttons inside the row at a narrow panel", async () => {
    const root = await mount(
      [
        { id: "ticket", label: "Create a ticket from this answer" },
        { id: "insert", label: "Insert into the editor" },
      ],
      240,
    );
    const row = root.querySelector(".message-action--ticket")?.parentElement as HTMLElement;
    const box = row.getBoundingClientRect();
    const messages = (root.querySelector(".messages") as HTMLElement).getBoundingClientRect();
    expect(messages.width).toBeLessThanOrEqual(240);
    expect(box.right).toBeLessThanOrEqual(messages.right + 0.5);
    expect(row.children.length).toBe(4);
    for (const child of Array.from(row.children)) {
      const rect = child.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(box.left - 0.5);
      expect(rect.right).toBeLessThanOrEqual(box.right + 0.5);
      expect(rect.height).toBeGreaterThanOrEqual(24);
    }
  });
});
