import { afterEach, describe, expect, it, vi } from "vitest";
import { ELEMENT_TAG } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import { makeFakeAgent } from "../helpers/fake_agent.js";

/**
 * A card that asks takes its titles when the tool catalog lands, and grows. A browser test
 * because happy-dom lays nothing out, so it has no end of the transcript to stay at.
 */

defineChat();

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

/** A title long enough to wrap over many lines. */
const TITLE = "The customer this ticket is filed for ".repeat(8);

describe("a catalog that lands under a card that asks", () => {
  it("keeps the transcript at its end when the redraw makes the card taller", async () => {
    let land = (): void => {};
    const response = new Promise<Response>((resolve) => {
      land = () =>
        resolve(
          Response.json([
            { name: "file_ticket", summary: "File", arguments: { customer_ref: { title: TITLE } } },
          ]),
        );
    });
    vi.stubGlobal("fetch", () => response);
    const handle = makeFakeAgent({
      script: (emit) => {
        emit.runStart();
        emit.toolCall("tc1", "file_ticket", { customer_ref: "C-9" });
        emit.interrupt([{ id: "int-tc1", reason: "tool_call", toolCallId: "tc1" } as never]);
      },
    });
    const el = document.createElement(ELEMENT_TAG) as AgUiChat;
    el.setAttribute("endpoint", "/agent/");
    el.setAttribute("data-start-open", "");
    el.setAttribute("data-tools-url", "/agent/tools/");
    el.style.cssText = "width: 400px; height: 420px";
    el.approveWithEdits = true;
    el.agentFactory = () => handle.agent;
    document.body.append(el);
    const root = el.shadowRoot as ShadowRoot;
    void el.sendMessage("file it");
    await expect.poll(() => root.querySelector(".approval")).not.toBeNull();
    const messages = root.querySelector(".messages") as HTMLElement;
    const below = () => messages.scrollHeight - messages.scrollTop - messages.clientHeight;
    await expect.poll(below).toBeLessThan(2);
    const height = messages.scrollHeight;

    land();

    await expect.poll(() => root.querySelector(".approval")?.textContent).toContain(TITLE.trim());
    expect(messages.scrollHeight).toBeGreaterThan(height + 60);
    await expect.poll(below).toBeLessThan(2);
  });
});
