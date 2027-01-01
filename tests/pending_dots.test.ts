import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import { defineChat } from "../src/core/define_chat.js";
import { type LiveRun, liveRun } from "./helpers/live_run.js";

/**
 * Over the real `HttpAgent`, since a call's streaming arguments reach the chat
 * only as events: a fake agent has no such events to send. The chat's own timers
 * are the clock.
 */

const RUN = { threadId: "t", runId: "r" };
const STARTED = { type: "RUN_STARTED", ...RUN };
const FINISHED = { type: "RUN_FINISHED", ...RUN };
const REASONING = [
  { type: "REASONING_START", messageId: "think" },
  { type: "REASONING_MESSAGE_START", messageId: "think", role: "reasoning" },
  { type: "REASONING_MESSAGE_CONTENT", messageId: "think", delta: "Hmm." },
];
const REASONED = [
  { type: "REASONING_MESSAGE_END", messageId: "think" },
  { type: "REASONING_END", messageId: "think" },
];
const TEXT = [
  { type: "TEXT_MESSAGE_START", messageId: "said", role: "assistant" },
  { type: "TEXT_MESSAGE_CONTENT", messageId: "said", delta: "Here is a form." },
];
const TEXT_ENDED = { type: "TEXT_MESSAGE_END", messageId: "said" };

/** A call that may turn out to be a skill's notice, so it draws nothing until it is complete. */
const UNDRAWN = "load_capability";

function callStarted(id: string, name = "render_form"): readonly unknown[] {
  return [
    { type: "TOOL_CALL_START", toolCallId: id, toolCallName: name },
    { type: "TOOL_CALL_ARGS", toolCallId: id, delta: "{" },
  ];
}

function callEnded(id: string): readonly unknown[] {
  return [
    { type: "TOOL_CALL_ARGS", toolCallId: id, delta: "}" },
    { type: "TOOL_CALL_END", toolCallId: id },
  ];
}

function called(id: string, name?: string): readonly unknown[] {
  return [...callStarted(id, name), ...callEnded(id)];
}

const SKILL_LOAD = [
  { type: "TOOL_CALL_START", toolCallId: "s1", toolCallName: "load_capability" },
  { type: "TOOL_CALL_ARGS", toolCallId: "s1", delta: '{"id":"refunds"}' },
  { type: "TOOL_CALL_END", toolCallId: "s1" },
];

function result(id: string): unknown {
  return { type: "TOOL_CALL_RESULT", toolCallId: id, messageId: `m-${id}`, content: "ok" };
}

function activity(id: string): unknown {
  return {
    type: "ACTIVITY_SNAPSHOT",
    messageId: id,
    activityType: "form",
    content: { fields: 1 },
  };
}

const wait = async (ms: number): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};
const settle = (): Promise<void> => wait(5);

const start = (
  events: readonly unknown[],
  attributes: Readonly<Record<string, string>> = {},
  prepare?: (el: AgUiChat) => void,
): Promise<LiveRun> =>
  liveRun(
    (fetch) => vi.stubGlobal("fetch", fetch),
    settle,
    [STARTED, ...events],
    () => new Response("{}"),
    attributes,
    prepare,
  );

function shadow({ el }: LiveRun): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function dots(live: LiveRun): Element | null {
  const all = shadow(live).querySelectorAll(".pending");
  expect(all.length).toBeLessThan(2);
  return all[0] ?? null;
}

/** What stands directly above the dots, which are the last thing in the answer. */
function aboveTheDots(live: LiveRun): Element | null {
  const slot = dots(live)?.parentElement ?? null;
  expect(slot).not.toBeNull();
  expect(slot?.nextElementSibling).toBeNull();
  expect(slot?.parentElement).toBe([...shadow(live).querySelectorAll(".answer")].at(-1));
  return slot?.previousElementSibling ?? null;
}

