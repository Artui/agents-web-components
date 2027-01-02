import { describe, expect, it } from "vitest";
import { childSessionMessage } from "../src/ui/progress/child_session_message.js";
import { renderChildSessionMessage } from "../src/ui/progress/child_session_report.js";
import { messageOrigin } from "../src/ui/progress/message_origin.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";

describe("messageOrigin", () => {
  it.each([
    [{ origin: "wake" }, "wake"],
    [{ origin: 3 }, null],
    [{}, null],
    [null, null],
    [undefined, null],
    ["wake", null],
  ])("reads %j as %j", (metadata, origin) => {
    expect(messageOrigin(metadata)).toBe(origin);
  });
});

describe("childSessionMessage", () => {
  it("reads a report's task, keeping its outcome", () => {
    const task = { threadId: "c1", agentName: "helper", outcome: "failed", body: "broke" };
    expect(childSessionMessage({ origin: "task_output", task })).toEqual({
      origin: "task_output",
      agentName: "helper",
      agentHandle: null,
      shownName: null,
      threadId: "c1",
      body: "broke",
      outcome: "failed",
    });
  });

  it("reads a task with no agent, thread or outcome as empty ones", () => {
    expect(childSessionMessage({ origin: "task_question", task: { body: "which?" } })).toEqual({
      origin: "task_question",
      agentName: "",
      agentHandle: null,
      shownName: null,
      threadId: "",
      body: "which?",
      outcome: null,
    });
  });

  it.each([
    ["a wake", { origin: "wake" }],
    ["no origin", { task: { body: "x" } }],
    ["no task", { origin: "task_output" }],
    ["a task without a body", { origin: "task_output", task: { threadId: "c1" } }],
    ["a body that is not text", { origin: "task_output", task: { body: 7 } }],
    ["no metadata", undefined],
  ])("is null for %s", (_name, metadata) => {
    expect(childSessionMessage(metadata)).toBeNull();
  });
});

/** The agent of a message whose agent has no name beyond its handle. */
const UNNAMED = { agentName: "helper", agentHandle: null, shownName: null };

describe("renderChildSessionMessage", () => {
  // What the body draws is the Chromium project's question: nothing sanitises here.
  it("draws a report with its outcome, its parts and its link", () => {
    const card = renderChildSessionMessage(
      {
        origin: "task_output",
        agentName: "helper",
        agentHandle: null,
        shownName: null,
        threadId: "c1",
        body: "all done",
        outcome: "ok",
      },
      DEFAULT_UI_STRINGS,
      false,
      "helper",
    );
    expect(card.querySelector(".child-report-body")?.textContent).toBe("all done");
    expect(card.querySelector(".child-report-body")?.getAttribute("part")).toBe(
      "child-report-body",
    );
    const toggle = card.querySelector<HTMLButtonElement>(".child-report-toggle");
    expect(toggle?.getAttribute("part")).toBe("child-report-toggle");
    expect(toggle?.hidden).toBe(true);
    expect(card.getAttribute("data-outcome")).toBe("ok");
    expect(card.querySelector(".child-report-link")?.getAttribute("data-agent-id")).toBe("helper");
  });

  it("opens and closes a card that stands in no transcript", () => {
    const card = renderChildSessionMessage(
      { ...UNNAMED, origin: "task_output", threadId: "", body: "all done", outcome: "ok" },
      DEFAULT_UI_STRINGS,
      false,
      "helper",
    );
    const toggle = card.querySelector<HTMLButtonElement>(".child-report-toggle");
    toggle?.click();
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    toggle?.click();
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
  });

  it("draws no link when the task names no thread, and no outcome when it has none", () => {
    const card = renderChildSessionMessage(
      { ...UNNAMED, origin: "task_question", threadId: "", body: "which?", outcome: null },
      DEFAULT_UI_STRINGS,
      false,
      "helper",
    );
    expect(card.querySelector(".child-report-link")).toBeNull();
    expect(card.hasAttribute("data-outcome")).toBe(false);
    expect(card.querySelector(".child-report-title")?.textContent).toBe("Question from helper");
    expect(card.querySelector(".child-report-toggle")).toBeNull();
  });
});
