/**
 * The delegation panel's Stop: when it is offered, what `data-stop` says, and
 * what it sends. Steps come from the producer's fixture.
 */

import { describe, expect, it, vi } from "vitest";

import type { TaskControlResult } from "../src/core/task_controls.js";
import {
  SubAgentPanel,
  type SubAgentUpdate,
  type TaskControlPort,
} from "../src/ui/progress/subagent_panel.js";
import { subAgentUpdate } from "../src/ui/progress/subagent_update.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { stopStep } from "./helpers/subagent_stop_fixture.js";

function narrowed(value: unknown): SubAgentUpdate {
  const update = subAgentUpdate(value);
  if (update === null) {
    throw new Error("the fixture's own payload did not narrow");
  }
  return update;
}

const STOPPABLE = narrowed(stopStep("plain", "stoppable"));
const WORKING = narrowed(stopStep("plain", "tool_call"));
const STOP_REQUESTED = narrowed(stopStep("plain", "stop_requested"));
const FORCED = narrowed(stopStep("task", "cancel_requested"));
const TASK_ID = FORCED.task?.taskId ?? "";
const TASK: SubAgentUpdate = {
  ...FORCED,
  phase: "steered",
  task: { ...(FORCED.task as NonNullable<typeof FORCED.task>), forced: null },
};

function port(result: TaskControlResult = { ok: true }) {
  return {
    available: vi.fn(() => true),
    send: vi.fn<TaskControlPort["send"]>(async () => result),
    stop: vi.fn<TaskControlPort["stop"]>(async () => result),
  };
}

function q<T extends HTMLElement = HTMLElement>(panel: SubAgentPanel, selector: string): T {
  const found = panel.element.querySelector<T>(selector);
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

const stop = (p: SubAgentPanel) => q<HTMLButtonElement>(p, ".subagent-stop");
const state = (p: SubAgentPanel) => p.element.getAttribute("data-stop");

describe("the delegation panel's Stop", () => {
  it("is the one control of a stoppable delegation that names no task", () => {
    const p = new SubAgentPanel(DEFAULT_UI_STRINGS, port());
    p.report(STOPPABLE);
    p.report(WORKING);

    expect(state(p)).toBe("offered");
    expect(q(p, ".subagent-controls").hidden).toBe(false);
    expect(stop(p).hidden).toBe(false);
    for (const other of [".subagent-steer", ".subagent-answer", ".subagent-cancel"]) {
      expect(q(p, other).hidden, other).toBe(true);
    }
  });

  it("leaves the phase as it stands, and opens a panel whose opening was lost", () => {
    const p = new SubAgentPanel(DEFAULT_UI_STRINGS, port());
    p.report(STOPPABLE);
    expect(p.element.getAttribute("data-phase")).toBe("started");
    expect(q(p, ".subagent-status").textContent).toBe("researcher: working");
    p.report(WORKING);
    p.report(STOP_REQUESTED);
    expect(p.element.getAttribute("data-phase")).toBe("tool_call");
    expect(state(p)).toBe("requested");
    expect(stop(p).hidden).toBe(true);
  });

  it("gives way to the task's own controls once a step names the task", () => {
    const p = new SubAgentPanel(DEFAULT_UI_STRINGS, port());
    p.report(STOPPABLE);
    p.report(TASK);

    expect(state(p)).toBe("offered");
    expect(stop(p).hidden).toBe(true);
    expect(q(p, ".subagent-steer").hidden).toBe(false);
    expect(q(p, ".subagent-cancel").hidden).toBe(false);
  });

  it("is withdrawn, with a refusal's words, when a step says a stop is under way", async () => {
    for (const step of [STOP_REQUESTED, FORCED, { ...WORKING, phase: "finished" as const }]) {
      const p = new SubAgentPanel(
        DEFAULT_UI_STRINGS,
        port({ ok: false, status: 409, reason: "stopping" }),
      );
      p.report(STOPPABLE);
      stop(p).click();
      await vi.waitFor(() =>
        expect(p.element.getAttribute("data-stop-refusal")).toBe(
          DEFAULT_UI_STRINGS.subAgentControlStopping,
        ),
      );
      expect(state(p)).toBe("offered");
      p.report(step);
      expect(state(p), step.phase).not.toBe("offered");
      expect(p.element.hasAttribute("data-stop-refusal"), step.phase).toBe(false);
    }
  });

  it("stops by the delegation until a task is named, then by the task's forced cancel", async () => {
    const sent = port();
    const p = new SubAgentPanel(DEFAULT_UI_STRINGS, sent);
    p.report(STOPPABLE);
    stop(p).click();
    expect(state(p)).toBe("sending");
    expect(stop(p).getAttribute("aria-disabled")).toBe("true");
    await vi.waitFor(() => expect(state(p)).toBe("offered"));
    expect(sent.stop).toHaveBeenCalledTimes(1);
    expect(sent.send).not.toHaveBeenCalled();

    p.report(TASK);
    stop(p).click();
    await vi.waitFor(() => expect(state(p)).toBe("offered"));
    expect(sent.stop).toHaveBeenCalledTimes(1);
    expect(sent.send).toHaveBeenCalledWith(TASK_ID, { kind: "cancel", force: true });
  });

  it("sends nothing when pressed while it is not offered", () => {
    const sent = port();
    const p = new SubAgentPanel(DEFAULT_UI_STRINGS, sent);
    p.report(WORKING);
    stop(p).click();
    new SubAgentPanel().element.querySelector<HTMLButtonElement>(".subagent-stop")?.click();

    expect(state(p)).toBeNull();
    expect(sent.stop).not.toHaveBeenCalled();
  });
});
