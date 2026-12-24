/**
 * A card that asks, drawn before the tool catalog lands. The catalog is django-spec-agents' own,
 * recorded by `scripts/record_tool_arguments_fixture.py`.
 */

import type { Interrupt, Message } from "@ag-ui/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import {
  type ClientConversationStore,
  SessionStorageStore,
} from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { ClientTool } from "../src/tools/client_tool_registry.js";
import fixture from "./fixtures/tool_arguments.json";
import { type Emit, type FakeAgentHandle, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

const ARGS = {
  customer_ref: "C-9",
  status: "open",
  trace_id: "t-1",
  due_date: "2026-03-04",
};

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

/** Answer each catalog fetch only when its own `land` is called, in the order they were made. */
function holdCatalog(): ((catalog?: unknown) => Promise<void>)[] {
  const landings: ((catalog?: unknown) => Promise<void>)[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      let answer: (value: unknown) => void = () => {};
      const response = new Promise<unknown>((resolve) => {
        answer = resolve;
      });
      landings.push(async (catalog: unknown = fixture.catalog) => {
        answer({ json: () => Promise.resolve(catalog) });
        await flush();
      });
      return response;
    }),
  );
  return landings;
}

function resumed(handle: FakeAgentHandle): { readonly payload?: unknown }[] {
  return handle.runParams[1]?.resume as { readonly payload?: unknown }[];
}

function payload(handle: FakeAgentHandle): unknown {
  return resumed(handle)[0]?.payload;
}

interface Gated {
  readonly args?: Record<string, unknown>;
  readonly name?: string;
  readonly calls?: number;
}

function gating({ args = ARGS, name = "file_ticket", calls = 1 }: Gated): FakeAgentHandle {
  const ids = Array.from({ length: calls }, (_, at) => `tc${at + 1}`);
  return makeFakeAgent({
    script: (emit: Emit, params) => {
      emit.runStart();
      if (params.resume === undefined) {
        for (const id of ids) {
          emit.toolCall(id, name, args);
        }
        emit.interrupt(
          ids.map((id) => ({ id: `int-${id}`, reason: "tool_call", toolCallId: id }) as never),
        );
        return;
      }
      emit.runEnd();
    },
  });
}

function element(handle: FakeAgentHandle, edits = true): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tools-url", "/agent/tools/");
  el.agentFactory = () => handle.agent;
  el.approveWithEdits = edits;
  return el;
}

async function send(el: AgUiChat): Promise<ShadowRoot> {
  const root = el.shadowRoot as ShadowRoot;
  const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
  input.value = "go";
  root.querySelector<HTMLButtonElement>(".send")?.click();
  await flush();
  return root;
}

async function ask(gated: Gated = {}, edits = true) {
  const landings = holdCatalog();
  const handle = gating(gated);
  const el = element(handle, edits);
  document.body.appendChild(el);
  await flush();
  const root = await send(el);
  return { el, root, handle, land: landings[0] as (catalog?: unknown) => Promise<void> };
}

function find<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  expect(found, selector).not.toBeNull();
  return found as T;
}

function texts(root: ParentNode, selector: string): (string | null)[] {
  return [...root.querySelectorAll(selector)].map((node) => node.textContent);
}

const LISTED = ".approval-edit > .tool-call-fields .tool-call-field-label";
const VALUES = ".approval-edit > .tool-call-fields .tool-call-field-value";