function press(live: LiveRun, selector: string): void {
  const button = shadow(live).querySelector<HTMLButtonElement>(selector);
  if (button === null) {
    throw new Error(`expected ${selector}`);
  }
  button.click();
}

function drawForms(el: AgUiChat): void {
  el.registerActivityRenderer({
    type: "form",
    render: () => {
      const form = document.createElement("form");
      form.className = "drawn";
      return form;
    },
  });
}

/** A tool that asks before it runs, and then takes `ms`. */
function slowWipe(ms: number): (el: AgUiChat) => void {
  return (el) => {
    el.registerTool({
      name: "wipe",
      description: "Wipe it",
      parameters: { type: "object", "x-destructive": true },
      handler: () => new Promise((resolve) => setTimeout(resolve, ms, "wiped")),
    });
  };
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the dots, while a run goes on with nothing else moving", () => {
  it("come back under a text while a call that draws no card streams its arguments", async () => {
    const live = await start([...TEXT, TEXT_ENDED, ...callStarted("c1", UNDRAWN)]);
    await wait(400);

    expect(aboveTheDots(live)?.matches(".message--assistant")).toBe(true);
    await live.stream(callEnded("c1"));
    expect(dots(live)).toBeNull();
  });

  it("come back under a text that never ended", async () => {
    const live = await start([...TEXT, ...callStarted("c1", UNDRAWN)]);
    await wait(1900);
    expect(dots(live)).toBeNull();
    await wait(200);

    expect(aboveTheDots(live)?.matches(".message--assistant")).toBe(true);
  });

  it("stay under the notice of a skill being loaded", async () => {
    const live = await start(SKILL_LOAD);
    expect(aboveTheDots(live)?.matches(".run-notice")).toBe(true);
    await live.stream([result("s1")]);

    expect(aboveTheDots(live)?.matches(".run-notice")).toBe(true);
  });

  it("come back under the thoughts while a call that draws no card streams its arguments", async () => {
    const live = await start([...REASONING]);
    expect(dots(live)).toBeNull();
    await live.stream([...REASONED, ...callStarted("c1", UNDRAWN)]);
    await wait(400);

    expect(aboveTheDots(live)?.matches(".thoughts")).toBe(true);
  });

  it("do not flash between a text's end and the call that follows it", async () => {
    const live = await start([...TEXT, TEXT_ENDED]);
    await wait(250);
    expect(dots(live)).toBeNull();
    await live.stream(called("c1"));
    await wait(400);

    expect(dots(live)).toBeNull();
  });

  it("do not flash between the end of the thoughts and the text that follows them", async () => {
    const live = await start([...REASONING, ...REASONED]);
    await wait(250);
    expect(dots(live)).toBeNull();
    await live.stream(TEXT);
    await wait(400);

    expect(dots(live)).toBeNull();
  });

  it("are there at once in the next round, however soon it is asked for", async () => {
    const live = await start([...called("c1", "wipe"), FINISHED], {}, slowWipe(0));
    await live.end();
    press(live, ".confirm-btn--confirm");
    await settle();

    expect(live.el.running).toBe(true);
    expect(dots(live)).not.toBeNull();
  });

  it("are not taken down by a text that carried nothing", async () => {
    const live = await start([]);
    const drawn = dots(live);
    expect(drawn).not.toBeNull();
    await live.stream([
      { type: "TEXT_MESSAGE_START", messageId: "none", role: "assistant" },
      { type: "TEXT_MESSAGE_END", messageId: "none" },
    ]);

    expect(dots(live)).toBe(drawn);
  });

  it("stand under a settled call while the thoughts run again at the top", async () => {
    const live = await start([...REASONING, ...REASONED, ...called("c1"), result("c1")]);
    await wait(400);
    const drawn = dots(live);
    await live.stream(REASONING);

    expect(shadow(live).querySelector(".thoughts")?.hasAttribute("data-streaming")).toBe(true);
    expect(aboveTheDots(live)?.matches(".tool-group")).toBe(true);
    expect(dots(live)).toBe(drawn);
  });

  it.each(["grouped", "inline"])("wait for every call of a step group, %s", async (display) => {
    const live = await start([...called("c1"), ...called("c2")], { "data-tool-display": display });
    await live.stream([result("c2")]);
    expect(dots(live) === null).toBe(display === "grouped");
    await live.stream([result("c1")]);

    expect(dots(live)).not.toBeNull();
    aboveTheDots(live);
  });
});

