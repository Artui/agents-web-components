/**
 * Two agents of one name in a real layout, at the narrow end: the name and handle beside it
 * are longer than a handle alone, so each link and title is measured against the transcript.
 * The run is `scripts/record_delegate_to_fixture.py`'s.
 */

import type { Message } from "@ag-ui/core";
import { afterEach, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../../src/core/conversation_store.js";
import { defineChat } from "../../src/core/define_chat.js";
import fixture from "../fixtures/delegate_to.json";

defineChat();

const UNBROKEN = "a_report_agent_whose_name_has_no_break_and_runs_past_a_narrow_panel";

function store(messages: readonly Message[]): ClientConversationStore {
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(messages),
    saveMessages: () => {},
    loadCheckpoint: () => null,
    saveCheckpoint: () => {},
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
  };
}

async function mount(name: string): Promise<AgUiChat> {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.style.setProperty("--ag-ui-width", "240px");
  const stored = JSON.stringify(fixture.sameName).replaceAll("Weekly report", name);
  el.conversationStore = store(JSON.parse(stored) as Message[]);
  document.body.appendChild(el);
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
  return el;
}

describe("agents of one name at 240px (real browser)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  it.each(["Weekly report", UNBROKEN])(
    "keeps the lines of %s inside the transcript",
    async (name) => {
      const el = await mount(name);
      const transcript = el.shadowRoot?.querySelector(".messages") as HTMLElement;
      const lines = [
        ...(el.shadowRoot?.querySelectorAll<HTMLElement>(
          ".child-session-link, .child-report-title, .child-report-link",
        ) ?? []),
      ];
      expect(lines).toHaveLength(6);
      const bounds = transcript.getBoundingClientRect();
      for (const line of lines) {
        expect(line.textContent).toContain(`${name} (weekly-report-`);
        const box = line.getBoundingClientRect();
        expect(box.width).toBeGreaterThan(0);
        expect(box.left).toBeGreaterThanOrEqual(bounds.left);
        expect(box.right).toBeLessThanOrEqual(bounds.right + 0.5);
        expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth + 1);
      }
    },
  );
});
