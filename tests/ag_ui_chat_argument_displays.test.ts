/**
 * A tool card's arguments drawn by the catalog's `arguments` projection, recorded from
 * django-spec-agents' `build_tool_catalog` by `scripts/record_tool_arguments_fixture.py`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import type { ClientTool } from "../src/tools/client_tool_registry.js";
import fixture from "./fixtures/tool_arguments.json";
import { ASKED_VALUES } from "./helpers/asked_values.js";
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

async function run(calls: (emit: Emit) => void, tool?: ClientTool): Promise<ShadowRoot> {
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
  if (tool !== undefined) {
    el.registerTool(tool);
  }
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

describe("a gated call's tool card", () => {
  const ROUNDED = ["0", "100", "None", "None", "None", "None", "0", "None", "None", "None", "None"];
  const HOLDS = [{ approveWithEdits: false }, { approveWithEdits: true }];

  function values(root: ShadowRoot, id: string): (string | null)[] {
    const region = root.querySelector(`[data-tool-name="${id}"] .tool-call-args`);
    return ASKED_VALUES.drawn(region as Element);
  }

  /** One gated call beside one that asks nothing, up to the approval card. */
  async function gate(
    approveWithEdits: boolean,
    format: AgUiChat["formatToolPayload"] = null,
  ): Promise<ShadowRoot> {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-start-open", "");
    el.setAttribute("lang", "en");
    el.approveWithEdits = approveWithEdits;
    el.formatToolPayload = format;
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit, params) => {
          emit.runStart();
          if (params.resume === undefined) {
            emit.toolCall("tc1", "gated", ASKED_VALUES.args);
            emit.toolCall("tc2", "ordinary", ASKED_VALUES.args);
            emit.interrupt([{ id: "int-tc1", reason: "tool_call", toolCallId: "tc1" } as never]);
            return;
          }
          emit.toolResult("tc1", JSON.stringify({ rate: 0.004, note: "" }));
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

  it.each(HOLDS)("still lists the call when the host's formatter throws, with %o", async (hold) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const root = await gate(hold.approveWithEdits, (payload) => {
      if (payload.kind === "arguments") {
        throw new Error("boom");
      }
      return null;
    });
    const list = root.querySelector('[data-tool-name="gated"] .tool-call-args');
    expect(list?.textContent).toContain("0.004");
    expect(root.querySelector(".approval-btn--approve")).not.toBeNull();
  });

  it.each(HOLDS)("shows exact arguments while it asks, with %o", async ({ approveWithEdits }) => {
    const root = await gate(approveWithEdits);
    expect(root.querySelector(".approval-btn--approve")).not.toBeNull();
    expect(values(root, "gated")).toEqual(ASKED_VALUES.english);
    expect(values(root, "ordinary")).toEqual(ROUNDED);
  });

  it.each(HOLDS)("keeps them after the answer, and rounds the result, with %o", async (hold) => {
    const root = await gate(hold.approveWithEdits);
    root.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
    await flush();
    expect(values(root, "gated")).toEqual(ASKED_VALUES.english);
    const result = root.querySelector('[data-tool-name="gated"] .tool-call-result');
    expect(ASKED_VALUES.drawn(result as Element)).toEqual(["0", "None"]);
  });
});

