import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import type { ToolPayload } from "../src/ui/progress/tool_call_card.js";
import { type Emit, type FakeAgentHandle, makeFakeAgent } from "./helpers/fake_agent.js";

defineChat();

const LOGGED = "ag-ui-chat: formatToolPayload failed on the result of a call";

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function flush(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

function failingOnResults(payload: ToolPayload): null {
  if (payload.kind === "result") {
    throw new Error("formatter broke");
  }
  return null;
}

function mount(configure: (el: AgUiChat) => void): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", "full");
  el.formatToolPayload = failingOnResults;
  configure(el);
  document.body.appendChild(el);
  return el;
}

/** A chat whose first run plays `first` and whose later runs add nothing. */
function mountRunning(first: (emit: Emit) => void): { el: AgUiChat; agent: FakeAgentHandle } {
  let runs = 0;
  const agent = makeFakeAgent({
    script: (emit) => {
      emit.runStart();
      if (runs === 0) {
        first(emit);
      }
      runs += 1;
      emit.runEnd();
    },
  });
  const el = mount((element) => {
    element.agentFactory = () => agent.agent;
  });
  return { el, agent };
}

const cards = (el: AgUiChat) =>
  [...(el.shadowRoot as ShadowRoot).querySelectorAll<HTMLElement>(".tool-call")].map((card) => ({
    status: card.getAttribute("data-status"),
    openable: card.hasAttribute("data-has-result"),
    hidden: card.querySelector<HTMLElement>(".tool-call-section--result")?.hidden,
    result: card.querySelector(".tool-call-result dd")?.textContent,
  }));

const shown = (result: string) => ({ status: "done", openable: true, hidden: false, result });

describe("a chat whose formatter throws on a result", () => {
  it("carries the run on past the card", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { el } = mountRunning((emit) => {
      emit.toolCall("tc1", "count_orders", {});
      emit.toolResult("tc1", JSON.stringify({ count: 1 }));
      emit.toolCall("tc2", "count_orders", {});
      emit.toolResult("tc2", JSON.stringify({ count: 2 }));
      emit.textStart("m1");
      emit.textEnd("Three in all.", "m1");
    });

    await el.sendMessage("count");
    await flush();

    expect(cards(el)).toEqual([shown("1"), shown("2")]);
    expect(el.shadowRoot?.textContent).toContain("Three in all.");
    expect(error.mock.calls).toEqual([
      [LOGGED, expect.any(Error)],
      [LOGGED, expect.any(Error)],
    ]);
  });

  it("tells the agent what a client tool returned, not that it failed", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { el, agent } = mountRunning((emit) => {
      emit.toolCall("tc1", "count_users", {});
    });
    el.registerTool({
      name: "count_users",
      description: "count",
      parameters: { type: "object" },
      handler: () => ({ count: 42 }),
    });

    await el.sendMessage("count");
    await flush();

    expect(agent.runParams).toHaveLength(2);
    expect(agent.messages.filter((m) => m.role === "tool").map((m) => m.content)).toEqual([
      '{"count":42}',
    ]);
    expect(cards(el)).toEqual([shown("42")]);
    expect(error.mock.calls).toEqual([[LOGGED, expect.any(Error)]]);
  });

  it("draws the whole of a restored transcript", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = new SessionStorageStore("/agent/");
    const call = (id: string) => ({
      id,
      type: "function",
      function: { name: "count_orders", arguments: "{}" },
    });
    store.saveMessages(store.threadId(), [
      { id: "u-1", role: "user", content: "count" },
      { id: "a-1", role: "assistant", toolCalls: [call("tc1"), call("tc2")] },
      { id: "t-1", role: "tool", toolCallId: "tc1", content: '{"count":1}' },
      { id: "t-2", role: "tool", toolCallId: "tc2", content: '{"count":2}' },
      { id: "a-2", role: "assistant", content: "Three in all." },
    ] as never);

    const el = mount((element) => {
      element.conversationStore = store;
    });
    await flush();

    expect(cards(el)).toEqual([shown("1"), shown("2")]);
    expect(el.shadowRoot?.textContent).toContain("Three in all.");
    expect(error.mock.calls).toEqual([
      [LOGGED, expect.any(Error)],
      [LOGGED, expect.any(Error)],
    ]);
  });
});
