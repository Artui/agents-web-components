/**
 * Blank strings on the cards that ask, measured: the confirmation and a saved widget's question,
 * whose list has a stylesheet of its own. Spaces inside the quotes must not collapse to one.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG, WIDGET_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { AgUiWidget } from "../../src/widget/ag_ui_widget.js";
import { defineWidget } from "../../src/widget/define_widget.js";
import recorded from "../fixtures/widgets.json";
import { makeFakeAgent } from "../helpers/fake_agent.js";

defineChat();
defineWidget();

const ARGS = { one: " ", three: "   ", breaks: "\n" };

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

async function confirmation(): Promise<ShadowRoot> {
  const element = document.createElement(ELEMENT_TAG) as AgUiChat;
  element.setAttribute("endpoint", "/agent/");
  element.setAttribute("placement", "embedded");
  element.style.width = "360px";
  element.style.height = "600px";
  element.agentFactory = () =>
    makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("w1", "send", ARGS);
        emit.runEnd();
      },
    }).agent;
  document.body.append(element);
  element.registerTool({
    name: "send",
    description: "Send",
    parameters: { type: "object", "x-destructive": true },
    handler: () => "sent",
  });
  element.sendMessage("go");
  const root = element.shadowRoot as ShadowRoot;
  await vi.waitFor(() => expect(root.querySelector(".confirm dd")).not.toBeNull());
  return root;
}

async function widgetQuestion(): Promise<ShadowRoot> {
  const consent = structuredClone(recorded.consent.body) as { consent: { arguments: unknown } };
  consent.consent.arguments = ARGS;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), location.href).pathname;
      const body = path.endsWith("/actions/")
        ? consent
        : path.endsWith("/refresh/")
          ? { paths: [], errors: [] }
          : recorded.detail.body;
      return new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  const element = document.createElement(WIDGET_TAG) as AgUiWidget;
  element.setAttribute("data-widgets-url", "/widgets/");
  element.setAttribute("widget-id", "1");
  element.style.width = "360px";
  element.catalog = { catalogId: recorded.detail.body.catalogId, components: {}, renderers: {} };
  document.body.append(element);
  const root = element.shadowRoot as ShadowRoot;
  await vi.waitFor(() => expect(root.querySelector('[part~="surface"] button')).not.toBeNull());
  root.querySelector<HTMLButtonElement>('[part~="surface"] button')?.click();
  await vi.waitFor(() => expect(root.querySelector('[part~="consent"] dd')).not.toBeNull());
  return root;
}

/** How wide the characters of a cell's text are drawn. */
function drawnWidth(cell: Element): number {
  const range = document.createRange();
  range.selectNodeContents(cell);
  return range.getBoundingClientRect().width;
}

describe.each([
  ["the confirmation", confirmation, ".confirm"],
  ["a saved widget's question", widgetQuestion, '[part~="consent"]'],
] as const)("a blank string on %s", (_, draw, card) => {
  it("is drawn as its JSON text, every space of it kept", async () => {
    const root = await draw();
    const cells = [...root.querySelectorAll(`${card} dd`)];

    expect(cells.map((cell) => cell.textContent)).toEqual(['" "', '"   "', String.raw`"\n"`]);
    const [one, three] = cells.map(drawnWidth) as [number, number];
    // Two spaces more: collapsed, the two would measure alike.
    expect(three).toBeGreaterThan(one + 4);
  });
});
