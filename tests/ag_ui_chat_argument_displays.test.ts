/**
 * A tool card's arguments drawn by the catalog's `arguments` projection, recorded from
 * django-spec-agents' `build_tool_catalog` by `scripts/record_tool_arguments_fixture.py`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import fixture from "./fixtures/tool_arguments.json";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve();
  }
}

async function run(calls: (emit: Emit) => void): Promise<ShadowRoot> {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ json: () => Promise.resolve(fixture.catalog) }),
  );
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("data-tools-url", "/agent/tools/");
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        calls(emit);
        emit.runEnd();
      },
    }).agent;
  document.body.appendChild(el);
  await flush();
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "go";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await flush();
  return root;
}

function labels(root: ShadowRoot): (string | null)[] {
  return [...root.querySelectorAll(".tool-call-args .tool-call-field-label")].map(
    (label) => label.textContent,
  );
}

describe("a server tool's catalog arguments", () => {
  it("label the card's arguments and leave the hidden one out", async () => {
    const root = await run((emit) =>
      emit.toolCall("tc1", "file_ticket", { customer_ref: "C-9", status: "done", trace_id: "t" }),
    );
    expect(labels(root)).toEqual(["Customer", "Status"]);
    expect(root.querySelector(".tool-call-args")?.textContent).toContain("Closed");
  });

  it("leave a tool the catalog says nothing about drawn as before", async () => {
    const root = await run((emit) => emit.toolCall("tc1", "ping", { note: "hi" }));
    expect(labels(root)).toEqual(["Note"]);
  });
});

describe("a gated call's approval form, under approveWithEdits", () => {
  it("edits the call through its catalog arguments and resumes with the choice's constant", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ json: () => Promise.resolve(fixture.catalog) }),
    );
    const handle = makeFakeAgent({
      script: (emit, params) => {
        emit.runStart();
        if (params.resume === undefined) {
          emit.toolCall("tc1", "file_ticket", {
            customer_ref: "C-9",
            status: "open",
            trace_id: "t",
          });
          emit.interrupt([{ id: "int-tc1", reason: "tool_call", toolCallId: "tc1" } as never]);
          return;
        }
        emit.runEnd();
      },
    });
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-start-open", "");
    el.setAttribute("data-tools-url", "/agent/tools/");
    el.agentFactory = () => handle.agent;
    el.approveWithEdits = true;
    document.body.appendChild(el);
    await flush();
    const root = el.shadowRoot as ShadowRoot;
    const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
    input.value = "go";
    root.querySelector<HTMLButtonElement>(".send")?.click();
    await flush();

    root.querySelector<HTMLButtonElement>(".approval-mode--fields")?.click();
    const rows = [...root.querySelectorAll(".approval-field-label")].map((l) => l.textContent);
    expect(rows).toEqual(["Customer", "Status"]);
    const status = root.querySelector(
      '.approval-field[data-key="status"] select',
    ) as HTMLSelectElement;
    expect([...status.options].map((option) => option.textContent)).toEqual([
      "Awaiting reply",
      "Closed",
    ]);
    status.selectedIndex = 1;
    root.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await flush();

    expect(handle.runParams[1]?.resume).toEqual([
      {
        interruptId: "int-tc1",
        status: "resolved",
        payload: {
          approved: true,
          editedArgs: { customer_ref: "C-9", status: "done", trace_id: "t" },
        },
      },
    ]);
  });
});