describe("the dots, under what is drawn while they show", () => {
  it("move below an activity, and are not redrawn when nothing is below them", async () => {
    const live = await start([...called("c1"), result("c1")], {}, drawForms);
    const drawn = dots(live);
    expect(drawn).not.toBeNull();
    await live.stream([activity("a1")]);

    expect(aboveTheDots(live)?.matches(".drawn")).toBe(true);
    expect(dots(live)).toBe(drawn);
  });

  it("move below a notice", async () => {
    const live = await start([...called("c1"), result("c1")]);
    expect(dots(live)).not.toBeNull();
    await live.stream(SKILL_LOAD);

    expect(aboveTheDots(live)?.matches(".run-notice")).toBe(true);
  });

  it("do not part two calls from their step group", async () => {
    const live = await start([...called("c1"), result("c1")]);
    expect(dots(live)).not.toBeNull();
    await live.stream([...called("c2"), result("c2")]);

    expect(shadow(live).querySelectorAll(".tool-group")).toHaveLength(1);
  });
});

describe("the dots, while a person is waited for", () => {
  it("are down under a confirmation that follows a settled call, and back once answered", async () => {
    const live = await start(
      [...called("c0", "peek"), ...called("c1", "wipe"), FINISHED],
      {},
      (el) => {
        el.registerTool({
          name: "peek",
          description: "Peek",
          parameters: { type: "object" },
          handler: () => "seen",
        });
        slowWipe(0)(el);
      },
    );
    await live.end();
    await wait(40_000);

    expect(shadow(live).querySelector(".confirm-btn--cancel")).not.toBeNull();
    expect(dots(live)).toBeNull();
    press(live, ".confirm-btn--cancel");
    await settle();
    aboveTheDots(live);
    expect(shadow(live).querySelector(".pending-quiet")).toBeNull();
  });

  it("do not count the wait for a person as the run's silence", async () => {
    const live = await start([...called("c1", "wipe"), activity("a1"), FINISHED], {}, (el) => {
      drawForms(el);
      slowWipe(5000)(el);
    });
    await live.end();
    await wait(40_000);
    press(live, ".confirm-btn--confirm");
    await settle();

    // The call runs above the form, so the foot of the answer is still.
    expect(aboveTheDots(live)?.matches(".drawn")).toBe(true);
    expect(shadow(live).querySelector(".pending-quiet")).toBeNull();
  });

  it("are down under a question, and back once it is answered", async () => {
    const question = [
      { type: "TOOL_CALL_START", toolCallId: "q1", toolCallName: "ask_user" },
      { type: "TOOL_CALL_ARGS", toolCallId: "q1", delta: '{"question":"Red?","options":["yes"]}' },
      { type: "TOOL_CALL_END", toolCallId: "q1" },
    ];
    const live = await start([...question, FINISHED], {}, (el) => {
      el.askUser = true;
    });
    await live.end();
    await wait(3000);

    expect(shadow(live).querySelector(".question-choice")).not.toBeNull();
    expect(dots(live)).toBeNull();
    press(live, ".question-choice input");
    press(live, ".question-btn");
    await settle();
    aboveTheDots(live);
  });

  it("are down until every approval is answered", async () => {
    const interrupts = ["c1", "c2"].map((id) => ({
      id: `int-${id}`,
      reason: "tool_approval",
      toolCallId: id,
      message: "Approve?",
    }));
    const live = await start([
      ...called("c1"),
      ...called("c2"),
      { ...FINISHED, outcome: { type: "interrupt", interrupts } },
    ]);
    await live.end();
    await wait(3000);
    expect(shadow(live).querySelectorAll(".approval-btn--deny:not(:disabled)")).toHaveLength(2);
    expect(dots(live)).toBeNull();
    press(live, ".approval-btn--deny:not(:disabled)");
    await wait(3000);
    expect(shadow(live).querySelectorAll(".approval-btn--deny:not(:disabled)")).toHaveLength(1);
    expect(dots(live)).toBeNull();
    press(live, ".approval-btn--deny:not(:disabled)");
    await settle();

    aboveTheDots(live);
  });
});

