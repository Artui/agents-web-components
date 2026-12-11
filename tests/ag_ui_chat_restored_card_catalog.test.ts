import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../src/constants.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { SessionStorageStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import fixture from "./fixtures/tool_arguments.json";

defineChat();

const ARGS = { customer_ref: "C-9", status: "open", trace_id: "t-1" };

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

/** Stub the catalog fetch to answer only when the returned function is called. */
function deferCatalog(): () => void {
  let land: () => void = () => {};
  const body = new Promise<unknown>((resolve) => {
    land = () => resolve(fixture.catalog);
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(() => body.then((json) => ({ json: () => Promise.resolve(json) }))),
  );
  return land;
}

function restore(ids: readonly string[]): SessionStorageStore {
  const store = new SessionStorageStore("/agent/");
  const arguments_ = JSON.stringify(ARGS);
  store.saveMessages(store.threadId(), [
    { id: "u-1", role: "user", content: "file it" },
    ...ids.flatMap((id) => [
      {
        id: `a-${id}`,
        role: "assistant",
        toolCalls: [
          { id, type: "function", function: { name: "file_ticket", arguments: arguments_ } },
        ],
      },
      { id: `t-${id}`, role: "tool", toolCallId: id, content: "{}" },
    ]),
  ] as never);
  return store;
}

async function mount(display: string, ids: readonly string[]): Promise<ShadowRoot> {
  const store = restore(ids);
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("data-start-open", "");
  el.setAttribute("data-tool-display", display);
  el.setAttribute("data-tools-url", "/agent/tools/");
  el.conversationStore = store;
  document.body.appendChild(el);
  await flush();
  return el.shadowRoot as ShadowRoot;
}

const texts = (root: ShadowRoot, selector: string) =>
  [...root.querySelectorAll(selector)].map((node) => node.textContent);

describe("a restored card under a catalog that lands after it", () => {
  it("takes the catalog's label on the card and the group's row", async () => {
    const land = deferCatalog();
    const root = await mount("grouped", ["tc1"]);
    expect(texts(root, ".tool-call-name")).toEqual(["File ticket"]);
    expect(texts(root, ".tool-group-label")).toEqual(["File ticket"]);

    land();
    await flush();
    expect(texts(root, ".tool-call-name")).toEqual(["File a ticket"]);
    expect(texts(root, ".tool-group-label")).toEqual(["File a ticket"]);
  });

  it("keeps the repeat ordinal beside the new label", async () => {
    const land = deferCatalog();
    const root = await mount("grouped", ["tc1", "tc2"]);
    land();
    await flush();
    expect(texts(root, ".tool-call-name")).toEqual(["File a ticket", "File a ticket"]);
    expect(texts(root, ".tool-call-repeat")).toEqual(["(2)"]);
  });

  it("draws the arguments with the catalog's titles, choices and hidden keys", async () => {
    const land = deferCatalog();
    const root = await mount("full", ["tc1"]);
    const labels = () => texts(root, ".tool-call-args .tool-call-field-label");
    expect(labels()).toContain("Customer ref");
    expect(labels()).toHaveLength(3);

    land();
    await flush();
    expect(labels()).toEqual(["Customer", "Status"]);
    expect(root.querySelector(".tool-call-args")?.textContent).toContain("Awaiting reply");
    expect(root.querySelectorAll(".tool-call-section--args .tool-call-raw-toggle")).toHaveLength(1);
  });
});
