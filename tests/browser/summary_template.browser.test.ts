import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import fixture from "../fixtures/summary_template.json";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * A filled summary template is text: an argument carrying markup lands on the
 * card head and the step row as the characters it is, never as elements.
 *
 * In the browser because a happy-dom parse is not a browser's, and the claim is
 * about what a browser would build from the label.
 */

const MARKUP = '<img src="x" onerror="window.summaryTemplateFired = true"><b>bold</b>';

beforeAll(() => {
  defineChat();
});

afterEach(() => {
  document.body.innerHTML = "";
});

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function mount(): AgUiChat {
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", "/agent/");
  el.setAttribute("placement", "embedded");
  el.setAttribute("data-tool-display", "grouped");
  el.setAttribute("data-tool-group-display", "full");
  el.style.width = "470px";
  el.style.height = "640px";
  let rounds = 0;
  el.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        if (rounds === 0) {
          emit.toolCall("tc1", "search_orders", { query: MARKUP, status: "open" });
        }
        rounds += 1;
        emit.runEnd();
      },
    }).agent;
  el.registerTool({
    name: "search_orders",
    description: "recorded",
    parameters: fixture.schemas.search_orders,
    handler: () => "ok",
  });
  document.body.appendChild(el);
  return el;
}

describe("a filled summary template", () => {
  it("puts an argument's markup on the card head and step row as text", async () => {
    const el = mount();
    const root = el.shadowRoot as ShadowRoot;
    const input = root.querySelector<HTMLTextAreaElement>(".input") as HTMLTextAreaElement;
    input.value = "go";
    root.querySelector<HTMLButtonElement>(".send")?.click();
    await settle();
    const head = root.querySelector('[part="tool-card-name"]');
    const row = root.querySelector('[part="tool-group-label"]');
    const expected = `Search orders for ${MARKUP} in open`;
    expect(head?.textContent).toBe(expected);
    expect(row?.textContent).toBe(expected);
    expect(head?.querySelector("img, b")).toBeNull();
    expect(row?.querySelector("img, b")).toBeNull();
    expect(root.querySelector("img[onerror], b")).toBeNull();
    expect((window as { summaryTemplateFired?: boolean }).summaryTemplateFired).toBeUndefined();
  });
});
