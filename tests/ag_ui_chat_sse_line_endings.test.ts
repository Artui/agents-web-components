/**
 * SSE allows CRLF and a lone CR as line endings. Read off the wire through the
 * real `HttpAgent`, whose parser only knows LF.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";

defineChat();

const EVENTS = [
  { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
  { type: "TEXT_MESSAGE_START", messageId: "m1", role: "assistant" },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "m1", delta: "héllo there" },
  { type: "TEXT_MESSAGE_END", messageId: "m1" },
  { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
];

beforeEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
});

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function framed(eol: string): string {
  return EVENTS.map((event) => `data: ${JSON.stringify(event)}${eol}${eol}`).join("");
}

function chunked(chunks: readonly string[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

async function answerTo(chunks: readonly string[]): Promise<string> {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(chunked(chunks))),
  );
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  document.body.appendChild(el);
  await el.sendMessage("hello");
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return el.shadowRoot?.textContent ?? "";
}

describe("a run stream's line endings", () => {
  it("draws the answer of a CRLF run whose CR LF pairs are split across chunks", async () => {
    // Cut after every CR, so each pair straddles two chunks.
    const chunks = framed("\r\n").split(/(?<=\r)/);
    expect(chunks.length).toBeGreaterThan(EVENTS.length);
    expect(await answerTo(chunks)).toContain("héllo there");
  });

  it("draws the answer of a run framed with a lone CR", async () => {
    expect(await answerTo([framed("\r")])).toContain("héllo there");
  });
});
