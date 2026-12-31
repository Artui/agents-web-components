import type { Interrupt, Message } from "@ag-ui/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionMessage } from "../src/core/action_message.js";
import type { AgUiChat } from "../src/core/ag_ui_chat.js";
import type { ClientConversationStore } from "../src/core/conversation_store.js";
import { defineChat } from "../src/core/define_chat.js";
import { answerRows as rows } from "./helpers/answer_rows.js";
import { mountFilling } from "./helpers/filling_chat.js";
import { type LiveRun, liveRun } from "./helpers/live_run.js";
import { pageCall, refused, says } from "./helpers/scripted_rounds.js";

/**
 * When an answer gets its row, over the real `HttpAgent`: a run is followed event by event, so
 * that what is on screen while it goes on can be told from what is there once it is over.
 */

const RUN = { threadId: "t1", runId: "r1" };
const STARTED = { type: "RUN_STARTED", ...RUN };
const FINISHED = { type: "RUN_FINISHED", ...RUN };
const LOOKED_UP = [
  ...pageCall("c1", "lookup"),
  { type: "TOOL_CALL_RESULT", toolCallId: "c1", messageId: "m-c1", content: "ok" },
];
const STOPPED_BY_SERVER = { ...FINISHED, outcome: { type: "cancelled" } };

const EARLIER: readonly Message[] = [
  { id: "u0", role: "user", content: "Hello." },
  { id: "a0", role: "assistant", content: "Hi." },
];
/** A turn whose run is not over: it said something, then called `c9`. */
const UNDER_WAY: readonly Message[] = [
  ...EARLIER,
  { id: "u1", role: "user", content: "Go on." },
  {
    id: "a1",
    role: "assistant",
    content: "Opening it.",
    toolCalls: [{ id: "c9", type: "function", function: { name: "open", arguments: "{}" } }],
  },
];

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

function shadow(el: AgUiChat): ShadowRoot {
  return el.shadowRoot as ShadowRoot;
}

function press(el: AgUiChat, selector: string): Promise<void> {
  const button = shadow(el).querySelector<HTMLButtonElement>(selector);
  if (button === null) {
    throw new Error(`expected ${selector}`);
  }
  button.click();
  return settle();
}

const run = (
  events: readonly unknown[],
  prepare?: (el: AgUiChat) => void,
  attributes: Readonly<Record<string, string>> = {},
): Promise<LiveRun> =>
  liveRun(
    (fetch) => vi.stubGlobal("fetch", fetch),
    settle,
    [STARTED, ...events],
    () => new Response("{}"),
    attributes,
    prepare,
  );

/** A store holding `messages`, whose run waits on what `waits` says. */
function storing(
  messages: readonly Message[],
  waits: { readonly checkpoint?: string; readonly interrupts?: readonly Interrupt[] },
): ClientConversationStore {
  let checkpoint = waits.checkpoint;
  return {
    threadId: () => "t1",
    setActiveThread: () => {},
    loadMessages: () => Promise.resolve(messages),
    saveMessages: () => {},
    loadCheckpoint: () => (checkpoint === undefined ? null : { toolCallId: checkpoint, url: "/" }),
    saveCheckpoint: () => {
      checkpoint = undefined;
    },
    clear: () => {},
    listThreads: () => Promise.resolve([]),
    renameThread: () => {},
    waitingInterrupts: () => Promise.resolve(waits.interrupts ?? []),
  };
}

