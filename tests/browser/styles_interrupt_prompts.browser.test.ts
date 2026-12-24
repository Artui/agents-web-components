import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { viewConsent } from "../../src/mcp_apps/view_consent.js";
import { requestApproval } from "../../src/ui/interrupts/approval_card.js";
import { requestConfirmation } from "../../src/ui/interrupts/confirmation_card.js";
import { DEFAULT_UI_STRINGS } from "../../src/ui/ui_strings.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * The question on the approval, confirmation and MCP App consent cards, as it is laid out.
 *
 * A server writes a question over several lines (a routine's prompt and its
 * schedule), and the card sets it as text, so only the stylesheet decides
 * whether those lines survive. happy-dom lays out no boxes, hence Chromium.
 */

const WIDE = "470px";
const NARROW = "240px";
const SEVERAL_LINES = "Create routine?\nPrompt: weekly digest\nMondays at 09:00";
const ONE_LINE = "Delete these rows?";
const LONG_WORD = `Fetch https://example.com/${"reports".repeat(30)}`;

function mount(width: string): { el: AgUiChat; list: HTMLElement } {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.style.width = width;
  document.body.appendChild(el);
  return { el, list: el.shadowRoot?.querySelector(".messages") as HTMLElement };
}

/** How many lines the text of `body` is drawn on. */
function lineCount(body: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(body);
  return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
}

/** How far the text of `body` reaches past the right edge of `card`, in pixels. */
function overhang(body: HTMLElement, card: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(body);
  const right = Math.max(...[...range.getClientRects()].map((rect) => rect.right));
  return Math.max(0, right - card.getBoundingClientRect().right);
}

const CARDS = [
  {
    kind: "approval",
    open: (list: HTMLElement, message: string): void => {
      void requestApproval(list, { message });
    },
    card: ".approval",
    body: ".approval-body",
  },
  {
    kind: "confirmation",
    open: (list: HTMLElement, message: string): void => {
      void requestConfirmation(list, { toolName: "delete_rows", args: {}, message });
    },
    card: ".confirm",
    body: ".confirm-body",
  },
  {
    kind: "MCP App consent",
    // Its question is one of the element's strings, which a host words.
    open: (list: HTMLElement, message: string): void => {
      const strings = { ...DEFAULT_UI_STRINGS, mcpAppConfirmMessage: message };
      void viewConsent(
        list,
        () => strings,
        () => "en",
      ).ask({ method: "ui/message", text: "Hello" });
    },
    card: ".mcp-app-consent",
    body: ".mcp-app-consent .confirm-body",
  },
];

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.replaceChildren();
});

describe.each(CARDS)("the $kind card's question", ({ open, card, body }) => {
  function draw(message: string, width: string): { card: HTMLElement; body: HTMLElement } {
    const { list } = mount(width);
    open(list, message);
    return {
      card: list.querySelector(card) as HTMLElement,
      body: list.querySelector(body) as HTMLElement,
    };
  }

  it("draws a question of several lines on several lines", () => {
    expect(lineCount(draw(SEVERAL_LINES, WIDE).body)).toBe(3);
  });

  it("draws a one-line question in the box it had with collapsed white space", () => {
    const question = draw(ONE_LINE, WIDE).body;
    const drawn = question.getBoundingClientRect().toJSON();

    question.style.whiteSpace = "normal";
    question.style.overflowWrap = "normal";

    expect(lineCount(question)).toBe(1);
    expect(question.getBoundingClientRect().toJSON()).toEqual(drawn);
  });

  it("breaks a long unbroken word rather than letting it leave the card", () => {
    const drawn = draw(LONG_WORD, NARROW);

    expect(overhang(drawn.body, drawn.card)).toBe(0);
  });
});

describe("a server's question, on the card inside its tool call", () => {
  async function settle(): Promise<void> {
    for (let i = 0; i < 20; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  it("keeps its lines and holds a long word inside a narrow panel", async () => {
    const { el } = mount(NARROW);
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.runStart();
          emit.toolCall("call-1", "create_routine", {});
          emit.interrupt([
            {
              id: "int-1",
              reason: "tool_call",
              toolCallId: "call-1",
              message: `Create?\nWeekly\n${LONG_WORD}`,
            } as never,
          ]);
        },
      }).agent;
    const root = el.shadowRoot as ShadowRoot;
    const input = root.querySelector(".input") as HTMLTextAreaElement;
    input.value = "schedule it";
    (root.querySelector(".send") as HTMLButtonElement).click();
    await settle();

    const card = root.querySelector(".tool-call .approval") as HTMLElement;
    const body = card.querySelector(".approval-body") as HTMLElement;
    const range = document.createRange();
    range.setStart(body.firstChild as Text, 0);
    range.setEnd(body.firstChild as Text, "Create?\nWeekly".length);
    const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));

    expect(tops.size).toBe(2);
    expect(overhang(body, card)).toBe(0);
  });
});