describe("the dots, once a run is over", () => {
  it.each([
    ["ends", [FINISHED]],
    ["fails", [{ type: "RUN_ERROR", message: "It broke." }]],
  ])("are gone when it %s", async (_how, last) => {
    const live = await start([...called("c1"), result("c1")]);
    expect(dots(live)).not.toBeNull();
    await live.stream(last);
    await live.end();
    await wait(5000);
    expect(vi.getTimerCount()).toBe(0);
    await wait(60_000);

    expect(live.el.running).toBe(false);
    expect(dots(live)).toBeNull();
  });

  it("are gone when it is stopped, with its note last", async () => {
    const live = await start([...called("c1"), result("c1")]);
    expect(dots(live)).not.toBeNull();
    press(live, ".send");
    await wait(60_000);

    expect(live.el.running).toBe(false);
    expect(dots(live)).toBeNull();
    expect(shadow(live).querySelector(".answer")?.lastElementChild?.matches(".stopped-note")).toBe(
      true,
    );
  });

  it("are gone when its connection drops", async () => {
    const live = await start([...called("c1"), result("c1")]);
    await live.end();
    await wait(60_000);

    expect(live.el.running).toBe(false);
    expect(dots(live)).toBeNull();
  });

  it("are gone when it runs out of rounds, though a tool of this page's just settled", async () => {
    const live = await start(
      [...called("c1", "wipe"), FINISHED],
      { "data-max-tool-rounds": "1" },
      slowWipe(4000),
    );
    await live.end();
    press(live, ".confirm-btn--confirm");
    await wait(60_000);

    expect(live.el.running).toBe(false);
    expect(dots(live)).toBeNull();
  });

  it("stay down while the stream outlives the run it carried", async () => {
    const live = await start([...called("c1"), result("c1"), FINISHED]);

    expect(live.el.running).toBe(true);
    expect(dots(live)).toBeNull();
  });

  it("are gone in a new conversation", async () => {
    const live = await start([...called("c1"), result("c1")]);
    await live.el.newChat();
    await wait(60_000);

    expect(dots(live)).toBeNull();
  });
});

describe("the dots, over what the last run left", () => {
  it("are gone once it failed, though its stream is still open", async () => {
    const live = await start([
      ...called("c1"),
      result("c1"),
      { type: "RUN_ERROR", message: "It broke." },
    ]);

    expect(dots(live)).toBeNull();
  });

  it("show in a new conversation when a host's own dialog never closed", async () => {
    const live = await start([...called("q1", "ask_user"), FINISHED], {}, (el) => {
      el.askUser = true;
      el.askUserRenderer = () => new Promise(() => {});
    });
    await live.end();
    await wait(3000);
    expect(dots(live)).toBeNull();
    await live.el.newChat();
    await settle();
    void live.el.sendMessage("Again.");
    await settle();

    expect(dots(live)).not.toBeNull();
  });
});

