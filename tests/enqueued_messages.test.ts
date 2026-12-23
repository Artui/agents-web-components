/**
 * What `renderEnqueuedMessages` draws from the `{ messages }` pydantic-ai's
 * adapter sends: a user bubble per user message with text, a file its model
 * made, and nothing else.
 * Whether that text stays text in a real DOM is the Chromium project's
 * question (`tests/browser/recorded_wire_payload.browser.test.ts`).
 */

import { describe, expect, it } from "vitest";

import { renderEnqueuedMessages } from "../src/ui/transcript/enqueued_messages.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

function bubbles(node: Node): string[] {
  const holder = document.createElement("div");
  holder.append(node);
  return [...holder.querySelectorAll(".message.message--user")].map((b) => b.textContent ?? "");
}

function drawsNothing(node: Node): boolean {
  return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && !node.hasChildNodes();
}

describe("renderEnqueuedMessages", () => {
  it("draws a user message's string content as a user bubble, under the caption", () => {
    const node = renderEnqueuedMessages(
      { messages: [{ id: "u1", role: "user", content: "Compare with last week" }] },
      "Added during the run",
      DEFAULT_UI_STRINGS,
      false,
    ) as HTMLElement;

    expect(node.className).toBe("enqueued-messages");
    expect(node.getAttribute("part")).toBe("enqueued-messages");
    const bubble = node.querySelector(".message--user");
    expect(bubble?.getAttribute("part")).toBe("message message-user");
    expect(bubbles(node)).toEqual(["Compare with last week"]);
    const note = node.querySelector(".enqueued-messages-note");
    expect(note?.getAttribute("part")).toBe("enqueued-messages-note");
    expect(note?.textContent).toBe("Added during the run");
    // The caption comes after the bubbles it describes.
    expect(node.lastElementChild).toBe(note);
  });

  it("joins the text parts of a parts list, and skips every other part", () => {
    const node = renderEnqueuedMessages(
      {
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "First line" },
              { type: "binary", mimeType: "image/png", data: "AAAA" },
              { type: "text", text: 42 },
              "stray",
              { type: "text", text: "Second line" },
            ],
          },
        ],
      },
      "caption",
      DEFAULT_UI_STRINGS,
      false,
    );

    expect(bubbles(node)).toEqual(["First line\nSecond line"]);
  });

  it("draws one bubble per user message, in order, and none for anyone else", () => {
    const node = renderEnqueuedMessages(
      {
        messages: [
          { role: "user", content: "one" },
          { role: "assistant", content: "not drawn" },
          { role: "tool", content: "not drawn", toolCallId: "c1" },
          null,
          { role: "user", content: "two" },
        ],
      },
      "caption",
      DEFAULT_UI_STRINGS,
      false,
    );

    expect(bubbles(node)).toEqual(["one", "two"]);
  });

  it("draws a child's report as its card, with no caption when no user line came in", () => {
    const node = renderEnqueuedMessages(
      {
        messages: [
          {
            role: "user",
            content: "<task_output>done</task_output>",
            metadata: {
              origin: "task_output",
              task: { threadId: "c1", agentName: "a", body: "done" },
            },
          },
        ],
      },
      "caption",
      DEFAULT_UI_STRINGS,
      false,
    ) as HTMLElement;

    expect(bubbles(node)).toEqual([]);
    expect(node.querySelector(".child-report-body")?.textContent).toBe("done");
    expect(node.querySelector(".enqueued-messages-note")).toBeNull();
  });

  it("draws a file with no user line beside it, and no caption", () => {
    const node = renderEnqueuedMessages(
      {
        messages: [
          { role: "assistant", content: "Here you are." },
          {
            role: "activity",
            activityType: "pydantic_ai_file",
            content: { url: "data:text/html;base64,QUJD", media_type: "text/html" },
          },
        ],
      },
      "caption",
      DEFAULT_UI_STRINGS,
      false,
    ) as HTMLElement;

    expect([...node.children].map((child) => child.className)).toEqual(["model-file"]);
    expect(node.querySelector(".model-file-name")?.textContent).toBe("file.html");
  });

  it("neither fetches nor links a file held at an address", () => {
    const node = renderEnqueuedMessages(
      {
        messages: [
          {
            role: "activity",
            activityType: "pydantic_ai_file",
            content: { url: "https://example.com/a.png", media_type: "image/png" },
          },
        ],
      },
      "caption",
      DEFAULT_UI_STRINGS,
      false,
    ) as HTMLElement;

    expect(node.textContent).toContain(DEFAULT_UI_STRINGS.modelFileUnreadable);
    expect(node.querySelector("img, a, button")).toBeNull();
  });

  it("draws nothing, by design, when no message has text or a file", () => {
    for (const content of [
      { messages: [{ role: "assistant", content: "hello" }] },
      { messages: [{ role: "activity", activityType: "pydantic_ai_compaction", content: {} }] },
      { messages: [{ role: "user", activityType: "pydantic_ai_file", content: {} }] },
      { messages: [{ role: "user", content: "   " }] },
      { messages: [{ role: "user", content: [{ type: "binary", data: "AAAA" }] }] },
      { messages: [{ role: "user" }] },
      { messages: [] },
      { messages: "not a list" },
      {},
      null,
      "text",
    ]) {
      expect(
        drawsNothing(renderEnqueuedMessages(content, "caption", DEFAULT_UI_STRINGS, false)),
      ).toBe(true);
    }
  });
});
