/**
 * Stop on a sub-agent's folded row, under the default grouped display.
 *
 * Each run is a recorded one, streamed over the real client and cut where the
 * person would press: what follows arrives only once the test sends it, so a
 * state a control set by itself would show.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { DEFAULT_UI_STRINGS } from "../src/ui/ui_strings.js";
import { type Answer, type LiveRun, liveRun } from "./helpers/live_run.js";
import { settleChunks } from "./helpers/settle_chunks.js";
import {
  accepted,
  cutAt,
  refused,
  type StopEvent,
  type StopRefusal,
  stopEvents,
} from "./helpers/subagent_stop_fixture.js";
import { taskRun } from "./helpers/task_control_fixture.js";

defineChat();

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await settleChunks();
}

function run(
  events: readonly StopEvent[],
  answer: Answer = () => accepted("plain"),
  attributes?: Readonly<Record<string, string>>,
): Promise<LiveRun> {
  return liveRun((fetch) => vi.stubGlobal("fetch", fetch), settle, events, answer, attributes);
}

function one<T extends HTMLElement = HTMLElement>(el: AgUiChat, selector: string): T {
  const found = el.shadowRoot?.querySelector<T>(selector) ?? null;
  if (found === null) {
    throw new Error(`expected ${selector}`);
  }
  return found;
}

const stop = (el: AgUiChat) => one<HTMLButtonElement>(el, ".tool-group-stop");
const refusal = (el: AgUiChat) => one(el, ".tool-group-stop-error");

function without(events: readonly StopEvent[], phase: string): readonly StopEvent[] {
  return events.filter(
    (event) => (event["value"] as { phase?: unknown } | undefined)?.phase !== phase,
  );
}

beforeEach(() => {
  document.body.innerHTML = "";
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Stop on a folded row whose sub-agent runs", () => {
  it("shows beside the head, outside it, and names the sub-agent", async () => {
    const { el } = await run(cutAt("plain", "stop_requested")[0]);

    expect(one(el, ".tool-group").getAttribute("data-open")).toBe("false");
    expect(one(el, ".tool-group-meta").textContent).toBe("Delegated to researcher");
    expect(stop(el).hidden).toBe(false);
    expect(stop(el).textContent).toBe("Stop");
    expect(stop(el).getAttribute("aria-label")).toBe("Stop researcher");
    expect(stop(el).title).toBe("Stop researcher");
    expect(stop(el).closest(".tool-group-head")).toBeNull();
    expect(stop(el).previousElementSibling).toBe(one(el, ".tool-group-head"));
  });

  it("posts the delegation's stop with no body, and changes nothing by itself", async () => {
    const { el, posted, settle: rest } = await run(cutAt("plain", "stop_requested")[0]);
    stop(el).click();
    await rest();

    const thread = encodeURIComponent(el.threadId ?? "");
    expect(posted.map(({ url }) => url)).toEqual([
      `/agent/threads/${thread}/delegations/call-1/stop/`,
    ]);
    expect(posted[0]?.init.body).toBeUndefined();
    expect(stop(el).hidden).toBe(false);
    expect(one(el, ".subagent").getAttribute("data-stop")).toBe("offered");
    expect(refusal(el).hidden).toBe(true);
  });

  it("goes when the stream says a stop was requested, and the row settles cancelled", async () => {
    const [before, rest] = cutAt("plain", "stop_requested");
    const { el, stream } = await run(before);
    expect(stop(el).hidden).toBe(false);
    await stream(rest.slice(0, 1));

    expect(stop(el).hidden).toBe(true);
    // Still running while the stop drains, so the row goes on naming it.
    expect(one(el, ".tool-group-meta").textContent).toBe("Delegated to researcher");
    expect(one(el, ".subagent").getAttribute("data-stop")).toBe("requested");
    expect(one(el, ".subagent-status").textContent).toBe("researcher: stop requested by you");

    await stream(rest.slice(1));
    expect(stop(el).hidden).toBe(true);
    expect(one(el, ".subagent").getAttribute("data-phase")).toBe("cancelled");
    expect(one(el, ".tool-group").getAttribute("data-state")).toBe("done");
  });

  it("is not drawn when the server never said it can stop the delegation", async () => {
    const { el } = await run(without(cutAt("plain", "stop_requested")[0], "stoppable"));

    expect(one(el, ".tool-group-meta").textContent).toBe("Delegated to researcher");
    expect(stop(el).hidden).toBe(true);
    expect(one(el, ".subagent-controls").hidden).toBe(true);
  });

  it("is not drawn without data-threads-url", async () => {
    const { el } = await run(cutAt("plain", "stop_requested")[0], undefined, {});

    expect(one(el, ".tool-group-meta").textContent).toBe("Delegated to researcher");
    expect(stop(el).hidden).toBe(true);
  });

  it("goes when the delegation finishes", async () => {
    const { el } = await run(stopEvents("parallel"));

    expect(stop(el).hidden).toBe(true);
    expect(el.shadowRoot?.querySelectorAll('[data-stop="offered"]')).toHaveLength(0);
  });

  it.each<[StopRefusal, string]>([
    ["stopping", DEFAULT_UI_STRINGS.subAgentControlStopping],
    ["noDelegation", DEFAULT_UI_STRINGS.subAgentControlFinished],
    ["noRun", DEFAULT_UI_STRINGS.subAgentControlFinished],
    ["notLiveHere", DEFAULT_UI_STRINGS.subAgentControlUnavailable],
  ])("words the %s refusal under the row, and clears it on the next press", async (name, words) => {
    const answers = [refused(name), accepted("plain")];
    const live = await run(cutAt("plain", "stop_requested")[0], () => answers.shift() as Response);
    stop(live.el).click();
    await live.settle();
    expect(refusal(live.el).hidden).toBe(false);
    expect(refusal(live.el).textContent).toBe(words);

    stop(live.el).click();
    await live.settle();
    expect(refusal(live.el).hidden).toBe(true);
  });

  it("is disabled while its request is in flight, so a second press sends nothing", async () => {
    let settleRequest: (response: Response) => void = () => {};
    const live = await run(
      cutAt("plain", "stop_requested")[0],
      () =>
        new Promise<Response>((resolve) => {
          settleRequest = resolve;
        }),
    );
    stop(live.el).click();
    await live.settle();
    expect(stop(live.el).disabled).toBe(true);
    stop(live.el).click();
    await live.settle();
    expect(live.posted).toHaveLength(1);

    settleRequest(accepted("plain"));
    await live.settle();
    expect(stop(live.el).disabled).toBe(false);
  });

  it("goes with the run when the run ends under the delegation", async () => {
    const { el, end } = await run(cutAt("plain", "stop_requested")[0]);
    expect(stop(el).hidden).toBe(false);
    await end();

    expect(one(el, ".tool-call").getAttribute("data-status")).toBe("interrupted");
    expect(stop(el).hidden).toBe(true);
  });
});

describe("Stop on a folded row with several sub-agents running", () => {
  it("acts on the one the row names, and the other keeps its own in its panel", async () => {
    const [before, rest] = cutAt("parallel", "stop_requested");
    const { el, posted, stream } = await run(before, () => accepted("parallel"));
    const inner = [...(el.shadowRoot?.querySelectorAll<HTMLElement>(".subagent-stop") ?? [])];
    expect(one(el, ".tool-group-meta").textContent).toBe("Delegated to researcher");
    expect(stop(el).getAttribute("aria-label")).toBe("Stop researcher");
    expect(inner.map((button) => [button.getAttribute("aria-label"), button.hidden])).toEqual([
      ["Stop researcher", false],
      ["Stop auditor", false],
    ]);

    inner[1]?.click();
    await settle();
    stop(el).click();
    await settle();
    expect(posted.map(({ url }) => url.split("/delegations/")[1])).toEqual([
      "call-2/stop/",
      "call-1/stop/",
    ]);

    // The named one is stopping: the row offers no Stop for another behind its name.
    await stream(rest.slice(0, 1));
    expect(stop(el).hidden).toBe(true);
    // Once it closed the row names the other, and Stop is the other's.
    await stream(rest.slice(1, 2));
    expect(stop(el).hidden).toBe(false);
    expect(one(el, ".tool-group-meta").textContent).toBe("Delegated to auditor");
    expect(stop(el).getAttribute("aria-label")).toBe("Stop auditor");
  });
});

describe("Stop on a task-controlled row", () => {
  /** A background task whose delegating call has settled, and which goes on running. */
  const background = (): readonly StopEvent[] => {
    const events = taskRun("cancelled");
    const at = events.findIndex((event) => event["type"] === "TOOL_CALL_RESULT");
    return events.slice(0, at + 1);
  };

  it("force-cancels the task through its own route, after its call settled", async () => {
    const { el, posted, settle: rest } = await run(background(), () => accepted("task"));
    expect(one(el, ".tool-group").getAttribute("data-state")).toBe("done");
    expect(stop(el).hidden).toBe(false);
    expect(stop(el).getAttribute("aria-label")).toBe("Stop researcher");
    stop(el).click();
    await rest();

    const thread = encodeURIComponent(el.threadId ?? "");
    const taskId = one(el, ".subagent").getAttribute("data-task-id");
    expect(posted.map(({ url }) => url)).toEqual([
      `/agent/threads/${thread}/tasks/${taskId}/cancel/`,
    ]);
    expect(JSON.parse(String(posted[0]?.init.body))).toEqual({ force: true });
  });

  it("leaves the panel's own Cancel as it was, with no second Stop beside it", async () => {
    const { el, posted, settle: rest } = await run(background(), () => accepted("task"));
    expect(one(el, ".subagent-stop").hidden).toBe(true);
    expect(one(el, ".subagent-cancel").hidden).toBe(false);
    one(el, ".subagent-cancel").click();
    await rest();

    expect(JSON.parse(String(posted[0]?.init.body))).toEqual({ force: false });
  });

  it("goes on the forced cancel's step, before any stop_requested", async () => {
    const [before, rest] = cutAt("task", "cancel_requested");
    const { el, stream } = await run(before);
    expect(stop(el).hidden).toBe(false);
    await stream(rest.slice(0, 1));

    expect(one(el, ".subagent").getAttribute("data-cancel")).toBe("forced");
    expect(stop(el).hidden).toBe(true);
  });
});
