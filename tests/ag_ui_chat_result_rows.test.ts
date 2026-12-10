/**
 * A server tool's list result drawn as titled rows by the catalog's `result` roles, recorded
 * from django-ag-ui's tools view over a marked spec by `scripts/record_tools_fixture.py`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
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
