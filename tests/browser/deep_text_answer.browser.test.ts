/**
 * An answer nested past the markdown parser's limit, streamed and then put back from the
 * stored thread. In a browser because the text is a model's and reaches `innerHTML`.
 */

import { afterEach, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { ENDPOINT, replay, shadow } from "../helpers/recorded_wire.js";

const DEEP_ANSWER = `${">".repeat(20_000)} needle`;

const FRAMES = [
  { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
  { type: "TEXT_MESSAGE_START", messageId: "a1", role: "assistant" },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "a1", delta: DEEP_ANSWER },
  { type: "TEXT_MESSAGE_END", messageId: "a1" },
  { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
].map((event) => `data: ${JSON.stringify(event)}\n\n`);

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

async function mount(): Promise<AgUiChat> {
  defineChat();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", ENDPOINT);
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  document.body.append(el);
  await settle();
  return el;
}

function answerIn(el: AgUiChat): string {
  const bubble = shadow(el).querySelector<HTMLElement>(".message--assistant");
  return bubble?.checkVisibility() === true ? bubble.textContent : "";
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("an answer the markdown parser cannot nest", () => {
  it("is drawn live and after a reload", async () => {
    const el = await mount();
    await replay(el, FRAMES);
    await settle();

    expect(answerIn(el)).toBe(DEEP_ANSWER);
    // The run ended well: no failure is drawn under the answer, and the thread list has its line.
    expect(shadow(el).querySelector(".message-failed-text")).toBeNull();
    const [row] = await el.conversationStore.listThreads();
    expect(row?.preview).toContain(">>>>");

    el.remove();
    const reloaded = await mount();

    expect(answerIn(reloaded)).toBe(DEEP_ANSWER);
  });
});