describe("an approval card drawn before the catalog lands", () => {
  it("takes the titles, formats and choice labels, and drops the hidden argument", async () => {
    const { root, land } = await ask();
    expect(texts(root, LISTED)).toEqual(["Customer ref", "Status", "Trace id", "Due date"]);
    expect(texts(root, VALUES)).toContain("2026-03-04");

    await land();
    expect(texts(root, LISTED)).toEqual(["Customer", "Status", "Due date"]);
    expect(texts(root, VALUES)).toContain("Awaiting reply");
    expect(texts(root, VALUES)).not.toContain("2026-03-04");
    expect(root.querySelectorAll(".approval-mode--fields")).toHaveLength(1);
  });

  it("offers a field per argument, and sends the hidden one back as it was", async () => {
    const { root, land, handle } = await ask();
    expect(root.querySelector(".approval-mode--fields")).toBeNull();

    await land();
    find(root, ".approval-mode--fields").click();
    expect(texts(root, ".approval-field-label")).toEqual(["Customer", "Status", "Due date"]);
    find<HTMLInputElement>(root, '.approval-field[data-key="customer_ref"] input').value = "C-10";
    find(root, ".approval-btn--approve").click();
    await flush();
    expect(payload(handle)).toEqual({
      approved: true,
      editedArgs: { ...ARGS, customer_ref: "C-10" },
    });
  });

  it("keeps what was typed in the JSON field, which holds the real arguments", async () => {
    const { root, land, handle } = await ask();
    find(root, ".approval-mode--json").click();
    const field = find<HTMLTextAreaElement>(root, ".approval-args");
    const typed = JSON.stringify({ ...ARGS, customer_ref: "C-11" });
    field.value = typed;
    field.focus();
    field.setSelectionRange(3, 5);

    await land();
    expect(find(root, ".approval-args")).toBe(field);
    expect(field.value).toBe(typed);
    expect(field.hidden).toBe(false);
    expect(root.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([3, 5]);
    expect(find(root, ".approval-modes").hidden).toBe(true);
    find(root, ".approval-btn--approve").click();
    await flush();
    expect(payload(handle)).toEqual({
      approved: true,
      editedArgs: JSON.parse(typed),
    });
  });

  it("keeps the control characters spelled out", async () => {
    const { root, land } = await ask({ args: { customer_ref: "C\u007f9", trace_id: "t" } });
    await land();
    expect(texts(root, VALUES)).toEqual(["C\\u007f9"]);
  });

  it("shows the JSON field, as a card drawn later would, when every argument turns out hidden", async () => {
    const { root, land, handle } = await ask({ args: { trace_id: "t" } });
    find(root, ".approval-mode--json").focus();
    await land();
    expect(find(root, ".approval-args").hidden).toBe(false);
    expect(find(root, ".approval-modes").hidden).toBe(true);
    expect(find(root, ".approval-edit > .tool-call-fields").hidden).toBe(true);
    expect(root.activeElement).toBe(find(root, ".approval"));
    find<HTMLTextAreaElement>(root, ".approval-args").value = '{"trace_id":"u"}';
    find(root, ".approval-btn--approve").click();
    await flush();
    expect(payload(handle)).toEqual({
      approved: true,
      editedArgs: { trace_id: "u" },
    });
  });

  it("is left alone by a catalog that changes nothing about it", async () => {
    const { root, land } = await ask();
    const list = find(root, ".approval-edit > .tool-call-fields");
    const json = find(root, ".approval-mode--json");
    json.focus();
    await land([{ name: "ping", summary: "Ping" }]);
    expect(find(root, ".approval-edit > .tool-call-fields")).toBe(list);
    expect(root.activeElement).toBe(json);
  });

  it("leaves a card without edits as it was", async () => {
    const { root, land } = await ask({}, false);
    await land();
    expect(root.querySelector(".approval-edit")).toBeNull();
  });

  it("stays answered when answered before the catalog lands, beside one still asking", async () => {
    const { root, land, handle } = await ask({ calls: 2 });
    const [first, second] = [...root.querySelectorAll<HTMLElement>(".approval")] as [
      HTMLElement,
      HTMLElement,
    ];
    find(first, ".approval-btn--approve").click();
    await flush();
    const record = first.innerHTML;

    await land();
    expect(first.innerHTML).toBe(record);
    expect(first.getAttribute("data-resolved")).toBe("approved");
    expect(find<HTMLButtonElement>(first, ".approval-btn--approve").disabled).toBe(true);
    expect(texts(second, LISTED)).toEqual(["Customer", "Status", "Due date"]);
    find(first, ".approval-btn--deny").click();
    find(second, ".approval-btn--approve").click();
    await flush();
    expect(handle.runParams).toHaveLength(2);
    expect(resumed(handle).map((entry) => entry.payload)).toEqual([
      { approved: true },
      { approved: true },
    ]);
  });

  it("stays denied when the run was stopped before the catalog lands", async () => {
    const { el, root, land, handle } = await ask();
    el.stop();
    await flush();
    const record = find(root, ".approval").innerHTML;
    await land();
    expect(find(root, ".approval").innerHTML).toBe(record);
    expect(find(root, ".approval").getAttribute("data-resolved")).toBe("denied");
    expect(handle.runParams).toHaveLength(1);
  });

  it("reads the catalog when it draws after a host renderer that failed", async () => {
    const landings = holdCatalog();
    const el = element(gating({}));
    let fail: (error: Error) => void = () => {};
    el.approvalRenderer = () =>
      new Promise<boolean>((_resolve, reject) => {
        fail = reject;
      });
    vi.spyOn(console, "error").mockImplementation(() => {});
    document.body.appendChild(el);
    await flush();
    const root = await send(el);
    await landings[0]?.();
    fail(new Error("renderer broke"));
    await flush();
    expect(texts(root, LISTED)).toEqual(["Customer", "Status", "Due date"]);
  });
});

describe("an open field form, when a later catalog lands under it", () => {
  /** A first fetch still out when `reload()` asks again, so two catalogs land on one card. */
  async function edited(later: Record<string, unknown>) {
    const landings = holdCatalog();
    const handle = gating({});
    const el = element(handle);
    document.body.appendChild(el);
    await flush();
    void el.reload();
    await flush();
    await landings[1]?.();
    const root = await send(el);
    find(root, ".approval-mode--fields").click();
    // Only the later catalog is still out.
    const catalog = [{ name: "file_ticket", summary: "File a ticket", arguments: later }];
    return { root, handle, land: () => landings[0]?.(catalog) as Promise<void> };
  }

  const field = <T extends HTMLElement = HTMLInputElement>(root: ShadowRoot, key: string) =>
    find<T>(root, `.approval-field[data-key="${key}"] .approval-field-input`);

  it("keeps what was typed under the new label, and drops a field now hidden", async () => {
    const { root, land, handle } = await edited({
      customer_ref: { title: "Client" },
      status: { "x-hidden": true },
      trace_id: { "x-hidden": true },
    });
    field(root, "customer_ref").value = "C-12";
    field<HTMLSelectElement>(root, "status").selectedIndex = 1;

    await land();
    expect(texts(root, ".approval-field-label")).toEqual(["Client", "Due date"]);
    expect(field(root, "customer_ref").value).toBe("C-12");
    // A field nobody touched takes the new description: the date is text without its format.
    expect(field(root, "due_date").type).toBe("text");
    expect(find(root, ".approval-edit > .tool-call-fields").hidden).toBe(true);
    find(root, ".approval-btn--approve").click();
    await flush();
    // The hidden argument goes back as it came, edited or not.
    expect(payload(handle)).toEqual({
      approved: true,
      editedArgs: { ...ARGS, customer_ref: "C-12" },
    });
  });

  it("renames the field its refusal names, and takes the refusal away with the field", async () => {
    const { root, land } = await edited({
      due_date: { title: "Deadline", format: "date" },
    });
    field(root, "due_date").value = "";
    find(root, ".approval-btn--approve").click();
    expect(find(root, ".approval-error").textContent).toContain("Due date");

    await land();
    expect(find(root, ".approval-error").textContent).toContain("Deadline");
    expect(find(root, ".approval-error").hidden).toBe(false);
    expect(field(root, "due_date").getAttribute("aria-invalid")).toBe("true");
  });

  it("clears a refusal once its field is hidden", async () => {
    const { root, land } = await edited({ due_date: { "x-hidden": true } });
    field(root, "due_date").value = "";
    find(root, ".approval-btn--approve").click();
    await land();
    expect(find(root, ".approval-error").hidden).toBe(true);
  });

  it("keeps the same controls when the later catalog says the same", async () => {
    const same = (fixture.catalog[0] as { arguments: Record<string, unknown> }).arguments;
    const { root, land } = await edited(same);
    const control = field(root, "customer_ref");
    await land();
    expect(field(root, "customer_ref")).toBe(control);
  });

  it("keeps the form it has when the later catalog allows none", async () => {
    const hidden = { "x-hidden": true };
    const { root, land } = await edited({
      customer_ref: hidden,
      status: hidden,
      trace_id: hidden,
      due_date: hidden,
    });
    field(root, "customer_ref").value = "C-13";
    await land();
    expect(field(root, "customer_ref").value).toBe("C-13");
  });
});

/** A host's store of one thread parked on an approval. */
function hostStore(history: Message[], parked: Interrupt[]): ClientConversationStore {
  const inner = new SessionStorageStore("parked");
  inner.saveMessages("t-approve", history);
  return {
    threadId: () => inner.threadId(),
    newThread: () => inner.newThread(),
    loadMessages: (id) => Promise.resolve(inner.loadMessages(id)),
    saveMessages: (id, messages) => inner.saveMessages(id, messages),
    loadCheckpoint: (id) => inner.loadCheckpoint(id),
    saveCheckpoint: (id, checkpoint) => inner.saveCheckpoint(id, checkpoint),
    clear: (id) => inner.clear(id),
    listThreads: () => Promise.resolve([]),
    setActiveThread: (id) => inner.setActiveThread(id),
    renameThread: (id, title) => inner.renameThread(id, title),
    waitingInterrupts: () => Promise.resolve(parked),
  };
}

describe("a parked approval restored before the catalog lands", () => {
  it("takes the catalog's titles", async () => {
    const landings = holdCatalog();
    const call = { name: "file_ticket", arguments: JSON.stringify(ARGS) };
    const history: Message[] = [
      { id: "u-1", role: "user", content: "file it" },
      {
        id: "a-1",
        role: "assistant",
        toolCalls: [{ id: "tc1", type: "function", function: call }],
      },
    ];
    const parked: Interrupt[] = [
      { id: "int-tc1", reason: "tool_call", toolCallId: "tc1", metadata: { kind: "approval" } },
    ];
    const el = element(gating({}));
    el.conversationStore = hostStore(history, parked);
    document.body.appendChild(el);
    await flush();
    void el.switchThread("t-approve");
    const root = el.shadowRoot as ShadowRoot;
    await vi.waitFor(() => expect(texts(root, LISTED)).toContain("Trace id"));

    await landings[0]?.();
    expect(texts(root, LISTED)).toEqual(["Customer", "Status", "Due date"]);
  });
});

describe("a confirmation card drawn before the catalog lands", () => {
  // Its own schema says nothing about an argument, so the catalog's description is the one used.
  const tool: ClientTool = {
    name: "file_ticket",
    description: "File a ticket",
    parameters: {
      type: "object",
      properties: { customer_ref: { type: "string" } },
      "x-destructive": true,
    },
    handler: () => null,
  };

  async function confirm(args: Record<string, unknown> = ARGS, host?: Partial<AgUiChat>) {
    const landings = holdCatalog();
    const handle = makeFakeAgent({
      script: (emit, _params) => {
        emit.runStart();
        emit.toolCall("tc1", "file_ticket", args);
        emit.runEnd();
      },
    });
    const el = element(handle);
    Object.assign(el, host);
    document.body.appendChild(el);
    el.registerTool(tool);
    await flush();
    const root = await send(el);
    return { root, land: landings[0] as () => Promise<void> };
  }

  const asked = (root: ShadowRoot) => texts(root, ".confirm-args .tool-call-field-label");

  it("takes the catalog's titles and drops the hidden argument", async () => {
    const { root, land } = await confirm();
    expect(asked(root)).toContain("Trace id");
    await land();
    expect(asked(root)).toEqual(["Customer", "Status", "Due date"]);
    expect(root.querySelectorAll(".confirm .tool-call-raw-toggle")).toHaveLength(1);
  });

  it("keeps View raw pressed and focused", async () => {
    const { root, land } = await confirm();
    const toggle = find(root, ".confirm .tool-call-raw-toggle");
    toggle.click();
    toggle.focus();
    await land();
    const redrawn = find(root, ".confirm .tool-call-raw-toggle");
    expect(redrawn.getAttribute("aria-pressed")).toBe("true");
    expect(root.activeElement).toBe(redrawn);
    expect(find(root, ".confirm-args").textContent).toContain('"trace_id"');
    redrawn.click();
    expect(asked(root)).toEqual(["Customer", "Status", "Due date"]);
  });

  it("shows the exact text, as a card drawn later would, when every argument turns out hidden", async () => {
    const { root, land } = await confirm({ trace_id: "t" });
    find(root, ".confirm .tool-call-raw-toggle").focus();
    await land();
    expect(root.querySelector(".confirm .tool-call-raw-toggle")).toBeNull();
    expect(find(root, ".confirm-args").textContent).toContain('"trace_id"');
    expect(root.activeElement).toBe(find(root, ".confirm"));
  });

  it("is left alone by a catalog that changes nothing about it", async () => {
    const { root, land } = await confirm({ note: "hi" });
    const list = find(root, ".confirm-args .tool-call-fields");
    await land();
    expect(find(root, ".confirm-args .tool-call-fields")).toBe(list);
  });

  it("is not redrawn once answered, when the catalog lands later", async () => {
    const { root, land } = await confirm();
    const card = find(root, ".confirm");
    find(card, ".confirm-btn--confirm").click();
    await flush();
    const record = card.innerHTML;

    await land();

    expect(card.innerHTML).toBe(record);
  });

  it("leaves what the host's formatter drew", async () => {
    const formatToolPayload = vi.fn(() => "drawn by the host");
    const { root, land } = await confirm(ARGS, { formatToolPayload });
    const calls = formatToolPayload.mock.calls.length;
    await land();
    expect(find(root, ".confirm-args").textContent).toBe("drawn by the host");
    expect(formatToolPayload).toHaveBeenCalledTimes(calls);
  });
});
