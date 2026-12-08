import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, GUIDES_OFFERED_CUSTOM_NAME } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";

/** A `load_capability` call as pydantic-ai streams it, naming the capability `id`. */
function loadCall(callId: string, id: string): unknown[] {
  return [
    {
      type: "TOOL_CALL_START",
      toolCallId: callId,
      toolCallName: "load_capability",
      parentMessageId: "a0",
    },
    { type: "TOOL_CALL_ARGS", toolCallId: callId, delta: JSON.stringify({ id }) },
    { type: "TOOL_CALL_END", toolCallId: callId },
    {
      type: "TOOL_CALL_RESULT",
      messageId: `r-${callId}`,
      toolCallId: callId,
      content: "loaded",
      role: "tool",
    },
  ];
}

/** The agent answering each turn with `offered` (when given), a guide load, a skill load and text. */
function agent(offered: unknown): void {
  const frames = [
    { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
    ...(offered === undefined ? [] : [offered]),
    ...loadCall("c1", "refund-policy"),
    ...loadCall("c2", "summarise"),
    { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
    { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: "Refunds take five days." },
    { type: "TEXT_MESSAGE_END", messageId: "a1" },
    { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
  ];
  const body = frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { headers: { "content-type": "text/event-stream" } })),
  );
}

const OFFERED = {
  type: "CUSTOM",
  name: GUIDES_OFFERED_CUSTOM_NAME,
  value: { names: ["refund-policy"] },
};

function mount(): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  document.body.appendChild(el);
  return el;
}

function notices(el: AgUiChat): string[][] {
  return [
    ...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>('[part~="run-notice"]'),
  ].map((notice) => [
    notice.getAttribute("part") ?? "",
    notice.querySelector(".run-notice-text")?.textContent ?? "",
  ]);
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

describe("the guide load notice (real browser)", () => {
  beforeAll(() => {
    defineChat();
  });

  afterEach(() => {
    for (const el of document.querySelectorAll(ELEMENT_TAG)) {
      el.remove();
    }
    vi.unstubAllGlobals();
  });

  it("draws an offered guide as reading it and a stored skill as using it, in one thread", async () => {
    agent(OFFERED);
    const el = mount();
    await el.sendMessage("How long do refunds take?");
    await settle();
    expect(notices(el)).toEqual([
      ["run-notice run-notice-guide", "Reading the guide refund-policy"],
      ["run-notice run-notice-skill", "Using skill summarise"],
    ]);
    expect((el.shadowRoot as ShadowRoot).querySelector(".tool-call")).toBeNull();
  });

  it("draws every load as a skill from a server that never offers guides", async () => {
    agent(undefined);
    const el = mount();
    await el.sendMessage("How long do refunds take?");
    await settle();
    expect(notices(el)).toEqual([
      ["run-notice run-notice-skill", "Using skill refund-policy"],
      ["run-notice run-notice-skill", "Using skill summarise"],
    ]);
  });
});