describe("the line beside the dots", () => {
  const line = (live: LiveRun): string | undefined =>
    shadow(live).querySelector(".pending .pending-quiet")?.textContent ?? undefined;

  it("comes after 30 seconds with no event, and goes at the next", async () => {
    const live = await start(callStarted("c1", UNDRAWN));
    await wait(29_900);
    expect(line(live)).toBeUndefined();
    await wait(200);
    expect(line(live)).toBe("Still working");
    await live.stream([{ type: "TOOL_CALL_ARGS", toolCallId: "c1", delta: " " }]);

    expect(line(live)).toBeUndefined();
    expect(dots(live)).not.toBeNull();
    await wait(29_900);
    expect(line(live)).toBeUndefined();
  });

  it.each(["grouped", "inline"])("comes under a call that hangs, %s", async (display) => {
    const live = await start(called("c1"), { "data-tool-display": display });
    await wait(29_900);
    expect(dots(live)).toBeNull();
    await wait(200);
    expect(line(live)).toBe("Still working");
    const above = aboveTheDots(live);
    expect(above?.closest(".tool-group, .tool-call")).toBe(above);

    // Of the run, but not of the call, which goes on moving.
    await live.stream([{ type: "CUSTOM", name: "progress", value: 1 }]);
    expect(dots(live)).toBeNull();
    await wait(30_100);
    expect(line(live)).toBe("Still working");
    await live.stream([result("c1")]);
    expect(dots(live)).not.toBeNull();
    expect(line(live)).toBeUndefined();
  });

  it("comes under thoughts that stopped arriving, and goes with the dots at the next", async () => {
    const live = await start(REASONING);
    await wait(29_900);
    expect(dots(live)).toBeNull();
    await wait(200);
    expect(aboveTheDots(live)?.matches(".thoughts[data-streaming]")).toBe(true);
    expect(line(live)).toBe("Still working");
    await live.stream([REASONING[2]]);

    expect(dots(live)).toBeNull();
  });

  it("comes under a tool of this page's that runs on, whose end leaves the dots alone", async () => {
    const live = await start([...called("c1", "wipe"), FINISHED], {}, slowWipe(40_000));
    await live.end();
    press(live, ".confirm-btn--confirm");
    await wait(29_900);
    expect(dots(live)).toBeNull();
    await wait(200);
    const drawn = dots(live);
    expect(line(live)).toBe("Still working");
    await wait(10_000);

    expect(shadow(live).querySelector('.tool-call[data-status="pending"]')).toBeNull();
    expect(dots(live)).toBe(drawn);
  });

  it.each(["grouped", "inline"])(
    "gives way to a card finishing its last step, %s",
    async (display) => {
      const live = await start(
        [...called("c1", "wipe"), FINISHED],
        { "data-tool-display": display },
        slowWipe(90_000),
      );
      await live.end();
      press(live, ".confirm-btn--confirm");
      await wait(31_000);
      expect(line(live)).toBe("Still working");
      press(live, ".send");
      await wait(10);
      expect(shadow(live).querySelector(".tool-call-stopping")).not.toBeNull();
      expect(dots(live)).toBeNull();
      await wait(40_000);

      expect(live.el.running).toBe(true);
      expect(dots(live)).toBeNull();
    },
  );

  it("does not come while a person is asked about a call that spins", async () => {
    const live = await start([...called("c1", "wipe"), FINISHED], {}, slowWipe(0));
    await live.end();
    await wait(60_000);

    expect(shadow(live).querySelector(".confirm-btn--cancel")).not.toBeNull();
    expect(dots(live)).toBeNull();
  });

  it("is said once, in the host's words", async () => {
    const live = await start([], { "data-strings": '{"stillWorking":"Moment noch"}' });
    await wait(31_000);
    await wait(31_000);

    expect(shadow(live).querySelectorAll(".pending-quiet")).toHaveLength(1);
    expect(line(live)).toBe("Moment noch");
  });

  it("does not carry over to the next run", async () => {
    const live = await start([]);
    await wait(31_000);
    await live.stream([FINISHED]);
    await live.end();
    void live.el.sendMessage("Again.");
    await settle();

    expect(dots(live)).not.toBeNull();
    expect(line(live)).toBeUndefined();
  });
});