beforeAll(() => {
  defineChat();
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the rows of a run's answers, while it goes on", () => {
  it("are not there, and each is once it finishes, with Retry on the last", async () => {
    const live = await run([...says("Looking."), ...LOOKED_UP]);
    expect(rows(live.el)).toEqual(["Looking."]);
    await live.stream([...says("Found it."), FINISHED]);
    expect(rows(live.el)).toEqual(["Looking.", "Found it."]);
    await live.end();

    expect(live.el.running).toBe(false);
    expect(rows(live.el)).toEqual(["Looking. [copy]", "Found it. [retry] [copy]"]);
  });

  it("are there with the message that is not an answer, when it fails", async () => {
    const live = await run(says("Looking."));
    await live.stream([{ type: "RUN_ERROR", message: "It broke." }]);
    await live.end();

    expect(rows(live.el)).toEqual(["Looking. [copy]", "It broke. [retry] [copy]"]);
  });

  it("are there when the server ends it as a stop", async () => {
    const live = await run([...says("Looking."), STOPPED_BY_SERVER]);
    await live.end();

    expect(rows(live.el)).toEqual(["Looking. [retry] [copy]"]);
  });

  it("are there once Stop is pressed", async () => {
    const live = await run([...says("Looking."), ...pageCall("c1", "lookup")]);
    expect(rows(live.el)).toEqual(["Looking."]);
    await press(live.el, ".send");

    expect(rows(live.el)).toEqual(["Looking. [retry] [copy]"]);
  });

  it("wait for the person an approval asks, and for what follows the answer", async () => {
    const interrupts = [{ id: "i1", reason: "tool_approval", toolCallId: "c1", message: "Go?" }];
    const live = await run([
      ...says("May I?"),
      ...pageCall("c1", "wipe"),
      { ...FINISHED, outcome: { type: "interrupt", interrupts } },
    ]);
    await live.end();
    expect(rows(live.el)).toEqual(["May I?"]);
    await press(live.el, ".approval-btn--deny");
    await live.stream([{ ...STARTED, runId: "r2" }, ...says("Left alone.")]);
    expect(rows(live.el)).toEqual(["May I?", "Left alone."]);
    await live.stream([{ ...FINISHED, runId: "r2" }]);
    await live.end();

    expect(rows(live.el)).toEqual(["May I? [copy]", "Left alone. [retry] [copy]"]);
  });

  it("leave an earlier answer its row, whose Retry does nothing until they are drawn", async () => {
    const live = await run([...says("Hi."), FINISHED]);
    await live.end();
    void live.el.sendMessage("And now?");
    await settle();
    await live.stream([{ ...STARTED, runId: "r2" }, ...says("Looking.")]);
    expect(rows(live.el)).toEqual(["Hi. [retry] [copy]", "Looking."]);
    await press(live.el, ".message-action--retry");
    expect(rows(live.el)).toEqual(["Hi. [retry] [copy]", "Looking."]);
    await live.stream([{ ...FINISHED, runId: "r2" }]);
    await live.end();

    expect(rows(live.el)).toEqual(["Hi. [copy]", "Looking. [retry] [copy]"]);
  });

  it("take away the row of an earlier answer that held Retry alone", async () => {
    const live = await run([...says("Hi."), FINISHED], undefined, {
      "data-message-actions": "retry",
    });
    await live.end();
    void live.el.sendMessage("And now?");
    await settle();
    await live.stream([{ ...STARTED, runId: "r2" }, ...says("Looking.")]);
    expect(rows(live.el)).toEqual(["Hi. [retry]", "Looking."]);
    await live.stream([{ ...FINISHED, runId: "r2" }]);
    await live.end();

    expect(rows(live.el)).toEqual(["Hi.", "Looking. [retry]"]);
    expect(shadow(live.el).querySelectorAll(".message-actions")).toHaveLength(1);
  });

  it("are above a turn that was queued meanwhile", async () => {
    const live = await run(says("Looking."));
    const input = shadow(live.el).querySelector(".input") as HTMLTextAreaElement;
    input.value = "And then?";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await live.stream([FINISHED]);
    await live.end();

    expect(live.el.running).toBe(true);
    expect(shadow(live.el).querySelectorAll(".message--user")).toHaveLength(2);
    expect(rows(live.el)).toEqual(["Looking. [retry] [copy]"]);
  });
});

describe("the rows of a run that meets the round limit", () => {
  /** A sentence and a page call each round, then what `after` gives. */
  const talks = (after: () => readonly unknown[] | Response) =>
    mountFilling((at) => (at < 2 ? [...says(`Step ${at}.`), ...pageCall(`c${at + 1}`)] : after()), {
      "data-max-tool-rounds": "2",
    });

  it("have no Retry while Continue is offered, and get it with the answer", async () => {
    const { el } = talks(() => says("Done."));
    await el.sendMessage("Fill it.");
    await settle();
    expect(rows(el)).toEqual(["Step 0. [copy]", "Step 1. [copy]"]);
    await press(el, ".run-notice--round-limit button");

    expect(rows(el)).toEqual(["Step 0. [copy]", "Step 1. [copy]", "Done. [retry] [copy]"]);
  });

  it("wait again for a run that Continue starts after a failure", async () => {
    const during: (readonly string[])[] = [];
    let failed = false;
    const { el } = talks(() => {
      during.push(rows(el));
      if (!failed) {
        failed = true;
        return refused();
      }
      return says("Done.");
    });
    await el.sendMessage("Fill it.");
    await settle();
    await press(el, ".run-notice--round-limit button");
    expect(rows(el).slice(0, 2)).toEqual(["Step 0. [copy]", "Step 1. [copy]"]);
    expect(rows(el)[2]).toMatch(/ \[copy\]$/);
    await press(el, "[part=run-error-continue]");

    expect(during[1]).toEqual(["Step 0.", "Step 1."]);
    expect(rows(el)).toEqual(["Step 0. [copy]", "Step 1. [copy]", "Done. [retry] [copy]"]);
  });
});

