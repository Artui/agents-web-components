/**
 * A delivery holding a text nested past the markdown parser's limit: the throw must not
 * take the person's own line and the other entries with it.
 *
 * In a browser because the texts are a model's and reach `innerHTML`.
 */

import { afterEach, describe, expect, it } from "vitest";
import { ELEMENT_TAG, PYDANTIC_AI_ACTIVITY_TYPE } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { ENDPOINT, replay, shadow } from "../helpers/recorded_wire.js";

const DEEP_ANSWER = `${">".repeat(20_000)} from the other agent`;
const DEEP_REPORT = `${">".repeat(20_000)} from the child`;

const DELIVERY = {
  messages: [
    { id: "u1", role: "user", content: "my own line" },
    { id: "a1", role: "assistant", content: DEEP_ANSWER },
    {
      id: "c1",
      role: "user",
      content: "framed",
      metadata: {
        origin: "task_output",
        task: { agentName: "researcher", threadId: "child", body: DEEP_REPORT },
      },
    },
    { id: "a2", role: "assistant", content: "an **ordinary** one" },
  ],
};

const FRAMES = [
  { type: "RUN_STARTED", threadId: "t1", runId: "r1" },
  {
    type: "ACTIVITY_SNAPSHOT",
    messageId: "d1",
    activityType: PYDANTIC_AI_ACTIVITY_TYPE.ENQUEUED_MESSAGES,
    content: DELIVERY,
  },
  { type: "RUN_FINISHED", threadId: "t1", runId: "r1" },
].map((event) => `data: ${JSON.stringify(event)}\n\n`);

async function mount(): Promise<AgUiChat> {
  defineChat();
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", ENDPOINT);
  el.setAttribute("placement", "floating");
  el.setAttribute("data-start-open", "");
  el.style.setProperty("--ag-ui-width", "420px");
  document.body.append(el);
  await settle();
  return el;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function expectDrawn(el: AgUiChat): void {
  const delivery = shadow(el).querySelector<HTMLElement>(".enqueued-messages");
  expect(delivery).not.toBeNull();
  const shown = delivery?.textContent ?? "";
  expect(shown).toContain("my own line");
  expect(shown).toContain("from the other agent");
  expect(shown).toContain("from the child");
  expect(shown).toContain("an ordinary one");
  for (const entry of delivery?.children ?? []) {
    expect(entry.getBoundingClientRect().height).toBeGreaterThan(0);
  }
  const list = shadow(el).querySelector<HTMLElement>(".messages") as HTMLElement;
  expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("a delivery holding a text the markdown parser cannot nest", () => {
  it("draws the person's line and every entry, live and after a reload", async () => {
    const el = await mount();
    await replay(el, FRAMES);
    await settle();
    expectDrawn(el);

    el.remove();
    const reloaded = await mount();

    expectDrawn(reloaded);
  });
});
