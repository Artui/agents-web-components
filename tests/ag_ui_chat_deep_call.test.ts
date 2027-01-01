import { afterEach, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

afterEach(() => {
  document.body.replaceChildren();
});

/** One object in another, `levels` deep, around the word that has to be read. */
function deep(levels: number): Record<string, unknown> {
  let value: unknown = { end: "the last one" };
  for (let level = 0; level < levels; level += 1) {
    value = { next: value };
  }
  return value as Record<string, unknown>;
}

/** A chat whose first run makes `args` of one call and stops to ask about it. */
async function askedAbout(args: Record<string, unknown>) {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.approveWithEdits = true;
  const fake = makeFakeAgent({
    script: (emit, params) => {
      emit.runStart();
      if (params.resume === undefined) {
        emit.toolCall("tc1", "file_folder", args);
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
  const click = (selector: string) => root.querySelector<HTMLButtonElement>(selector)?.click();
  return { root, fake, click };
}

it("asks about a call thousands of levels deep, and sends what was approved", async () => {
  const { root, fake, click } = await askedAbout(deep(8_000));
  expect(root.querySelector(".tool-call-args")?.textContent).toContain('{"end":"the last one"}');
  expect(root.querySelector(".approval-edit")?.textContent).toContain('{"end":"the last one"}');
  expect(root.querySelector(".approval-mode")).toBeNull();
  expect(root.querySelector<HTMLTextAreaElement>(".approval-args")?.hidden).toBe(true);
  click(".approval-btn--approve");
  await vi.waitFor(() => expect(fake.runParams).toHaveLength(2));
  expect(fake.runParams[1]?.resume).toEqual([
    { interruptId: "int-tc1", status: "resolved", payload: { approved: true } },
  ]);
});

it("refuses a typed edit thousands of levels deep, and the call can still be answered", async () => {
  const { root, fake, click } = await askedAbout({ folder: "a" });
  click(".approval-mode--json");
  const field = root.querySelector(".approval-args") as HTMLTextAreaElement;
  field.value = `${'{"next":'.repeat(8_000)}1${"}".repeat(8_000)}`;
  click(".approval-btn--approve");
  expect(root.querySelector(".approval-error")?.textContent).toBe(
    DEFAULT_UI_STRINGS.approvalArgsInvalid,
  );
  expect(root.querySelector(".approval")?.hasAttribute("data-resolved")).toBe(false);
  expect(fake.runParams).toHaveLength(1);

  field.value = '{"folder":"b"}';
  click(".approval-btn--approve");
  await vi.waitFor(() => expect(fake.runParams).toHaveLength(2));
  expect(fake.runParams[1]?.resume).toEqual([
    {
      interruptId: "int-tc1",
      status: "resolved",
      payload: { approved: true, editedArgs: { folder: "b" } },
    },
  ]);
});
