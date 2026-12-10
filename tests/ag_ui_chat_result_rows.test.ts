/**
 * A server tool's list result drawn as titled rows by the catalog's `result` roles, recorded
 * from django-ag-ui's tools view over a marked spec by `scripts/record_tools_fixture.py`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import recorded from "./fixtures/tools.json";
import { type Emit, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

const RESULT = JSON.stringify({
  items: [
    { id: 41, number: "INV-1", due_at: "2026-03-01T09:30:00+00:00", note: "first" },
    { id: 42, number: "INV-2", due_at: "2026-04-01T09:30:00+00:00", note: "second" },
  ],
});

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

async function run(
  calls: (emit: Emit) => void,
  configure: (el: AgUiChat) => void = () => {},
): Promise<ShadowRoot> {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ json: () => Promise.resolve(recorded.answers.catalog.body) }),
  );
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("data-tools-url", "/agent/tools/");
  configure(el);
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

/** Stub the catalog fetch to answer only when the returned function is called. */
function deferCatalog(): () => void {
  let land: () => void = () => {};
  const body = new Promise<unknown>((resolve) => {
    land = () => resolve(recorded.answers.catalog.body);
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(() => body.then((json) => ({ json: () => Promise.resolve(json) }))),
  );
  return land;
}

function mount(configure: (el: AgUiChat) => void = () => {}): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.setAttribute("data-tools-url", "/agent/tools/");
  configure(el);
  document.body.appendChild(el);
  return el;
}

const titles = (root: ShadowRoot) =>
  [...root.querySelectorAll(".tool-call-result .tool-call-row-title")].map((t) => t.textContent);

const result = (root: ShadowRoot) => root.querySelector<HTMLElement>(".tool-call-result");

describe("a server tool's list result under the catalog's result roles", () => {
  it("draws one titled row per item, reads no handle out, and keeps View raw", async () => {
    const root = await run((emit) => {
      emit.toolCall("tc1", "list_invoices", {});
      emit.toolResult("tc1", RESULT);
    });
    const region = result(root);
    const titles = [...(region?.querySelectorAll(".tool-call-row-title") ?? [])].map(
      (title) => title.textContent,
    );
    expect(titles).toEqual(["INV-1", "INV-2"]);
    expect(region?.textContent).not.toContain("41");
    expect(region?.textContent).toContain("2026-03-01T09:30:00+00:00");

    root
      .querySelector<HTMLButtonElement>(".tool-call-section--result .tool-call-raw-toggle")
      ?.click();
    expect(region?.querySelector(".tool-call-rows")).toBeNull();
    expect(region?.textContent).toContain('"id": 41');
  });

  it("leaves a tool whose entry has no result drawn as before", async () => {
    const root = await run((emit) => {
      emit.toolCall("tc1", "list_open_orders", {});
      emit.toolResult("tc1", RESULT);
    });
    expect(result(root)?.querySelector(".tool-call-rows")).toBeNull();
    expect(result(root)?.querySelector(".tool-call-field")?.getAttribute("data-key")).toBe("items");
  });

  it("yields to the host's formatToolPayload", async () => {
    const root = await run(
      (emit) => {
        emit.toolCall("tc1", "list_invoices", {});
        emit.toolResult("tc1", RESULT);
      },
      (el) => {
        el.formatToolPayload = (payload) => (payload.kind === "result" ? "host" : null);
      },
    );
    expect(result(root)?.textContent).toBe("host");
  });
});

describe("a catalog that lands after the card settled", () => {
  it("redraws a restored thread's result as titled rows", async () => {
    const land = deferCatalog();
    const store = new SessionStorageStore("/agent/");
    store.saveMessages(store.threadId(), [
      { id: "u-1", role: "user", content: "list" },
      {
        id: "a-1",
        role: "assistant",
        toolCalls: [
          { id: "tc1", type: "function", function: { name: "list_invoices", arguments: "{}" } },
        ],
      },
      { id: "t-1", role: "tool", toolCallId: "tc1", content: RESULT },
    ] as never);
    const el = mount((element) => {
      element.conversationStore = store;
    });
    await flush();
    const root = el.shadowRoot as ShadowRoot;
    expect(root.querySelector(".tool-call-result .tool-call-field")).not.toBeNull();
    expect(titles(root)).toEqual([]);

    land();
    await flush();
    expect(titles(root)).toEqual(["INV-1", "INV-2"]);
    expect(root.querySelectorAll(".tool-call-section--result .tool-call-raw-toggle")).toHaveLength(
      1,
    );
  });

  it("redraws a card settled live before the catalog landed", async () => {
    const land = deferCatalog();
    const el = mount((element) => {
      element.agentFactory = () =>
        makeFakeAgent({
          script: (emit) => {
            emit.runStart();
            emit.toolCall("tc1", "list_invoices", {});
            emit.toolResult("tc1", RESULT);
            emit.runEnd();
          },
        }).agent;
    });
    await flush();
    const root = el.shadowRoot as ShadowRoot;
    await el.sendMessage("go");
    await flush();
    expect(result(root)).not.toBeNull();
    expect(titles(root)).toEqual([]);

    land();
    await flush();
    expect(titles(root)).toEqual(["INV-1", "INV-2"]);
  });
});

