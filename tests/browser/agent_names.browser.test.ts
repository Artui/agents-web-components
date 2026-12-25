import type { Message } from "@ag-ui/client";
import { afterEach, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import fixture from "../fixtures/delegate_to.json";

/** A name for an agent, the model's or the host's, is text: a browser test, since only one runs markup. */

const HOSTILE = '<img src="x" onerror="window.agentNameRan = true"><b>Ada</b>';

afterEach(() => {
  document.body.replaceChildren();
});

async function chat(thread: string): Promise<{ root: ShadowRoot; el: AgUiChat }> {
  defineChat();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-tool-display", "full");
  el.style.height = "500px";
  el.conversationStore = {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(JSON.parse(thread) as Message[]),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  await expect.poll(() => root.querySelectorAll(NAMED).length).toBe(3);
  return { root, el };
}

const NAMED = ".child-session-link, .child-report-title, .child-report-link";

async function drawnAsText(root: ShadowRoot): Promise<void> {
  const named = [...root.querySelectorAll(NAMED)];
  expect(named.map((node) => node.textContent)).toEqual([
    `Open the ${HOSTILE} task`,
    `Report from ${HOSTILE}`,
    `Open the ${HOSTILE} task`,
  ]);
  expect(named.flatMap((node) => [...node.children])).toEqual([]);
  // An image that was made would have failed to load, and run its handler, by now.
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect("agentNameRan" in window).toBe(false);
}

it("draws the handle a receipt names as text", async () => {
  const stored = JSON.stringify(fixture.stored);
  const named = JSON.stringify(JSON.stringify(HOSTILE)).slice(1, -1);
  await drawnAsText((await chat(stored.replaceAll('\\"researcher\\"', () => named))).root);
});

it("draws the handle a model's call names as text, where the receipt names none", async () => {
  const args = JSON.stringify({ handle: HOSTILE, task: "x" });
  const unnamed = JSON.stringify(fixture.stored).replaceAll("handle", "agent");
  const stored = (JSON.parse(unnamed) as typeof fixture.stored).map((message) =>
    message.id === "m0"
      ? {
          ...message,
          toolCalls: [
            { id: "c1", type: "function", function: { name: "delegate_to", arguments: args } },
          ],
        }
      : message,
  );
  const { root } = await chat(JSON.stringify(stored));
  await drawnAsText(root);
});

it("draws the name a host's formatAgentName gives as text", async () => {
  // No handle, so each name is the hook's to give.
  const { root, el } = await chat(JSON.stringify(fixture.stored).replaceAll("handle", "agent"));
  el.formatAgentName = () => HOSTILE;
  await drawnAsText(root);
});
