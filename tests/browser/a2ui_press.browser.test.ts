import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { A2UI_CATALOG } from "../../src/a2ui/a2ui_catalog.js";
import { registerA2ui } from "../../src/a2ui.js";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/** Where the focus goes when a press disables the button pressed, and where a refused press is said. */

const FORM = {
  a2ui_operations: [
    {
      version: "1.0",
      createSurface: {
        surfaceId: "s",
        catalogId: A2UI_CATALOG.catalogId,
        components: [
          { id: "root", component: "Card", child: "go" },
          {
            id: "go",
            component: "Button",
            child: "label",
            action: { event: { name: "submit", userMessage: "Submit it" } },
          },
          { id: "label", component: "Text", text: "Submit" },
        ],
      },
    },
  ],
};

const frames = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
};

/** A chat whose first run drew the form, and whose later ones stay open until `end`. */
async function drawn(width = 375) {
  let round = 0;
  let end: () => void = () => {};
  const handle = makeFakeAgent({
    script: async (emit) => {
      emit.runStart();
      round += 1;
      if (round === 1) {
        emit.activity("a2ui-surface", FORM, "surface-1");
      } else {
        await new Promise<void>((resolve) => {
          end = resolve;
        });
      }
      emit.runEnd();
    },
  });
  const chat = document.createElement(ELEMENT_TAG) as AgUiChat;
  chat.setAttribute("endpoint", "/agent/");
  chat.setAttribute("placement", "embedded");
  chat.style.cssText = `width: ${width}px; height: 600px`;
  chat.agentFactory = () => handle.agent;
  registerA2ui(chat);
  document.body.append(chat);
  const root = chat.shadowRoot as ShadowRoot;
  await chat.sendMessage("a form");
  const button = root.querySelector('[data-a2ui-id="go"] button') as HTMLButtonElement;
  await vi.waitFor(() => expect(button.disabled).toBe(false));
  return { chat, root, button, end: () => end() };
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("a press from the keyboard", () => {
  it("gives the focus back to the button once the run ends", async () => {
    const { root, button, chat, end } = await drawn();
    button.focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(chat.running).toBe(true));
    await frames();
    expect(button.disabled).toBe(true);
    expect(root.activeElement).toBeNull();

    end();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(root.activeElement).toBe(button);
  });

  it("leaves the focus where the person took it meanwhile", async () => {
    const { root, button, chat, end } = await drawn();
    button.focus();
    await userEvent.keyboard("{Enter}");
    await vi.waitFor(() => expect(chat.running).toBe(true));
    const input = root.querySelector(".input") as HTMLTextAreaElement;
    await userEvent.click(input);

    end();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(root.activeElement).toBe(input);
  });

  it("does not take the focus back into a field the run never disabled", async () => {
    const { root, button, chat, end } = await drawn();
    const input = root.querySelector(".input") as HTMLTextAreaElement;
    input.focus();
    void chat.sendMessage("more");
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    input.blur();

    end();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(root.activeElement).toBeNull();
  });
});

describe("a press the chat refuses", () => {
  it.each([240, 375])("is said under the surface, inside the panel, at %ipx", async (width) => {
    const { chat, root, button } = await drawn(width);
    vi.spyOn(chat, "run").mockResolvedValue(false);
    await userEvent.click(button);
    const line = await vi.waitFor(() => {
      const found = root.querySelector('[part~="a2ui-notice"][role="alert"]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    const drawnAt = line.getBoundingClientRect();
    const surface = root.querySelector('[part~="a2ui-surface"]') as HTMLElement;
    const panel = chat.getBoundingClientRect();
    expect(drawnAt.height).toBeGreaterThan(0);
    expect(drawnAt.top).toBeCloseTo(surface.getBoundingClientRect().bottom + 8, 0);
    expect(drawnAt.left).toBeGreaterThanOrEqual(panel.left);
    expect(drawnAt.right).toBeLessThanOrEqual(panel.right);
  });
});
