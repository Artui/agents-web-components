import { expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

/** One object in another, `levels` deep, around the word that has to be read. */
function deep(levels: number): Record<string, unknown> {
  let value: unknown = { end: "the last one" };
  for (let level = 0; level < levels; level += 1) {
    value = { next: value };
  }
  return value as Record<string, unknown>;
}

it("asks about a call thousands of levels deep, and sends what was approved", async () => {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  const fake = makeFakeAgent({
    script: (emit, params) => {
      emit.runStart();
      if (params.resume === undefined) {
        emit.toolCall("tc1", "file_folder", deep(8_000));
        emit.interrupt([{ id: "int-tc1", reason: "tool_call", toolCallId: "tc1" } as never]);
      } else {
        emit.runEnd();
      }
    },
  });
  el.agentFactory = () => fake.agent;
  document.body.append(el);
  const root = el.shadowRoot as ShadowRoot;
  await vi.waitFor(() => expect(root.querySelector(".input")).not.toBeNull());
  (root.querySelector(".input") as HTMLTextAreaElement).value = "file it";
  root.querySelector<HTMLButtonElement>(".send")?.click();

  await vi.waitFor(() => expect(root.querySelector(".approval-btn--approve")).not.toBeNull());
  expect(root.querySelector(".tool-call-args")?.textContent).toContain('{"end":"the last one"}');
  root.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
  await vi.waitFor(() => expect(fake.runParams).toHaveLength(2));
  expect(fake.runParams[1]?.resume).toEqual([
    { interruptId: "int-tc1", status: "resolved", payload: { approved: true } },
  ]);
});
