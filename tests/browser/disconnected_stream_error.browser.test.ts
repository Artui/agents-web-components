import { afterEach, describe, expect, inject, it, vi } from "vitest";
import { ELEMENT_TAG, RUN_FINISHED_EVENT } from "../../src/constants.js";
import type { AgUiChat } from "../../src/core/ag_ui_chat.js";
import { defineChat } from "../../src/core/define_chat.js";
import type { RunFinishedDetail } from "../../src/core/events/run_finished_detail.js";

/**
 * A response body the browser itself fails to read: a real connection, hung up midway. What it
 * rejects with is the engine's own, which no stubbed stream can stand in for.
 */

const WORDS =
  "The connection was lost before the answer was finished. Check your connection and try again.";

/** The start of what the server sent, however much of its last delta is drawn. */
const HALF = expect.stringMatching(/^Half of an answer/);

defineChat();

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function mount(path: string): { el: AgUiChat; seen: RunFinishedDetail[] } {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const el = document.createElement(ELEMENT_TAG) as AgUiChat;
  el.setAttribute("endpoint", `${inject("brokenAnswers")}${path}`);
  el.setAttribute("data-start-open", "");
  const seen: RunFinishedDetail[] = [];
  el.addEventListener(RUN_FINISHED_EVENT, (event) => {
    seen.push((event as CustomEvent<RunFinishedDetail>).detail);
  });
  document.body.appendChild(el);
  return { el, seen };
}

function text(el: AgUiChat, selector: string): string[] {
  return [...(el.shadowRoot?.querySelectorAll(selector) ?? [])].map(
    (node) => node.textContent?.trim() ?? "",
  );
}

describe("an answer whose connection is lost", () => {
  it("keeps what arrived, and says the connection was lost", async () => {
    const { el, seen } = mount("/drop");

    await el.sendMessage("go");
    await vi.waitFor(() => expect(seen).toHaveLength(1));

    expect(text(el, ".message--failed .message-failed-text")).toEqual([WORDS]);
    expect(text(el, ".message--assistant:not(.message--failed)")).toEqual([HALF]);
    // The browser's own words, which the chat matches none of.
    expect(seen[0]).toMatchObject({
      outcome: "failed",
      error: { message: "network error", code: "disconnected" },
    });
  });

  it("is not what a Stop in the middle of an answer is", async () => {
    const { el, seen } = mount("/hold");

    const sent = el.sendMessage("go");
    await vi.waitFor(() => expect(text(el, ".message--assistant")).toEqual([HALF]));
    await el.stop();
    await sent;
    await vi.waitFor(() => expect(seen).toHaveLength(1));

    expect(seen[0]?.outcome).toBe("stopped");
    expect(seen[0]?.error).toBeUndefined();
    expect(text(el, ".message--failed")).toEqual([]);
  });
});
