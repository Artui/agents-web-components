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
  vi.restoreAllMocks();
});

describe("Stop on a folded row whose sub-agent runs", () => {
  it("shows beside the head, outside it, and names the sub-agent", async () => {
    const { el } = await run(cutAt("plain", "stop_requested")[0]);

    expect(one(el, ".tool-group").getAttribute("data-open")).toBe("false");
    expect(one(el, ".tool-group-meta").textContent).toBe("Delegated to researcher");
    expect(stop(el).hidden).toBe(false);
    expect(stop(el).getAttribute("aria-label")).toBe("Stop researcher");
    expect(stop(el).title).toBe("Stop researcher");
    expect(stop(el).closest(".tool-group-head")).toBeNull();
    expect(stop(el).previousElementSibling).toBe(one(el, ".tool-group-head"));
  });

  it("draws the stop mark alone, in a holder with a part of its own", async () => {
    const { el } = await run(cutAt("plain", "stop_requested")[0]);
    const holder = one(el, ".tool-group-stop-icon");

    expect(stop(el).textContent).toBe("");
    expect([...stop(el).children]).toEqual([holder]);
    expect(holder.getAttribute("part")).toBe("tool-group-stop-icon");
    expect(holder.getAttribute("aria-hidden")).toBe("true");
    expect(holder.querySelector("svg.glyph.glyph--solid rect")).not.toBeNull();
    // The panel's stands among Steer, Answer and Cancel, and keeps its word.
    expect(one(el, ".subagent-stop").textContent).toBe("Stop");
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
    // Not `disabled`, which would drop the focus the press left on it.
    expect(stop(live.el).getAttribute("aria-disabled")).toBe("true");
    expect(stop(live.el).disabled).toBe(false);
    expect(one(live.el, ".subagent-stop").getAttribute("aria-disabled")).toBe("true");
    stop(live.el).click();
    one(live.el, ".subagent-stop").click();
    await live.settle();
    expect(live.posted).toHaveLength(1);

    settleRequest(accepted("plain"));
    await live.settle();
    expect(stop(live.el).hasAttribute("aria-disabled")).toBe(false);
    expect(one(live.el, ".subagent-stop").hasAttribute("aria-disabled")).toBe(false);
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

describe("Stop on a folded row as it passes to another delegation", () => {
  /** The row's Stop passed from the researcher to the auditor, on a clock the test holds. */
  async function passed(steps: (rest: readonly StopEvent[]) => readonly (readonly StopEvent[])[]) {
    const [before, rest] = cutAt("parallel", "stop_requested");
    const clock = { now: 10_000 };
    vi.spyOn(performance, "now").mockImplementation(() => clock.now);
    const live = await run(before, () => accepted("parallel"));
    for (const events of steps(rest)) {
      await live.stream(events);
      clock.now += 2_000;
    }
    clock.now -= 2_000;
    expect(stop(live.el).getAttribute("aria-label")).toBe("Stop auditor");
    const press = async (after: number): Promise<readonly string[]> => {
      clock.now += after;
      stop(live.el).click();
      await live.settle();
      return live.posted.map(({ url }) => url.split("/delegations/")[1] ?? url);
    };
    return { ...live, press };
  }

  it("ignores a press for 500 ms when the first closed by itself, with no gap", async () => {
    // rest[1] is the researcher's close: no stop_requested hid the Stop first.
    const { press } = await passed((rest) => [rest.slice(1, 2)]);

    expect(await press(0)).toEqual([]);
    expect(await press(499)).toEqual([]);
    expect(await press(1)).toEqual(["call-2/stop/"]);
  });

  it("counts from when the second appears, after the Stop was hidden a while", async () => {
    const { press } = await passed((rest) => [rest.slice(0, 1), rest.slice(1, 2)]);

    expect(await press(499)).toEqual([]);
    expect(await press(1)).toEqual(["call-2/stop/"]);
  });

  it("takes a press at once on the first delegation it shows", async () => {
    vi.spyOn(performance, "now").mockReturnValue(0);
    const live = await run(cutAt("plain", "stop_requested")[0]);
    stop(live.el).click();
    await live.settle();

    expect(live.posted).toHaveLength(1);
  });
});

describe("The folded row names what its Stop acts on", () => {
  /** A background task whose delegating call has settled. */
  const background = (): readonly StopEvent[] => {
    const events = taskRun("cancelled");
    const at = events.findIndex((event) => event["type"] === "TOOL_CALL_RESULT");
    return events.slice(0, at + 1);
  };
  /** A server call still running after it. */
  const search: readonly StopEvent[] = [
    { type: "TOOL_CALL_START", toolCallId: "search-1", toolCallName: "search_orders" },
    { type: "TOOL_CALL_END", toolCallId: "search-1" },
  ];
  const notes = (el: AgUiChat) =>
    [...(el.shadowRoot?.querySelectorAll(".tool-group-note") ?? [])].map((n) => n.textContent);

  it("names a background task on a row whose note is the running step", async () => {
    const { el } = await run([...background(), ...search], () => accepted("task"));

    expect(one(el, ".tool-group-label").textContent).toBe("Working through 2 steps");
    expect(notes(el)).toEqual(["Search orders", "Delegated to researcher"]);
    expect(stop(el).getAttribute("aria-label")).toBe("Stop researcher");
  });

  it("names it on a row that names nothing, the task's call having settled", async () => {
    const { el } = await run(background(), () => accepted("task"));

    expect(notes(el)).toEqual(["Delegated to researcher"]);
  });

  it("names the target beside a waiting count", async () => {
    const [before] = cutAt("parallel", "stop_requested");
    const live = await run(before, () => accepted("parallel"));
    const card = live.el.shadowRoot?.querySelectorAll(".tool-call")[1];
    card?.setAttribute("data-asking", "");
    await live.settle();

    expect(notes(live.el)).toEqual(["1 waiting for you", "Delegated to researcher"]);
    expect(stop(live.el).getAttribute("aria-label")).toBe("Stop researcher");
  });

  it("says a sub-agent is working when the target's was never named", async () => {
    const unnamed = background().map((event) => {
      if (event["type"] === "SUBAGENT_STARTED") {
        return { ...event, name: "" };
      }
      const value = event["value"] as Record<string, unknown> | undefined;
      return value === undefined ? event : { ...event, value: { ...value, agent: undefined } };
    });
    const { el } = await run([...unnamed, ...search], () => accepted("task"));

    expect(one(el, ".subagent").hasAttribute("data-agent")).toBe(false);
    expect(notes(el)).toEqual(["Search orders", DEFAULT_UI_STRINGS.subAgentWorking]);
    expect(stop(el).hidden).toBe(false);
    // With no agent to name, the mark still has a name and a tooltip.
    expect(stop(el).getAttribute("aria-label")).toBe(DEFAULT_UI_STRINGS.stop);
    expect(stop(el).title).toBe(DEFAULT_UI_STRINGS.stop);
  });

  it("adds nothing once there is no Stop", async () => {
    const [before, rest] = cutAt("task", "cancel_requested");
    const live = await run(before);
    await live.stream(rest.slice(0, 1));

    expect(stop(live.el).hidden).toBe(true);
    expect(notes(live.el)).toEqual([]);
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