describe("the rows of a conversation left while its run goes on", () => {
  it("do not come up in the next one, whose own answers get theirs", async () => {
    const asked: string[] = [];
    const live = await run([...says("Looking.")], (el) => {
      el.messageActions = ({ content }) => {
        asked.push(content);
        return [];
      };
    });
    await live.el.newChat();
    await settle();
    expect(rows(live.el)).toEqual([]);
    void live.el.sendMessage("Again.");
    await settle();
    await live.stream([STARTED, ...says("Fresh."), FINISHED]);
    await live.end();

    expect(rows(live.el)).toEqual(["Fresh. [retry] [copy]"]);
    expect(asked).toEqual(["Fresh."]);
  });

  it("stop where a host's hook starts the next one", async () => {
    const asked: string[] = [];
    const live = await run([...says("One."), ...LOOKED_UP, ...says("Two.")], (el) => {
      el.messageActions = ({ content }) => {
        asked.push(content);
        void el.newChat();
        return [];
      };
    });
    await live.stream([FINISHED]);
    await live.end();

    expect(asked).toEqual(["One."]);
    expect(rows(live.el)).toEqual([]);
  });
});

describe("the host's buttons on a run's answers", () => {
  it("are asked for once an answer, when the run is over, with its id and its text", async () => {
    const asked: ActionMessage[] = [];
    const live = await run([...says("Looking."), ...LOOKED_UP, ...says("Found it.")], (el) => {
      el.messageActions = (message) => {
        asked.push(message);
        return [{ id: "ticket", label: "Ticket" }];
      };
    });
    expect(asked).toEqual([]);
    await live.stream([FINISHED]);
    await live.end();

    expect(asked).toEqual([
      { id: "said-Looking.", content: "Looking." },
      { id: "said-Found it.", content: "Found it." },
    ]);
    expect(rows(live.el)).toEqual(["Looking. [copy] [host]", "Found it. [retry] [copy] [host]"]);
  });
});

describe("the rows of a restored turn that a run goes on with", () => {
  it("wait for the run that a navigating tool left", async () => {
    const live = await run([], (el) => {
      el.conversationStore = storing(UNDER_WAY, { checkpoint: "c9" });
    });
    expect(live.el.running).toBe(true);
    expect(rows(live.el)).toEqual(["Hi. [retry] [copy]", "Opening it."]);
    await live.stream([...says("It is open."), FINISHED]);
    await live.end();

    expect(rows(live.el)).toEqual([
      "Hi. [copy]",
      "Opening it. [copy]",
      "It is open. [retry] [copy]",
    ]);
  });

  it("do not keep those of the next conversation opened waiting", async () => {
    const opened: (readonly string[])[] = [];
    const live = await run([], (el) => {
      el.conversationStore = storing(UNDER_WAY, { checkpoint: "c9" });
      el.addEventListener("ag-ui-thread", () => opened.push(rows(el)));
    });
    await live.stream([FINISHED]);
    await live.end();
    live.el.conversationStore = storing(EARLIER, {});
    await live.el.switchThread("t2");

    expect(opened.at(-1)).toEqual(["Hi. [retry] [copy]"]);
  });

  it("are drawn when that run cannot start", async () => {
    const { el } = await run([], (el) => {
      el.conversationStore = storing(UNDER_WAY, { checkpoint: "c9" });
      el.navigationResult = () => {
        // As a host's hook that presses Stop.
        el.stop();
        el.remove();
        return {};
      };
    });

    expect(el.running).toBe(false);
    expect(rows(el)).toEqual(["Hi. [copy]", "Opening it. [retry] [copy]"]);
  });

  it("wait for the approval it is parked on", async () => {
    const interrupts: readonly Interrupt[] = [
      { id: "i1", reason: "tool_approval", toolCallId: "c9", metadata: { kind: "approval" } },
    ];
    const live = await run([], (el) => {
      el.conversationStore = storing(UNDER_WAY, { interrupts });
    });
    expect(rows(live.el)).toEqual(["Hi. [retry] [copy]", "Opening it."]);
    await press(live.el, ".approval-btn--approve");
    await live.stream([STARTED, ...says("It is open."), FINISHED]);
    await live.end();

    expect(rows(live.el).slice(0, 3)).toEqual([
      "Hi. [copy]",
      "Opening it. [copy]",
      "It is open. [retry] [copy]",
    ]);
  });
});