describe("a late catalog's redraw across several settled cards", () => {
  const SECOND = JSON.stringify({ items: [{ id: 43, number: "INV-3", note: "third" }] });

  function restore(): void {
    const store = new SessionStorageStore("/agent/");
    const call = (id: string) => ({
      id: `a-${id}`,
      role: "assistant",
      toolCalls: [{ id, type: "function", function: { name: "list_invoices", arguments: "{}" } }],
    });
    store.saveMessages(store.threadId(), [
      { id: "u-1", role: "user", content: "list" },
      call("tc1"),
      { id: "t-1", role: "tool", toolCallId: "tc1", content: RESULT },
      call("tc2"),
      { id: "t-2", role: "tool", toolCallId: "tc2", content: SECOND },
    ] as never);
  }

  async function settle(
    formatToolPayload: AgUiChat["formatToolPayload"],
  ): Promise<{ root: ShadowRoot; land: () => void }> {
    const land = deferCatalog();
    restore();
    const el = mount((element) => {
      element.conversationStore = new SessionStorageStore("/agent/");
      element.formatToolPayload = formatToolPayload;
    });
    await flush();
    return { root: el.shadowRoot as ShadowRoot, land };
  }

  const secondTitles = (root: ShadowRoot) =>
    [
      ...(root.querySelectorAll(".tool-call-result")[1]?.querySelectorAll(".tool-call-row-title") ??
        []),
    ].map((title) => title.textContent);

  it("redraws a card whose formatter started drawing while raw was shown, and the next card", async () => {
    const error = vi.spyOn(console, "error");
    let drawing = false;
    const { root, land } = await settle((payload) =>
      drawing && payload.kind === "result" && payload.text === RESULT ? "host" : null,
    );
    root
      .querySelector<HTMLButtonElement>(".tool-call-section--result .tool-call-raw-toggle")
      ?.click();
    drawing = true;
    land();
    await flush();
    expect(result(root)?.textContent).toBe("host");
    expect(error).not.toHaveBeenCalled();
    expect(secondTitles(root)).toEqual(["INV-3"]);
  });

  it("logs a formatter that throws on one card's redraw and still redraws the next", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let throwing = false;
    const { root, land } = await settle((payload) => {
      if (throwing && payload.kind === "result" && payload.text === RESULT) {
        throw new Error("formatter broke");
      }
      return null;
    });
    throwing = true;
    land();
    await flush();
    expect(error).toHaveBeenCalledTimes(1);
    expect(secondTitles(root)).toEqual(["INV-3"]);
  });
});

describe("a tool card's numbers in the chat's language", () => {
  it("draws the arguments' and the result's fractions in the chat's lang", async () => {
    const root = await run(
      (emit) => {
        emit.toolCall("tc1", "list_open_orders", { ratio: 1.5 });
        emit.toolResult("tc1", JSON.stringify({ elapsed_ms: 1234.5678, count: 3 }));
      },
      (el) => el.setAttribute("lang", "de"),
    );
    const value = (region: string, key: string) =>
      root.querySelector(`.tool-call-${region} [data-key="${key}"] dd`)?.textContent;
    expect(value("args", "ratio")).toBe("1,5");
    expect(value("result", "elapsed_ms")).toBe("1234,57");
    expect(value("result", "count")).toBe("3");
  });
});

describe("a linked spec's rows", () => {
  it("draw titled rows with no affordances field, which the catalog marks a handle", async () => {
    const root = await run((emit) => {
      emit.toolCall("tc1", "list_payable_invoices", {});
      emit.toolResult(
        "tc1",
        JSON.stringify({
          items: [
            {
              id: 41,
              number: "INV-1",
              due_at: "2026-03-01T09:30:00+00:00",
              affordances: { pay: { available: true } },
            },
            {
              id: 42,
              number: "INV-2",
              due_at: "2026-04-01T09:30:00+00:00",
              affordances: { pay: { available: false, code: "paid", reason: "Already paid." } },
            },
          ],
        }),
      );
    });
    const rows = [...root.querySelectorAll(".tool-call-result .tool-call-row")];
    expect(rows.map((row) => row.querySelector(".tool-call-row-title")?.textContent)).toEqual([
      "INV-1",
      "INV-2",
    ]);
    for (const row of rows) {
      expect(row.querySelector('[data-key="affordances"]')).toBeNull();
      expect(row.textContent).not.toContain("Affordances");
    }
  });
});