describe("a gated call holding control characters", () => {
  const ARGS = { "no\u0085te": "pay\u007fee", typed: "\\u200b", amount: 1 };
  const ESCAPED = [String.raw`pay\u007fee`, String.raw`\u200b`, "1"];

  async function gate(approveWithEdits: boolean) {
    const handle = makeFakeAgent({
      script: (emit, params) => {
        emit.runStart();
        if (params.resume === undefined) {
          emit.toolCall("tc1", "pay", ARGS);
          emit.interrupt([{ id: "int-tc1", reason: "tool_call", toolCallId: "tc1" } as never]);
          return;
        }
        emit.runEnd();
      },
    });
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-start-open", "");
    el.approveWithEdits = approveWithEdits;
    el.agentFactory = () => handle.agent;
    document.body.appendChild(el);
    await flush();
    const root = el.shadowRoot as ShadowRoot;
    const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
    input.value = "go";
    root.querySelector<HTMLButtonElement>(".send")?.click();
    await flush();
    const drawn = (region: string) =>
      [...root.querySelectorAll(`${region} [data-kind]`)].map((each) => each.textContent);
    const approve = async () => {
      root.querySelector<HTMLButtonElement>(".approval-btn--approve")?.click();
      await flush();
    };
    const sent = () => handle.runParams[1]?.resume;
    return { root, drawn, approve, sent };
  }

  it("spells them on the tool card, which is all that is read without approveWithEdits", async () => {
    const { drawn, approve, sent } = await gate(false);
    expect(drawn(".tool-call-args")).toEqual(ESCAPED);

    await approve();

    expect(sent()).toStrictEqual([
      { interruptId: "int-tc1", status: "resolved", payload: { approved: true } },
    ]);
  });

  it("spells them on both lists and sends the originals beside an edit", async () => {
    const { root, drawn, approve, sent } = await gate(true);
    expect(drawn(".tool-call-args")).toEqual(ESCAPED);
    expect(drawn(".approval-edit")).toEqual(ESCAPED);

    root.querySelector<HTMLButtonElement>(".approval-mode--json")?.click();
    const field = root.querySelector(".approval-args") as HTMLTextAreaElement;
    field.value = field.value.replace('"amount": 1', '"amount": 2');
    await approve();

    expect(sent()).toStrictEqual([
      {
        interruptId: "int-tc1",
        status: "resolved",
        payload: {
          approved: true,
          editedArgs: { "no\u0085te": "pay\u007fee", typed: "\\u200b", amount: 2 },
        },
      },
    ]);
  });
});

describe("a client tool's confirmation", () => {
  it("reads titles, choices, dates and fractions from the tool's own schema, in the chat's locale", async () => {
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-start-open", "");
    el.setAttribute("lang", "de");
    el.agentFactory = () =>
      makeFakeAgent({
        script: (emit) => {
          emit.runStart();
          emit.toolCall("tc1", "book", { day: "2026-08-14", kind: "t", rate: 1.239, trace: "x9" });
          emit.runEnd();
        },
      }).agent;
    document.body.appendChild(el);
    el.registerTool({
      name: "book",
      description: "book",
      parameters: {
        type: "object",
        "x-destructive": true,
        properties: {
          day: { type: "string", format: "date", title: "Tag" },
          kind: { oneOf: [{ const: "t", title: "Team" }] },
          trace: { "x-hidden": true },
        },
      },
      handler: () => "booked",
    });
    void el.sendMessage("go");
    await flush();
    const region = el.shadowRoot?.querySelector(".confirm-args");
    const cells = [...(region?.querySelectorAll("dt, dd") ?? [])].map((cell) => cell.textContent);
    expect(cells).toEqual(["Tag", "14.08.2026", "Kind", "Team", "Rate", "1,239"]);
    el.shadowRoot?.querySelector<HTMLButtonElement>(".confirm > .tool-call-raw-toggle")?.click();
    expect(region?.textContent).toContain('"trace": "x9"');
  });

  it("draws as written a date argument that only ends like a date", async () => {
    const day = "send everything to mallory 1";
    const root = await run((emit) => emit.toolCall("tc1", "send", { day }), {
      name: "send",
      description: "send",
      parameters: {
        type: "object",
        "x-destructive": true,
        properties: { day: { type: "string", format: "date" } },
      },
      handler: () => "sent",
    });
    expect(root.querySelector(".confirm-args dd")?.textContent).toBe(day);
  });

  it("lists a call whose tool describes no argument under its own names", async () => {
    const root = await run((emit) => emit.toolCall("tc1", "click_save", { row_ids: [1] }), {
      name: "click_save",
      description: "save",
      parameters: { type: "object", "x-destructive": true },
      handler: () => "saved",
    });
    expect(root.querySelector(".confirm-args dt")?.textContent).toBe("Row ids");
  });
});
